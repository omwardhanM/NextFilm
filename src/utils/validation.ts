import { MAX_QUERY_LENGTH } from '../types/api';

export interface ValidationResult {
  isValid: boolean;
  error?: string;
  sanitized: string;
}

const HAS_ALPHANUMERIC_RE = /[\p{L}\p{N}]/u;

/**
 * Validates whether the user's input is non-empty, within max length, and contains at least one
 * Unicode letter or number. Semantic understanding and gibberish detection stay server-side.
 */
export function validateRecommendationInput(input: string): ValidationResult {
  const trimmed = (input || '').trim();

  if (!trimmed) {
    return {
      isValid: false,
      error: "Please enter some favorite movies, shows, or a mood you're in the mood to watch.",
      sanitized: '',
    };
  }

  if (trimmed.length > MAX_QUERY_LENGTH) {
    return {
      isValid: false,
      error: `Please keep your prompt under ${MAX_QUERY_LENGTH} characters.`,
      sanitized: trimmed,
    };
  }

  if (!HAS_ALPHANUMERIC_RE.test(trimmed)) {
    return {
      isValid: false,
      error: 'Please enter valid words, movie/show titles, or moods instead of symbols only.',
      sanitized: trimmed,
    };
  }

  return {
    isValid: true,
    sanitized: trimmed,
  };
}

/**
 * Allows only https: URLs for API-provided links and images.
 */
export function getSafeExternalUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Downscales TMDB w1280 backdrop URLs to w300 for blurred ambient glows (~18x fewer pixels).
 */
export function getAmbientBackdropUrl(safeBackdropUrl: string | undefined): string | undefined {
  if (!safeBackdropUrl) return undefined;
  return safeBackdropUrl.replace(
    'https://image.tmdb.org/t/p/w1280/',
    'https://image.tmdb.org/t/p/w300/'
  );
}
