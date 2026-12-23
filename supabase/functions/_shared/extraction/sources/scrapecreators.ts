import { AppError, FetchError } from '../../core/errors.ts';

const BASE_URL = 'https://api.scrapecreators.com';
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * For calls that transcribe a video on demand (`get_transcript=true`). ScrapeCreators says "allow at
 * least 30 seconds", so 30 s is their floor, not a ceiling. 45 s keeps the whole extraction under
 * Supabase's 150 s request idle timeout.
 */
export const TRANSCRIPT_TIMEOUT_MS = 45_000;

export function getScrapeCreatorsApiKey(): string {
  const key = Deno.env.get('SCRAPECREATORS_API_KEY');
  if (!key) {
    throw new AppError(
      'scrapecreators.ts',
      'SCRAPECREATORS_API_KEY is not configured',
    );
  }
  return key;
}

/**
 * GET request to the ScrapeCreators REST API. Pass `timeoutMs` for calls that transcribe a video
 * on demand, which the provider says can take up to 30 seconds.
 */
export async function scrapeCreatorsGet<T>(
  path: string,
  params: Record<string, string>,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const apiKey = getScrapeCreatorsApiKey();
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    throw new FetchError('scrapecreators.ts: scrapeCreatorsGet', 'ScrapeCreators request failed', {
      path,
      timedOut: isTimeout,
      timeoutMs,
      originalError: err instanceof Error ? err.message : String(err),
    });
  } finally {
    clearTimeout(timeout);
  }

  if (res.status === 429) {
    throw new FetchError(
      'scrapecreators.ts: scrapeCreatorsGet',
      'Too many requests — try again in a minute',
      { path, status: 429 },
    );
  }

  const bodyText = await res.text();
  let data: unknown;
  try {
    data = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    throw new FetchError('scrapecreators.ts: scrapeCreatorsGet', 'ScrapeCreators returned invalid JSON', {
      path,
      status: res.status,
      body: bodyText.slice(0, 500),
    });
  }

  if (!res.ok) {
    if (path.startsWith('/v1/instagram/') && saysAgeRestricted(data)) {
      throw new FetchError('scrapecreators.ts', INSTAGRAM_AGE_RESTRICTED, { path, status: res.status });
    }
    const message = extractErrorMessage(data) ?? `ScrapeCreators API error (${res.status})`;
    throw mapScraperHttpError(res.status, message, path);
  }

  return data as T;
}

/** True when `scrapeCreatorsGet` gave up waiting, as opposed to ScrapeCreators answering with an error. */
export function isScrapeCreatorsTimeout(err: unknown): boolean {
  return err instanceof FetchError && err.details?.timedOut === true;
}

/** The error for an Instagram post behind an age limit. Every try gets the same answer. */
export const INSTAGRAM_AGE_RESTRICTED = 'This Instagram post is age-restricted';

/** ScrapeCreators sends `error: "forbidden"` for these and gives the reason only in `message`. */
function saysAgeRestricted(data: unknown): boolean {
  const message = data && typeof data === 'object' ? (data as Record<string, unknown>).message : undefined;
  return typeof message === 'string' && /\bage[- ]restricted\b/i.test(message);
}

function extractErrorMessage(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const record = data as Record<string, unknown>;
  for (const key of ['error', 'message', 'detail']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return undefined;
}

export function mapScraperHttpError(status: number, message: string, path: string): FetchError {
  const lower = message.toLowerCase();
  if (
    status === 404 ||
    lower.includes('not found') ||
    lower.includes('private') ||
    lower.includes('not publicly')
  ) {
    return new FetchError(
      'scrapecreators.ts',
      'This post is not publicly accessible',
      { path, status, reason: message },
    );
  }
  if (status === 429 || lower.includes('rate')) {
    return new FetchError(
      'scrapecreators.ts',
      'Too many requests — try again in a minute',
      { path, status, reason: message },
    );
  }
  return new FetchError('scrapecreators.ts', message, { path, status });
}

/** Strips WEBVTT markup from ScrapeCreators transcript responses. */
export function webVttToPlainText(vtt: string): string {
  return vtt
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      if (trimmed === 'WEBVTT') return false;
      if (/^\d+$/.test(trimmed)) return false;
      if (/^\d{2}:\d{2}:\d{2}\.\d{3}\s-->/.test(trimmed)) return false;
      return true;
    })
    .join('\n')
    .trim();
}

/** Reads the first string URL from nested url_list fields. */
export function firstUrlList(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const urlList = record.url_list;
  if (Array.isArray(urlList) && typeof urlList[0] === 'string') {
    return urlList[0];
  }
  return undefined;
}
