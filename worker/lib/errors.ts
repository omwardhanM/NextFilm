import type { RecommendationErrorCode } from '../../src/types/api';

export interface ApiErrorOptions {
  retryable?: boolean;
  retryAfterSeconds?: number;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: RecommendationErrorCode;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: RecommendationErrorCode,
    message: string,
    options: ApiErrorOptions = {}
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface JsonResponseOptions {
  status: number;
  requestId: string;
  corsOrigin: string | null;
  allowedMethods?: string;
  extraHeaders?: Record<string, string>;
}

export function buildCorsHeaders(
  corsOrigin: string | null,
  allowedMethods: string = 'GET, POST, OPTIONS'
): Record<string, string> {
  if (!corsOrigin) {
    return { Vary: 'Origin' };
  }
  return {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': allowedMethods,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function jsonResponse(body: unknown, options: JsonResponseOptions): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Request-Id': options.requestId,
    ...buildCorsHeaders(options.corsOrigin, options.allowedMethods),
    ...options.extraHeaders,
  };

  return new Response(JSON.stringify(body), {
    status: options.status,
    headers,
  });
}

export type LogLevel = 'info' | 'warn' | 'error';

export function logEvent(level: LogLevel, payload: Record<string, unknown>): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    ...payload,
  });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
