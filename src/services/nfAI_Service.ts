import type { RecommendationErrorCode, RecommendationErrorResponse } from '../types/api';
import type { RecommendedItem } from '../types/movie';
import { validateRecommendationInput } from '../utils/validation';

export class RecommendationError extends Error {
  readonly code?: RecommendationErrorCode;
  readonly status?: number;

  constructor(message: string, options: { code?: RecommendationErrorCode; status?: number } = {}) {
    super(message);
    this.name = 'RecommendationError';
    this.code = options.code;
    this.status = options.status;
  }
}

export function formatErrorMessage(
  rawError: string,
  status?: number,
  code?: RecommendationErrorCode
): string {
  switch (code) {
    case 'INVALID_INPUT':
      return rawError || "We couldn't recognize any titles, genres, or moods in your input. Try naming a favorite movie or describing a vibe.";
    case 'INVALID_JSON':
      return 'Your request could not be processed. Please refresh and try again.';
    case 'PAYLOAD_TOO_LARGE':
      return 'Your prompt is too long. Please shorten it and try again.';
    case 'SAFETY_BLOCKED':
      return 'Unable to generate recommendations for this search due to content guidelines. Please try a different query.';
    case 'RATE_LIMITED':
      return "You've requested several recommendations recently. Please pause for a moment before trying again.";
    case 'OVERLOADED':
      return 'Our film curator is experiencing high demand right now. Please wait a few seconds and try again.';
    case 'TIMEOUT':
      return 'Our film curator took too long to respond. Please try again.';
    case 'CONFIG_ERROR':
      return 'Our curation service is temporarily misconfigured. Please try again later.';
    case 'UPSTREAM_ERROR':
      return 'Our curation service encountered a temporary issue. Please try again.';
    case 'NOT_FOUND':
    case 'METHOD_NOT_ALLOWED':
      return 'Recommendation service endpoint is unavailable right now. Please refresh and try again.';
    default:
      break;
  }

  const lower = (rawError || '').toLowerCase();

  if (
    status === 503 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily')
  ) {
    return 'Our film curator is experiencing high demand right now. Please wait a few seconds and try again.';
  }

  if (
    status === 429 ||
    lower.includes('quota') ||
    lower.includes('resource has been exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return "You've requested several recommendations recently. Please pause for a moment before trying again.";
  }

  if (status === 504 || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Our film curator took too long to respond. Please try again.';
  }

  if (
    lower.includes('safety') ||
    lower.includes('blocked') ||
    lower.includes('recitation') ||
    lower.includes('blocklist')
  ) {
    return 'Unable to generate recommendations for this search due to content guidelines. Please try a different query.';
  }

  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('load failed')) {
    return 'Connection lost. Please check your internet connection and try again.';
  }

  if (
    status === 500 ||
    status === 502 ||
    lower.includes('internal error') ||
    lower.includes('internal server error')
  ) {
    return 'Our curation service encountered a temporary issue. Please refresh and try again.';
  }

  if (
    lower.includes('could not recognize') ||
    lower.includes('gibberish') ||
    lower.includes('not a valid request')
  ) {
    return "We couldn't recognize any titles, genres, or moods in your input. Try naming a favorite movie or describing a vibe.";
  }

  if (lower.includes('no recommendations')) {
    return "Couldn't find strong matches for this combination. Try broadening your prompt or mixing different genres.";
  }

  if (lower.includes('could not be parsed') || lower.includes('no response generated')) {
    return 'Our curation service encountered a momentary formatting glitch. Please try again.';
  }

  return 'An unexpected error occurred while curating your recommendations. Please try again later.';
}

function isValidRecommendedItem(value: unknown): value is RecommendedItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    (item.type === 'Movie' || item.type === 'Show') &&
    typeof item.genre === 'string' &&
    typeof item.whyForYou === 'string' &&
    typeof item.synopsis === 'string'
  );
}

export async function getRecommendations(
  userInput: string,
  previousTitles?: string[],
  vibes?: string[],
  signal?: AbortSignal
): Promise<RecommendedItem[]> {
  const validation = validateRecommendationInput(userInput);
  if (!validation.isValid) {
    throw new RecommendationError(
      validation.error ||
        "Please enter some favorite movies, shows, or a mood you're in the mood to watch.",
      { code: 'INVALID_INPUT' }
    );
  }

  try {
    const response = await fetch('/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        query: validation.sanitized,
        vibes,
        previousTitles,
      }),
    });

    if (!response.ok) {
      let errorMsg = `Server error: ${response.statusText}`;
      let errorCode: RecommendationErrorCode | undefined;
      try {
        const errorData = (await response.json()) as Partial<RecommendationErrorResponse>;
        if (typeof errorData.error === 'string' && errorData.error.trim()) {
          errorMsg = errorData.error.trim();
        }
        if (typeof errorData.code === 'string') {
          errorCode = errorData.code;
        }
      } catch {
        // Use HTTP status fallback below.
      }
      throw new RecommendationError(formatErrorMessage(errorMsg, response.status, errorCode), {
        code: errorCode,
        status: response.status,
      });
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every(isValidRecommendedItem)) {
      throw new RecommendationError(
        'Our curation service encountered a momentary formatting glitch. Please try again.',
        { code: 'UPSTREAM_ERROR', status: 502 }
      );
    }

    return data;
  } catch (err: unknown) {
    if (err instanceof RecommendationError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new RecommendationError(formatErrorMessage(rawMsg));
  }
}
