import {
  ALLOWED_VIBES,
  MAX_PREVIOUS_TITLES,
  MAX_QUERY_LENGTH,
  MAX_REQUEST_BYTES,
  MAX_TITLE_LENGTH,
  type RecommendationRequest,
  type VibeFilter,
} from '../../src/types/api';
import { ApiError } from './errors';

const ALLOWED_VIBE_SET = new Set<string>(ALLOWED_VIBES);
const HAS_ALPHANUMERIC_RE = /[\p{L}\p{N}]/u;
const CONTROL_CHARS_RE = /[\p{Cc}<>]/gu;
const QUERY_CONTROL_CHARS_RE = /(?![\n\r\t])\p{Cc}/gu;
const EXACT_ALLOWED_ORIGINS = new Set<string>([
  'https://nextfilm.pages.dev',
  'http://localhost:5173',
  'http://127.0.0.1:8787',
  'http://localhost:8787',
]);

export function getAllowedCorsOrigin(request: Request, requestUrl: URL): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;

  if (origin === requestUrl.origin || EXACT_ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }

  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.nextfilm.pages.dev') &&
      parsed.port === ''
    ) {
      return origin;
    }
  } catch {
    return null;
  }

  return null;
}

export async function readJsonBodyBounded(
  request: Request,
  maxBytes: number = MAX_REQUEST_BYTES
): Promise<unknown> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
    }
  }

  if (!request.body) {
    throw new ApiError(400, 'INVALID_JSON', 'Request body is required.');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const rawText = new TextDecoder().decode(merged);
  try {
    return JSON.parse(rawText) as unknown;
  } catch (err) {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.', { cause: err });
  }
}

export function sanitizeTitleList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const value = item.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
    if (!value) continue;

    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(value);

    if (cleaned.length >= MAX_PREVIOUS_TITLES) break;
  }

  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeVibes(raw: unknown): VibeFilter[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const seen = new Set<VibeFilter>();
  const result: VibeFilter[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!ALLOWED_VIBE_SET.has(trimmed)) continue;
    const vibe = trimmed as VibeFilter;
    if (seen.has(vibe)) continue;
    seen.add(vibe);
    result.push(vibe);
    if (result.length >= ALLOWED_VIBES.length) break;
  }

  return result.length > 0 ? result : undefined;
}

export function sanitizeRequestBody(raw: unknown): RecommendationRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Request body must be a JSON object.');
  }

  const body = raw as Record<string, unknown>;
  const rawQuery = body.query;
  if (typeof rawQuery !== 'string') {
    throw new ApiError(400, 'INVALID_INPUT', 'Missing or invalid query parameter.');
  }

  const query = rawQuery.replace(QUERY_CONTROL_CHARS_RE, '').trim();
  if (!query) {
    throw new ApiError(
      422,
      'INVALID_INPUT',
      "Please enter some favorite movies, shows, or a mood you're in the mood to watch."
    );
  }

  if (query.length > MAX_QUERY_LENGTH) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      `Please keep your prompt under ${MAX_QUERY_LENGTH} characters.`
    );
  }

  if (!HAS_ALPHANUMERIC_RE.test(query)) {
    throw new ApiError(
      422,
      'INVALID_INPUT',
      'Please enter valid words, movie/show titles, or moods instead of symbols only.'
    );
  }

  const vibes = sanitizeVibes(body.vibes);
  const previousTitles = sanitizeTitleList(body.previousTitles);

  return { query, vibes, previousTitles };
}
