/**
 * The HTTP handler's only job is to ack fast. Everything that can be slow —
 * calling out to a model, writing to a database, sending a reply — happens
 * here, off the request/response cycle, with its own retry policy instead
 * of Meta's.
 */
export type Job<T> = {
  id: string;
  payload: T;
};

export type JobHandler<T> = (payload: T) => Promise<void>;

export type QueueOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
};

type Attempt = {
  jobId: string;
  attempt: number;
  ok: boolean;
  error?: string;
};

export class InMemoryQueue<T> {
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly history: Attempt[] = [];
  private processing: Promise<void> = Promise.resolve();

  constructor(private readonly handler: JobHandler<T>, options: QueueOptions = {}) {
    this.maxAttempts = options.maxAttempts ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 50;
  }

  /** Queues the job and returns immediately; processing happens in the background. */
  enqueue(job: Job<T>): void {
    this.processing = this.processing.then(() => this.runWithRetry(job));
  }

  /** Awaitable only in tests, so assertions can wait for the background work to settle. */
  async drain(): Promise<void> {
    await this.processing;
  }

  getHistory(): readonly Attempt[] {
    return this.history;
  }

  private async runWithRetry(job: Job<T>): Promise<void> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        await this.handler(job.payload);
        this.history.push({ jobId: job.id, attempt, ok: true });
        return;
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        this.history.push({ jobId: job.id, attempt, ok: false, error });
        if (attempt === this.maxAttempts) {
          return;
        }
        await delay(this.baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
