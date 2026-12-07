import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pipeline } from 'node:stream/promises';
import https from 'node:https';
import tls from 'node:tls';

// Node's bundled trust store lags behind new root certificates, and ncert.nic.in already uses one.
// The public cross-signed certificate in ../certs chains that root to one Node already trusts, so
// every connection made here is still fully verified. See certs/README.md.
const roots = [...tls.getCACertificates('default'),
  readFileSync(new URL('../certs/isrg-root-ye-cross-signed.pem', import.meta.url), 'utf8')];

// NCERT serves its files to browsers; the pipeline identifies itself the same way.
export const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

/** A GET as a response, following redirects. Rejects on connection errors. */
export function get(url, { headers = {}, timeout = 60_000, redirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers, ca: roots, timeout }, response => {
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && location) {
        response.resume();
        if (!redirects) return reject(new Error(`Too many redirects from ${url}.`));
        return resolve(get(new URL(location, url).href, { headers, timeout, redirects: redirects - 1 }));
      }
      resolve(response);
    });
    request.on('timeout', () => request.destroy(new Error(`No response from ${new URL(url).host} for ${timeout / 1000} seconds.`)));
    request.on('error', reject);
  });
}

export async function getText(url, options) {
  const response = await get(url, options);
  if (response.statusCode !== 200) {
    response.resume();
    throw Object.assign(new Error(`${new URL(url).host} answered ${response.statusCode}.`), { statusCode: response.statusCode });
  }
  response.setEncoding('utf8');
  let text = '';
  for await (const chunk of response) text += chunk;
  return text;
}

const size = file => existsSync(file) ? statSync(file).size : 0;

/** Downloads to a file, resuming whenever the server closes the connection early. NCERT does that
 *  on files above a couple of megabytes, so a partial file is continued, never thrown away. */
export async function download(url, file, { headers = {}, attempts = 40, pause = 500, timeout = 60_000 } = {}) {
  let startOver = false;
  for (let attempt = 1; ; attempt++) {
    const have = startOver ? 0 : size(file);
    const response = await get(url, { timeout, headers: { ...headers, ...(have ? { Range: `bytes=${have}-` } : {}) } });
    const { statusCode } = response;
    // 416 means nothing is left to fetch. A 200 that adds nothing means the server ignored the range.
    if (statusCode === 416 || (statusCode === 200 && have && have === Number(response.headers['content-length']))) {
      response.resume();
      return size(file);
    }
    if (statusCode !== 200 && statusCode !== 206) { response.resume(); throw new Error(`${new URL(url).host} answered ${statusCode}.`); }
    if (statusCode === 200 && have) startOver = true;
    const total = statusCode === 206 ? /\/(\d+|\*)$/.exec(response.headers['content-range'] ?? '')?.[1] : response.headers['content-length'];
    try {
      await pipeline(response, createWriteStream(file, { flags: statusCode === 206 ? 'a' : 'w' }));
    } catch (error) {
      if (!['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET', 'EPIPE'].includes(error.code)) throw error;
    }
    if (total && total !== '*' && size(file) === Number(total)) return size(file);
    if (attempt >= attempts) {
      throw new Error(`${url} stayed incomplete at ${size(file)} of ${total === '*' ? 'an unknown' : total} bytes after ${attempts} attempts.`);
    }
    await delay(pause);
  }
}

export function ensureDir(file) {
  mkdirSync(dirname(file), { recursive: true });
}
