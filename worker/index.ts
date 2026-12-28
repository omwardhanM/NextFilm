import type { ExecutionContext, ExportedHandler, Fetcher } from '@cloudflare/workers-types';
import type { HealthResponse, RecommendationErrorResponse } from '../src/types/api';
import type { RecommendedItem } from '../src/types/movie';
import { ApiError, buildCorsHeaders, jsonResponse, logEvent } from './lib/errors';
import { curateRecommendations } from './lib/gemini';
import { fetchTmdbDataForTitle } from './lib/tmdb';
import { getAllowedCorsOrigin, readJsonBodyBounded, sanitizeRequestBody } from './lib/validation';

export interface Env {
  ASSETS: Fetcher;
  GEMINI_API_KEY: string;
  TMDB_API_KEY: string;
}

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const RATE_LIMIT_MAX_REQUESTS = 4;
const RATE_LIMIT_WINDOW_SECONDS = 30;
const RATE_LIMIT_PRUNE_THRESHOLD = 2_000;
const RATE_LIMIT_HARD_CAP = 5_000;

// Per-isolate burst guard; configure Cloudflare Dashboard WAF Rate Limiting for global enforcement on Pages.
const rateLimitStore = new Map<string, RateLimitRecord>();

function isRateLimited(
  clientIp: string,
  maxAllowed: number = RATE_LIMIT_MAX_REQUESTS,
  windowSeconds: number = RATE_LIMIT_WINDOW_SECONDS
): boolean {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  if (rateLimitStore.size > RATE_LIMIT_PRUNE_THRESHOLD) {
    for (const [ip, rec] of rateLimitStore.entries()) {
      if (now > rec.resetAt) {
        rateLimitStore.delete(ip);
      }
    }
  }

  const entry = rateLimitStore.get(clientIp);
  if (!entry || now > entry.resetAt) {
    if (!entry && rateLimitStore.size >= RATE_LIMIT_HARD_CAP) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey !== undefined) {
        rateLimitStore.delete(oldestKey);
      }
    }
    rateLimitStore.set(clientIp, { count: 1, resetAt: now + windowMs });
    return false;
  }

  if (entry.count >= maxAllowed) {
    return true;
  }

  entry.count += 1;
  return false;
}

