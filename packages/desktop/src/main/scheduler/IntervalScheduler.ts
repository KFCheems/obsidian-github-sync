import type { Logger } from '@obsync/engine';

/** Runs a callback on a fixed minute interval while the app is resident. */
export class IntervalScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly task: () => Promise<unknown>,
    private readonly logger: Logger,
  ) {}

  start(intervalMinutes: number): void {
    this.stop();
    if (!intervalMinutes || intervalMinutes <= 0) return;
    this.timer = setInterval(() => void this.tick(), intervalMinutes * 60_000);
    this.logger.info(`resident scheduler started: every ${intervalMinutes} min`);
  }

  private async tick(): Promise<void> {
    if (this.running) return; // don't overlap runs
    this.running = true;
    try {
      await this.task();
    } catch (e) {
      this.logger.error('scheduled sync failed', e);
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
