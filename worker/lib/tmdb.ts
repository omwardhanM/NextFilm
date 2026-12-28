import type { ExecutionContext } from '@cloudflare/workers-types';
import type { MediaKind } from '../../src/types/api';
import { logEvent } from './errors';
import { normalizeTitle, stripTitleNoise } from './titles';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/w500';
const BACKDROP_BASE_URL = 'https://image.tmdb.org/t/p/w1280';
const TMDB_TIMEOUT_MS = 6_000;
const TMDB_CACHE_TTL_SECONDS = 86_400;
const TMDB_MAX_RETRY_AFTER_MS = 2_000;

const IMDB_ID_RE = /^tt\d+$/;
const YOUTUBE_KEY_RE = /^[A-Za-z0-9_-]{6,20}$/;

export interface TmdbEnrichment {
  posterUrl?: string;
  rating?: number;
  synopsis?: string;
  year?: string;
  type?: 'Movie' | 'Show';
  backdropUrl?: string;
  imdbUrl?: string;
  tmdbUrl?: string;
  genres?: string[];
  tagline?: string;
  runtimeMinutes?: number;
  seasons?: number;
  episodes?: number;
  showStatus?: string;
  creditsLabel?: string;
  contentRating?: string;
  trailerUrl?: string;
}

export interface TmdbLookupResult {
  data: TmdbEnrichment;
  cacheHit: boolean;
  matched: boolean;
}

interface TmdbAuth {
  mode: 'bearer' | 'query';
  value: string;
}

type TmdbFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; authError: boolean };

interface TmdbSearchResult {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  vote_count?: number;
}

interface TmdbSearchResponse {
  results?: TmdbSearchResult[];
}

interface TmdbVideo {
  site?: string;
  type?: string;
  official?: boolean;
  key?: string;
}

interface TmdbDetailsResponse extends TmdbSearchResult {
  runtime?: number | null;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  status?: string | null;
  tagline?: string | null;
  genres?: Array<{ name?: string }>;
  created_by?: Array<{ name?: string }>;
  credits?: {
    crew?: Array<{ job?: string; name?: string }>;
  };
  videos?: {
    results?: TmdbVideo[];
  };
  external_ids?: {
    imdb_id?: string | null;
  };
  release_dates?: {
    results?: Array<{
      iso_3166_1?: string;
      release_dates?: Array<{ certification?: string }>;
    }>;
  };
  content_ratings?: {
    results?: Array<{
      iso_3166_1?: string;
      rating?: string;
    }>;
  };
}

export function buildTmdbAuth(apiKey: string): TmdbAuth {
  const trimmed = apiKey.trim();
  const isJwt = trimmed.startsWith('eyJ') && trimmed.split('.').length === 3;
  return isJwt ? { mode: 'bearer', value: trimmed } : { mode: 'query', value: trimmed };
}

