/**
 * Minimal HTTP port. Deliberately a structural subset of the global `fetch`
 * so hosts can pass `fetch` directly, while tests pass a tiny stub. Keeping
 * it minimal means no DOM lib types and trivial mocking.
 */
export interface HttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export interface HttpInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export type FetchLike = (url: string, init?: HttpInit) => Promise<HttpResponse>;
