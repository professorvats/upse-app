// A model behind any OpenAI-compatible chat API. By default it talks to DeepSeek: put a DeepSeek API
// key in pipeline/.env (LLM_API_KEY=...), or set the base URL and model to use another provider.
const deepSeek = { baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' };
export function createLlm({ baseUrl = process.env.LLM_BASE_URL || deepSeek.baseUrl, apiKey = process.env.LLM_API_KEY,
  model = process.env.LLM_MODEL ?? (process.env.LLM_BASE_URL ? undefined : deepSeek.model), fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error('Set LLM_API_KEY to a DeepSeek API key (see pipeline/.env.example), or set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL for another provider.');
  return {
    model,
    /** Asks for JSON and returns it parsed. `messages` is the chat format [{ role, content }]. */
    async json(messages, { temperature = 0.4, maxTokens = 4000 } = {}) {
      const response = await fetchImpl(baseUrl.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey ?? ''}` },
        body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) throw new Error(`The model API answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const { choices } = await response.json();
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
