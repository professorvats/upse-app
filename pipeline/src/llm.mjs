// A model behind any OpenAI-compatible chat API. By default it talks to DeepSeek: put a DeepSeek API
// key in pipeline/.env (LLM_API_KEY=...), or set the base URL and model to use another provider.
import { randomUUID } from 'node:crypto';

const deepSeek = { baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' };
export function createLlm({ baseUrl = process.env.LLM_BASE_URL || deepSeek.baseUrl, apiKey = process.env.LLM_API_KEY,
  model = process.env.LLM_MODEL ?? (process.env.LLM_BASE_URL ? undefined : deepSeek.model), fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error('Set LLM_API_KEY to a DeepSeek API key (see pipeline/.env.example), or set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL for another provider.');
  const endpoint = new URL(baseUrl.replace(/\/$/, '') + '/chat/completions');
  const opencode = endpoint.origin === 'https://opencode.ai' &&
    /^\/(?:inference|zen)\/go\//.test(endpoint.pathname);
  const modelOptions = opencode && (model?.startsWith('deepseek-') || model === 'hy4-flash')
    ? { thinking: { type: 'disabled' } } : {};
  return {
    model,
    /** Asks for JSON and returns it parsed. `messages` is the chat format [{ role, content }]. */
    async json(messages, { temperature = 0.4, maxTokens = 4000 } = {}) {
      const response = await fetchImpl(endpoint.href, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`,
          ...(opencode ? { 'user-agent': 'QuizBattle-Content-Pipeline/1.0', 'x-opencode-session': randomUUID() } : {}) },
        body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages, ...modelOptions }),
        signal: AbortSignal.timeout(180_000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const code = result?.error?.code ?? result?.error?.type;
        const detail = typeof code === 'string' && /^[a-z][\w.-]{0,60}$/i.test(code) ? ` (${code})` : '';
        const error = new Error(`The model API answered ${response.status}${detail}.`);
        error.status = response.status;
        const retry = response.headers?.get('retry-after');
        if (retry) {
          const seconds = Number(retry);
          error.retryMs = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retry) - Date.now();
        }
        throw error;
      }
      const { choices } = result ?? {};
      if (choices?.[0]?.finish_reason === 'length') throw new Error('The model exhausted the response token budget.');
      return parseJson(choices?.[0]?.message?.content);
    },
  };
}

/** A model's reply as JSON, allowing the usual code fences around it. */
export function parseJson(text) {
  const cleaned = String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error(`The model did not return JSON: ${cleaned.slice(0, 120)}`);
  }
}
