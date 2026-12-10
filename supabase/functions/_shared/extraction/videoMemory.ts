/**
 * How much inline video one worker holds at once.
 *
 * Supabase runs several requests in one worker, and a worker has 256 MB. A clip sent inline is held about
 * 2.3 times over until its model call ends: its bytes, then the request body with its base64 (llmClient's
 * encodeRequestBody). On 8 Dec 2026 three Instagram clips of 21 to 30 MB read at the same moment ran one
 * worker out of memory (546 WORKER_RESOURCE_LIMIT), and all three imports failed. Reading a clip now
 * first takes its size out of a budget per worker. A clip that doesn't fit waits for the ones ahead of it,
 * in order. A clip alone always fits (the 40 MB download cap is what keeps it safe).
 *
 * The lease must be released when the model call that sends the clip has ended. A lease that is never
 * released (an abandoned download) frees itself after LEASE_MAX_MS, so the budget can't leak for good.
 */

/** Clip bytes a worker may hold at once: about 120 MB at the peak, next to the rest of the worker. */
export const VIDEO_MEMORY_BUDGET_BYTES = 50_000_000;

/** Longer than a download plus the slowest video call (25 s + 120 s), so a live lease is never cut short. */
export const LEASE_MAX_MS = 150_000;

export type VideoMemoryLease = {
  /** Bytes this lease holds now. */
  readonly bytes: number;
  /**
   * Sets the lease to the clip's real size once it is known (the reservation is an estimate made before
   * the download). Shrinking lets waiting clips in; growing never waits, as the bytes are already here.
   */
  resize: (bytes: number) => void;
  /** Gives the bytes back. Safe to call more than once. */
  release: () => void;
};

/**
 * Instagram clips run about 200 KB a second (8 Dec 2026: 112 s was 23.8 MB, 179 s was 29.6 MB). The estimate
 * reserves more, as a sharper clip is bigger; the lease shrinks to the real size once the bytes are in.
 */
const ESTIMATED_BYTES_PER_SECOND = 300_000;
const MIN_ESTIMATE_BYTES = 5_000_000;

/** What to reserve before a download: from the video's length when known, else the whole cap. */
export function estimateClipBytes(durationSeconds: number | null | undefined, maxBytes: number): number {
  if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return maxBytes;
  }
  return Math.min(maxBytes, Math.max(MIN_ESTIMATE_BYTES, Math.ceil(durationSeconds * ESTIMATED_BYTES_PER_SECOND)));
}

type Waiter = { bytes: number; grant: () => void };

/** One budget per worker (module state is shared by the requests a worker runs). */
export class VideoMemoryBudget {
  private inFlight = 0;
  private readonly queue: Waiter[] = [];

  constructor(
    readonly budgetBytes: number = VIDEO_MEMORY_BUDGET_BYTES,
    private readonly leaseMaxMs: number = LEASE_MAX_MS,
  ) {}

  /** Bytes held right now. */
  get held(): number {
    return this.inFlight;
  }

  /** Clips waiting for room. */
  get waiting(): number {
    return this.queue.length;
  }

  /**
   * Takes `bytes` out of the budget, waiting until there is room. Resolves null when `waitUntil` passes
   * first; the caller then skips the clip as out of time.
   */
  reserve(bytes: number, waitUntil?: number): Promise<VideoMemoryLease | null> {
    const size = Math.max(0, Math.ceil(bytes));
    if (this.queue.length === 0 && this.fits(size)) return Promise.resolve(this.lease(size));

    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter: Waiter = {
        bytes: size,
        grant: () => {
          clearTimeout(timer);
          resolve(this.lease(size));
        },
      };
      this.queue.push(waiter);
      console.log('[video-memory] waiting for room', {
        bytes: size,
        held: this.inFlight,
        ahead: this.queue.length - 1,
      });
      if (waitUntil !== undefined) {
        timer = setTimeout(() => {
          const at = this.queue.indexOf(waiter);
          if (at === -1) return;
          this.queue.splice(at, 1);
          console.warn('[video-memory] gave up waiting', { bytes: size, held: this.inFlight });
          resolve(null);
          // The clips behind this one may fit now.
          this.drain();
        }, Math.max(0, waitUntil - Date.now()));
      }
    });
  }

  private fits(bytes: number): boolean {
    return this.inFlight === 0 || this.inFlight + bytes <= this.budgetBytes;
  }

  private lease(bytes: number): VideoMemoryLease {
    this.inFlight += bytes;
    let held = bytes;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(expiry);
      this.inFlight -= held;
      held = 0;
      this.drain();
    };
    const resize = (next: number) => {
      if (released) return;
      const size = Math.max(0, Math.ceil(next));
      this.inFlight += size - held;
      const shrank = size < held;
      held = size;
      if (shrank) this.drain();
    };
    const expiry = setTimeout(() => {
      if (!released) console.warn('[video-memory] lease never released; freeing it', { bytes: held });
      release();
    }, this.leaseMaxMs);
    // A pending expiry must not keep a test or a finished request alive.
    (Deno as unknown as { unrefTimer?: (id: number) => void }).unrefTimer?.(expiry as unknown as number);
    return {
      get bytes() {
        return held;
      },
      resize,
      release,
    };
  }

  /** Grants waiting clips, in order, while the first one fits. */
  private drain(): void {
    while (this.queue.length > 0 && this.fits(this.queue[0].bytes)) {
      this.queue.shift()!.grant();
    }
  }
}

/** The worker's budget. */
export const videoMemory = new VideoMemoryBudget();