export function sanitizeImagePath(path: string | null | undefined): string | null {
  if (typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.includes('..') || /\s/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function pickBestTrailerUrl(videos: TmdbVideo[] | undefined): string | undefined {
  if (!Array.isArray(videos)) return undefined;

  const youtube = videos.filter(
    (v) => v.site === 'YouTube' && typeof v.key === 'string' && YOUTUBE_KEY_RE.test(v.key)
  );
  if (youtube.length === 0) return undefined;

  const selected =
    youtube.find((v) => v.type === 'Trailer' && v.official === true) ??
    youtube.find((v) => v.type === 'Trailer') ??
    youtube.find((v) => v.type === 'Teaser');

  return selected?.key ? `https://www.youtube.com/watch?v=${selected.key}` : undefined;
}

function extractCreditsLabel(
  details: TmdbDetailsResponse,
  mediaType: MediaKind
): string | undefined {
  if (mediaType === 'tv') {
    const creators = (details.created_by ?? [])
      .map((c) => c.name?.trim())
      .filter((name): name is string => Boolean(name))
      .slice(0, 2);
    return creators.length > 0 ? `Created by ${creators.join(', ')}` : undefined;
  }

  const directors = (details.credits?.crew ?? [])
    .filter((c) => c.job === 'Director')
    .map((c) => c.name?.trim())
    .filter((name): name is string => Boolean(name));
  const uniqueDirectors = [...new Set(directors)].slice(0, 2);
  return uniqueDirectors.length > 0 ? `Directed by ${uniqueDirectors.join(', ')}` : undefined;
}

function extractContentRating(
  details: TmdbDetailsResponse,
  mediaType: MediaKind
): string | undefined {
  if (mediaType === 'tv') {
    const us = details.content_ratings?.results?.find((r) => r.iso_3166_1 === 'US')?.rating?.trim();
    return us || undefined;
  }

  const usReleases = details.release_dates?.results?.find(
    (r) => r.iso_3166_1 === 'US'
  )?.release_dates;
  const cert = usReleases?.find((rd) => typeof rd.certification === 'string' && rd.certification.trim())
    ?.certification?.trim();
  return cert || undefined;
}

function extractYear(result: TmdbSearchResult): number | null {
  const date = result.release_date || result.first_air_date;
  if (!date || date.length < 4) return null;
  const parsed = Number.parseInt(date.slice(0, 4), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function scoreTmdbCandidate(
  candidate: TmdbSearchResult,
  searchTitle: string,
  targetYear: number | null,
  targetMediaType: MediaKind
): number {
  let score = 0;
  const targetNorm = normalizeTitle(searchTitle);
  const candidateTitles = [
    candidate.title,
    candidate.name,
    candidate.original_title,
    candidate.original_name,
  ]
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .map(normalizeTitle);

  if (targetNorm.length > 0) {
    if (candidateTitles.includes(targetNorm)) {
      score += 100;
    } else if (
      candidateTitles.some((t) => t.startsWith(targetNorm) || targetNorm.startsWith(t))
    ) {
      score += 25;
    }
  }

  if (candidate.media_type === targetMediaType) {
    score += 40;
  }

  if (targetYear !== null) {
    const resYear = extractYear(candidate);
    if (resYear === targetYear) {
      score += 50;
    } else if (resYear !== null && Math.abs(resYear - targetYear) <= 1) {
      score += 20;
    } else if (resYear !== null) {
      score -= 10;
    }
  }

  if (sanitizeImagePath(candidate.poster_path)) score += 15;
  if (sanitizeImagePath(candidate.backdrop_path)) score += 5;

  const voteCount = candidate.vote_count ?? 0;
  score += Math.min(20, Math.log10(voteCount + 1) * 6);

  return score;
}

export function pickBestTmdbMatch(
  results: TmdbSearchResult[],
  searchTitle: string,
  targetYear: number | null,
  targetMediaType: MediaKind,
  fallbackMediaType?: MediaKind
): (TmdbSearchResult & { resolvedMediaType: MediaKind; id: number; poster_path: string }) | null {
  let best:
    | (TmdbSearchResult & { resolvedMediaType: MediaKind; id: number; poster_path: string })
    | null = null;
  let bestScore = -Infinity;

  for (const res of results) {
    const resolved =
      res.media_type === 'movie' || res.media_type === 'tv'
        ? res.media_type
        : fallbackMediaType;
    const safePoster = sanitizeImagePath(res.poster_path);
    if (!resolved || !res.id || !safePoster) continue;

    const candidate = {
      ...res,
      media_type: resolved,
      resolvedMediaType: resolved,
      id: res.id,
      poster_path: safePoster,
    };
    const score = scoreTmdbCandidate(candidate, searchTitle, targetYear, targetMediaType);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  return best;
}

function appendAuth(url: URL, auth: TmdbAuth): HeadersInit {
  if (auth.mode === 'bearer') {
    return { Authorization: `Bearer ${auth.value}`, Accept: 'application/json' };
  }
  url.searchParams.set('api_key', auth.value);
  return { Accept: 'application/json' };
}

function parseRetryAfterMs(headerValue: string | null): number {
  if (!headerValue) return 500;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(TMDB_MAX_RETRY_AFTER_MS, Math.round(seconds * 1000));
  }
  return 500;
}

async function fetchTmdbJson<T>(url: URL, auth: TmdbAuth): Promise<TmdbFetchResult<T>> {
  const headers = appendAuth(url, auth);

  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
        headers,
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      if (!isTimeout && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        continue;
      }
      throw err;
    }

    if (response.status === 429 && attempt === 0) {
      const delayMs = parseRetryAfterMs(response.headers.get('Retry-After'));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    if (!response.ok) {
      // Log pathname only so query-string v3 api_key is never emitted.
      logEvent('warn', {
        event: 'tmdb_http_error',
        path: url.pathname,
        status: response.status,
      });
      return {
        ok: false,
        status: response.status,
        authError: response.status === 401 || response.status === 403,
      };
    }

    try {
      const data = (await response.json()) as T;
      return { ok: true, data };
    } catch {
      logEvent('warn', {
        event: 'tmdb_invalid_json',
        path: url.pathname,
      });
      return { ok: false, status: 502, authError: false };
    }
  }

  return { ok: false, status: 429, authError: false };
}

function getDefaultCache(): Cache | null {
  if (typeof caches === 'undefined' || !('default' in caches)) return null;
  return caches.default ?? null;
}

function buildCacheKey(title: string, year: number | null, mediaType: MediaKind): Request | null {
  const norm = normalizeTitle(title);
  if (!norm) return null;
  return new Request(
    `https://cache.nextfilm.internal/tmdb/v2/${mediaType}/${encodeURIComponent(norm)}/${year ?? 'any'}`,
    { method: 'GET' }
  );
}

async function searchTypedTmdb(
  query: string,
  mediaType: MediaKind,
  year: number | null,
  auth: TmdbAuth
): Promise<{ results: TmdbSearchResult[]; authError: boolean }> {
  const url = new URL(`${TMDB_BASE_URL}/search/${mediaType}`);
  url.searchParams.set('query', query);
  url.searchParams.set('include_adult', 'false');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', '1');
  if (year !== null) {
    url.searchParams.set(mediaType === 'tv' ? 'first_air_date_year' : 'year', String(year));
  }
  const result = await fetchTmdbJson<TmdbSearchResponse>(url, auth);
  if (!result.ok) {
    return { results: [], authError: result.authError };
  }
  return { results: result.data.results ?? [], authError: false };
}

async function searchMultiTmdb(
  query: string,
  auth: TmdbAuth
): Promise<{ results: TmdbSearchResult[]; authError: boolean }> {
  const url = new URL(`${TMDB_BASE_URL}/search/multi`);
  url.searchParams.set('query', query);
  url.searchParams.set('include_adult', 'false');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', '1');
  const result = await fetchTmdbJson<TmdbSearchResponse>(url, auth);
  if (!result.ok) {
    return { results: [], authError: result.authError };
  }
  return { results: result.data.results ?? [], authError: false };
}

export async function fetchTmdbDataForTitle(
  title: string,
  year: string | number | undefined,
  mediaType: MediaKind,
  apiKey: string | undefined,
  ctx?: ExecutionContext
): Promise<TmdbLookupResult> {
  if (!apiKey) return { data: {}, cacheHit: false, matched: false };

  const rawTitle = (title || '').trim();
  const cleanTitle = stripTitleNoise(rawTitle);
  if (!cleanTitle) return { data: {}, cacheHit: false, matched: false };

  const parsedYear =
    year !== undefined && year !== '' ? Number.parseInt(String(year), 10) : Number.NaN;
  const targetYear = Number.isFinite(parsedYear) ? parsedYear : null;

  const cache = getDefaultCache();
  const cacheKey = buildCacheKey(cleanTitle, targetYear, mediaType);

  if (cache && cacheKey) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const data = (await cached.json()) as TmdbEnrichment;
        return { data, cacheHit: true, matched: Boolean(data.posterUrl) };
      }
    } catch {
      // Cache read failure is non-fatal.
    }
  }

  const auth = buildTmdbAuth(apiKey);

  try {
    const typedWithYear = await searchTypedTmdb(cleanTitle, mediaType, targetYear, auth);
    if (typedWithYear.authError) {
      return { data: {}, cacheHit: false, matched: false };
    }
    let bestMatch = pickBestTmdbMatch(
      typedWithYear.results,
      cleanTitle,
      targetYear,
      mediaType,
      mediaType
    );

    if (!bestMatch && targetYear !== null) {
      const typedNoYear = await searchTypedTmdb(cleanTitle, mediaType, null, auth);
      if (typedNoYear.authError) {
        return { data: {}, cacheHit: false, matched: false };
      }
      bestMatch = pickBestTmdbMatch(
        typedNoYear.results,
        cleanTitle,
        targetYear,
        mediaType,
        mediaType
      );
    }

    if (!bestMatch) {
      const multi = await searchMultiTmdb(cleanTitle, auth);
      if (multi.authError) {
        return { data: {}, cacheHit: false, matched: false };
      }
      bestMatch = pickBestTmdbMatch(multi.results, cleanTitle, targetYear, mediaType);
    }

    if (!bestMatch && cleanTitle !== rawTitle) {
      const multiRaw = await searchMultiTmdb(rawTitle, auth);
      if (multiRaw.authError) {
        return { data: {}, cacheHit: false, matched: false };
      }
      bestMatch = pickBestTmdbMatch(multiRaw.results, rawTitle, targetYear, mediaType);
    }

    if (!bestMatch) {
      return { data: {}, cacheHit: false, matched: false };
    }

    const resolvedType = bestMatch.resolvedMediaType;
    const appendParam =
      resolvedType === 'tv'
        ? 'external_ids,videos,credits,content_ratings'
        : 'external_ids,videos,credits,release_dates';

    const detailsUrl = new URL(`${TMDB_BASE_URL}/${resolvedType}/${bestMatch.id}`);
    detailsUrl.searchParams.set('language', 'en-US');
    detailsUrl.searchParams.set('append_to_response', appendParam);

    let details: TmdbDetailsResponse | null = null;
    try {
      const detailsResult = await fetchTmdbJson<TmdbDetailsResponse>(detailsUrl, auth);
      if (detailsResult.ok) {
        details = detailsResult.data;
      }
    } catch (err) {
      logEvent('warn', {
        event: 'tmdb_details_failed',
        mediaType: resolvedType,
        tmdbId: bestMatch.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    const source = details ?? bestMatch;
    const safePoster = sanitizeImagePath(source.poster_path) ?? bestMatch.poster_path;
    const safeBackdrop = sanitizeImagePath(source.backdrop_path ?? bestMatch.backdrop_path);
    const releaseDate = source.release_date || source.first_air_date || '';

    const voteCount = source.vote_count ?? 0;
    const voteAverage = source.vote_average ?? 0;
    const hasReliableRating = voteCount > 0 && voteAverage > 0;

    const rawImdbId = details?.external_ids?.imdb_id?.trim();
    const imdbUrl =
      rawImdbId && IMDB_ID_RE.test(rawImdbId)
        ? `https://www.imdb.com/title/${rawImdbId}/`
        : undefined;

    const genres = details?.genres
      ?.map((g) => g.name?.trim())
      .filter((name): name is string => Boolean(name));

    const tagline = details?.tagline?.trim() || undefined;
    const runtimeMinutes =
      resolvedType === 'movie' &&
      typeof details?.runtime === 'number' &&
      details.runtime > 0
        ? details.runtime
        : undefined;
    const seasons =
      resolvedType === 'tv' &&
      typeof details?.number_of_seasons === 'number' &&
      details.number_of_seasons > 0
        ? details.number_of_seasons
        : undefined;
    const episodes =
      resolvedType === 'tv' &&
      typeof details?.number_of_episodes === 'number' &&
      details.number_of_episodes > 0
        ? details.number_of_episodes
        : undefined;
    const showStatus =
      resolvedType === 'tv' ? details?.status?.trim() || undefined : undefined;

    const enrichment: TmdbEnrichment = {
      posterUrl: `${IMAGE_BASE_URL}${safePoster}`,
      rating: hasReliableRating ? Math.round(voteAverage * 10) / 10 : undefined,
      synopsis: source.overview || undefined,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      type: resolvedType === 'tv' ? 'Show' : 'Movie',
      backdropUrl: safeBackdrop ? `${BACKDROP_BASE_URL}${safeBackdrop}` : undefined,
      imdbUrl,
      tmdbUrl: `https://www.themoviedb.org/${resolvedType}/${bestMatch.id}`,
      genres: genres && genres.length > 0 ? genres : undefined,
      tagline,
      runtimeMinutes,
      seasons,
      episodes,
      showStatus,
      creditsLabel: details ? extractCreditsLabel(details, resolvedType) : undefined,
      contentRating: details ? extractContentRating(details, resolvedType) : undefined,
      trailerUrl: details ? pickBestTrailerUrl(details.videos?.results) : undefined,
    };

    if (cache && cacheKey) {
      const cacheResponse = new Response(JSON.stringify(enrichment), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${TMDB_CACHE_TTL_SECONDS}`,
        },
      });
      const writePromise = cache.put(cacheKey, cacheResponse).catch(() => undefined);
      if (ctx) {
        ctx.waitUntil(writePromise);
      } else {
        await writePromise;
      }
    }

    return { data: enrichment, cacheHit: false, matched: true };
  } catch (err) {
    logEvent('warn', {
      event: 'tmdb_fetch_failed',
      title: cleanTitle,
      mediaType,
      error: err instanceof Error ? err.message : String(err),
    });
    return { data: {}, cacheHit: false, matched: false };
  }
}
