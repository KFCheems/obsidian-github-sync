/**
 * Clock port — injected so timestamps are deterministic in tests.
 * (The Workflow/test harness forbids Date.now(); always go through this.)
 */
export interface Clock {
  now(): Date;
  /** ISO-8601 string for `now()`. */
  isoNow(): string;
}

/** Real system clock for production hosts. */
export const systemClock: Clock = {
  now: () => new Date(),
  isoNow: () => new Date().toISOString(),
};