async function handleApiRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const corsOrigin = getAllowedCorsOrigin(request, url);

  const allowedMethods =
    url.pathname === '/api/health'
      ? 'GET, OPTIONS'
      : url.pathname === '/api/recommendations'
        ? 'POST, OPTIONS'
        : 'GET, POST, OPTIONS';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...buildCorsHeaders(corsOrigin, allowedMethods),
        'X-Request-Id': requestId,
      },
    });
  }

  if (url.pathname === '/api/health') {
    if (request.method !== 'GET') {
      const payload: RecommendationErrorResponse = {
        error: 'Method not allowed.',
        code: 'METHOD_NOT_ALLOWED',
        requestId,
      };
      return jsonResponse(payload, {
        status: 405,
        requestId,
        corsOrigin,
        allowedMethods,
        extraHeaders: { Allow: allowedMethods },
      });
    }

    const health: HealthResponse = {
      ok: true,
      configured: {
        gemini: Boolean(env.GEMINI_API_KEY),
        tmdb: Boolean(env.TMDB_API_KEY),
      },
    };
    return jsonResponse(health, { status: 200, requestId, corsOrigin, allowedMethods });
  }

  if (url.pathname !== '/api/recommendations') {
    const payload: RecommendationErrorResponse = {
      error: 'Not found.',
      code: 'NOT_FOUND',
      requestId,
    };
    return jsonResponse(payload, { status: 404, requestId, corsOrigin, allowedMethods });
  }

  if (request.method !== 'POST') {
    const payload: RecommendationErrorResponse = {
      error: 'Method not allowed.',
      code: 'METHOD_NOT_ALLOWED',
      requestId,
    };
    return jsonResponse(payload, {
      status: 405,
      requestId,
      corsOrigin,
      allowedMethods,
      extraHeaders: { Allow: allowedMethods },
    });
  }

  const startedAt = Date.now();

  try {
    if (!env.GEMINI_API_KEY) {
      throw new ApiError(500, 'CONFIG_ERROR', 'AI service is not configured.');
    }

    const clientIp = request.headers.get('cf-connecting-ip') || 'unknown';
    if (isRateLimited(clientIp)) {
      const payload: RecommendationErrorResponse = {
        error:
          "You've requested several recommendations recently. Please pause for a moment before trying again.",
        code: 'RATE_LIMITED',
        requestId,
      };
      return jsonResponse(payload, {
        status: 429,
        requestId,
        corsOrigin,
        allowedMethods,
        extraHeaders: { 'Retry-After': String(RATE_LIMIT_WINDOW_SECONDS) },
      });
    }

    const rawBody = await readJsonBodyBounded(request);
    const req = sanitizeRequestBody(rawBody);

    const geminiStart = Date.now();
    const curation = await curateRecommendations(req, env.GEMINI_API_KEY, requestId);
    const geminiMs = Date.now() - geminiStart;

    const tmdbStart = Date.now();
    const tmdbSettled = await Promise.allSettled(
      curation.items.map((item) =>
        fetchTmdbDataForTitle(item.title, item.year, item.mediaType, env.TMDB_API_KEY, ctx)
      )
    );
    const tmdbMs = Date.now() - tmdbStart;

    let cacheHits = 0;
    let tmdbMatchedCount = 0;
    const responseItems: RecommendedItem[] = curation.items.map((item, idx) => {
      const settled = tmdbSettled[idx];
      const tmdb =
        settled.status === 'fulfilled'
          ? settled.value
          : { data: {}, cacheHit: false, matched: false };
      if (tmdb.cacheHit) cacheHits += 1;
      if (tmdb.matched) tmdbMatchedCount += 1;

      return {
        id: item.id,
        title: item.title,
        year: tmdb.data.year || item.year,
        type: tmdb.data.type || item.type,
        genre: item.genre,
        whyForYou: item.whyForYou,
        synopsis: tmdb.data.synopsis || item.synopsis,
        posterUrl: tmdb.data.posterUrl,
        rating: tmdb.data.rating,
        backdropUrl: tmdb.data.backdropUrl,
        imdbUrl: tmdb.data.imdbUrl,
        tmdbUrl: tmdb.data.tmdbUrl,
        genres: tmdb.data.genres,
        tagline: tmdb.data.tagline,
        runtimeMinutes: tmdb.data.runtimeMinutes,
        seasons: tmdb.data.seasons,
        episodes: tmdb.data.episodes,
        showStatus: tmdb.data.showStatus,
        creditsLabel: tmdb.data.creditsLabel,
        contentRating: tmdb.data.contentRating,
        trailerUrl: tmdb.data.trailerUrl,
      };
    });

    logEvent('info', {
      event: 'recommendations_ok',
      requestId,
      model: curation.model,
      fallbackUsed: curation.fallbackUsed,
      attempts: curation.attempts,
      vibeCount: req.vibes?.length ?? 0,
      excludedCount: req.previousTitles?.length ?? 0,
      resultCount: responseItems.length,
      tmdbMatchedCount,
      cacheHits,
      geminiMs,
      tmdbMs,
      totalMs: Date.now() - startedAt,
      usage: curation.usage,
    });

    return jsonResponse(responseItems, { status: 200, requestId, corsOrigin, allowedMethods });
  } catch (err) {
    if (err instanceof ApiError) {
      logEvent(err.status >= 500 ? 'error' : 'warn', {
        event: 'recommendations_error',
        requestId,
        status: err.status,
        code: err.code,
        totalMs: Date.now() - startedAt,
        error: err.message,
      });

      const extraHeaders =
        err.retryAfterSeconds !== undefined
          ? { 'Retry-After': String(err.retryAfterSeconds) }
          : undefined;

      const payload: RecommendationErrorResponse = {
        error: err.message,
        code: err.code,
        requestId,
      };
      return jsonResponse(payload, {
        status: err.status,
        requestId,
        corsOrigin,
        allowedMethods,
        extraHeaders,
      });
    }

    logEvent('error', {
      event: 'recommendations_unhandled_error',
      requestId,
      totalMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    });

    const payload: RecommendationErrorResponse = {
      error: 'Internal server error.',
      code: 'UPSTREAM_ERROR',
      requestId,
    };
    return jsonResponse(payload, { status: 500, requestId, corsOrigin, allowedMethods });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env, ctx, url);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
