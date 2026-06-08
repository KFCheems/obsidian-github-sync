import type { FetchLike } from '../ports/Http.js';
import type { ChatMessage } from './promptTemplates.js';

export interface LlmConfig {
  baseURL: string;
  apiKey: string;
  model: string;
}

export interface LlmClient {
  complete(messages: ChatMessage[]): Promise<string>;
}

/**
 * OpenAI-compatible chat client over the injected fetch. Works against
 * api.openai.com or any compatible endpoint (Azure shim, Ollama, OpenRouter,
 * domestic proxies) by setting `baseURL`.
 */
export class HttpLlmClient implements LlmClient {
  constructor(
    private readonly fetch: FetchLike,
    private readonly cfg: LlmConfig,
  ) {}

  async complete(messages: ChatMessage[]): Promise<string> {
    const url = `${this.cfg.baseURL.replace(/\/$/, '')}/chat/completions`;
    const res = await this.fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: this.cfg.model,
        messages,
        temperature: 0.2,
      }),
    });
    if (!res.ok) {
      let detail = res.statusText || '';
      try {
        const j = (await res.json()) as Record<string, any>;
        detail = j?.error?.message ?? detail;
      } catch {
        /* ignore */
      }
      throw new Error(`LLM ${res.status}: ${detail}`);
    }
    const json = (await res.json()) as Record<string, any>;
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('LLM returned no content');
    }
    return content.trim();
  }
}
