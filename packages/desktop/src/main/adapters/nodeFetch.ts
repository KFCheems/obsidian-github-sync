import type { FetchLike } from '@obsync/engine';

/** Native fetch (Node 20 / Electron main) adapted to the engine's FetchLike port. */
export const nodeFetch: FetchLike = (url, init) =>
  fetch(url, init as RequestInit) as unknown as ReturnType<FetchLike>;
