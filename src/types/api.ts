export const ALLOWED_VIBES = [
  'Atmospheric',
  'Mind-Bending',
  'Slow Burn',
  'Neo-Noir',
  'Psychological',
  'Cozy & Warm',
] as const;

export type VibeFilter = (typeof ALLOWED_VIBES)[number];
export type MediaKind = 'movie' | 'tv';

export const MAX_QUERY_LENGTH = 500;
export const MAX_PREVIOUS_TITLES = 30;
export const MAX_TITLE_LENGTH = 120;
export const MAX_REQUEST_BYTES = 16_384;

export type RecommendationErrorCode =
  | 'INVALID_JSON'
  | 'INVALID_INPUT'
  | 'PAYLOAD_TOO_LARGE'
  | 'SAFETY_BLOCKED'
  | 'RATE_LIMITED'
  | 'OVERLOADED'
  | 'CONFIG_ERROR'
  | 'UPSTREAM_ERROR'
  | 'TIMEOUT'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED';

export interface RecommendationRequest {
  query: string;
  vibes?: VibeFilter[];
  previousTitles?: string[];
}

export interface RecommendationErrorResponse {
  error: string;
  code: RecommendationErrorCode;
  requestId: string;
}

export interface HealthResponse {
  ok: true;
  configured: {
    gemini: boolean;
    tmdb: boolean;
  };
}
