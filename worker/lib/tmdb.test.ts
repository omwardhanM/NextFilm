import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTmdbAuth,
  fetchTmdbDataForTitle,
  pickBestTmdbMatch,
  pickBestTrailerUrl,
  sanitizeImagePath,
  scoreTmdbCandidate,
} from './tmdb';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('tmdb helpers', () => {
  it('distinguishes v3 query key vs v4 bearer JWT', () => {
    expect(buildTmdbAuth('abcdef1234567890abcdef1234567890')).toEqual({
      mode: 'query',
      value: 'abcdef1234567890abcdef1234567890',
    });
    expect(buildTmdbAuth('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig')).toEqual({
      mode: 'bearer',
      value: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
    });
  });

  it('does not award title-match bonus for empty normalized search titles', () => {
    const score = scoreTmdbCandidate(
      { id: 1, media_type: 'movie', title: 'Anything', poster_path: '/a.jpg', vote_count: 0 },
      '!!!',
      null,
      'movie'
    );
    // Only media_type (+40) and poster_path (+15) apply; no +100/+25 title bonus.
    expect(score).toBe(55);
  });

  it('sanitizes TMDB image paths', () => {
    expect(sanitizeImagePath('/poster.jpg')).toBe('/poster.jpg');
    expect(sanitizeImagePath('https://evil.example/a.jpg')).toBeNull();
    expect(sanitizeImagePath('/../secret.jpg')).toBeNull();
    expect(sanitizeImagePath('/bad path.jpg')).toBeNull();
    expect(sanitizeImagePath(null)).toBeNull();
  });

  it('picks official YouTube Trailer over Teaser and rejects invalid keys', () => {
    expect(
      pickBestTrailerUrl([
        { site: 'YouTube', type: 'Trailer', official: true, key: 'bad key!' },
        { site: 'YouTube', type: 'Teaser', official: true, key: 'teaser12345' },
        { site: 'Vimeo', type: 'Trailer', official: true, key: 'vimeo123456' },
        { site: 'YouTube', type: 'Trailer', official: false, key: 'unofficial1' },
        { site: 'YouTube', type: 'Trailer', official: true, key: '89OP78l9oF0' },
      ])
    ).toBe('https://www.youtube.com/watch?v=89OP78l9oF0');
  });

  it('ranks exact title + year + mediaType match above unrelated hits', () => {
    const match = pickBestTmdbMatch(
      [
        {
          id: 1,
          media_type: 'movie',
          title: 'Dark Shadows',
          release_date: '2012-05-11',
          poster_path: '/shadows.jpg',
          vote_count: 5000,
        },
        {
          id: 2,
          media_type: 'tv',
          name: 'Dark',
          first_air_date: '2017-12-01',
          poster_path: '/dark.jpg',
          backdrop_path: '/dark-bg.jpg',
          vote_count: 6000,
        },
      ],
      'Dark',
      2017,
      'tv'
    );
    expect(match?.id).toBe(2);
    expect(match?.resolvedMediaType).toBe('tv');
  });

  it('short-circuits immediately on 401/403 without fallback retries', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchTmdbDataForTitle(
      'Dark',
      2017,
      'tv',
      'badkey12345678901234567890123456'
    );
    expect(res).toEqual({ data: {}, cacheHit: false, matched: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    const res403 = await fetchTmdbDataForTitle(
      'Arrival',
      2016,
      'movie',
      'badkey12345678901234567890123456'
    );
    expect(res403.matched).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('enriches movie details in a single append_to_response call and gates unrated titles', async () => {
    let searchCalls = 0;
    const requestedUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/search/movie')) {
        searchCalls += 1;
        if (searchCalls === 1) {
          return new Response('', { status: 429, headers: { 'Retry-After': '0' } });
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 300668,
                title: 'Annihilation',
                release_date: '2018-02-23',
                poster_path: '/poster.jpg',
                overview: 'Short overview.',
                vote_average: 10,
                vote_count: 0,
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (url.includes('/movie/300668')) {
        return new Response(
          JSON.stringify({
            id: 300668,
            release_date: '2018-02-23',
            poster_path: '/poster-hd.jpg',
            backdrop_path: '/backdrop.jpg',
            overview: 'Full official overview.',
            runtime: 115,
            tagline: "Fear what's inside.",
            genres: [{ name: 'Science Fiction' }, { name: 'Horror' }],
            vote_average: 10,
            vote_count: 0,
            external_ids: { imdb_id: 'tt2798920' },
            credits: {
              crew: [
                { job: 'Producer', name: 'Andrew Macdonald' },
                { job: 'Director', name: 'Alex Garland' },
              ],
            },
            videos: {
              results: [
                { site: 'YouTube', type: 'Trailer', official: true, key: '89OP78l9oF0' },
              ],
            },
            release_dates: {
              results: [
                { iso_3166_1: 'GB', release_dates: [{ certification: '15' }] },
                { iso_3166_1: 'US', release_dates: [{ certification: 'R' }] },
              ],
            },
          }),
          { status: 200 }
        );
      }

      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchTmdbDataForTitle(
      'Annihilation',
      2018,
      'movie',
      'abcdef1234567890abcdef1234567890'
    );

    expect(searchCalls).toBe(2);
    expect(requestedUrls.some((u) => u.includes('append_to_response=external_ids%2Cvideos%2Ccredits%2Crelease_dates'))).toBe(true);
    expect(result.matched).toBe(true);
    expect(result.cacheHit).toBe(false);
    expect(result.data).toEqual({
      posterUrl: 'https://image.tmdb.org/t/p/w500/poster-hd.jpg',
      backdropUrl: 'https://image.tmdb.org/t/p/w1280/backdrop.jpg',
      rating: undefined,
      synopsis: 'Full official overview.',
      year: '2018',
      type: 'Movie',
      imdbUrl: 'https://www.imdb.com/title/tt2798920/',
      tmdbUrl: 'https://www.themoviedb.org/movie/300668',
      genres: ['Science Fiction', 'Horror'],
      tagline: "Fear what's inside.",
      runtimeMinutes: 115,
      seasons: undefined,
      episodes: undefined,
      showStatus: undefined,
      creditsLabel: 'Directed by Alex Garland',
      contentRating: 'R',
      trailerUrl: 'https://www.youtube.com/watch?v=89OP78l9oF0',
    });
  });

  it('enriches TV metadata, rejects invalid imdb_id, and caches under /tmdb/v2/', async () => {
    const store = new Map<string, Response>();
    const fakeCache = {
      match: vi.fn(async (req: Request) => store.get(req.url)?.clone()),
      put: vi.fn(async (req: Request, res: Response) => {
        store.set(req.url, res.clone());
      }),
    };
    vi.stubGlobal('caches', { default: fakeCache });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/search/tv')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 70523,
                name: 'Dark',
                first_air_date: '2017-12-01',
                poster_path: '/dark.jpg',
                overview: 'Missing child.',
                vote_average: 8.43,
                vote_count: 6500,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 70523,
          first_air_date: '2017-12-01',
          poster_path: '/dark.jpg',
          overview: 'A missing child sets four families on a frantic hunt.',
          vote_average: 8.43,
          vote_count: 6500,
          number_of_seasons: 3,
          number_of_episodes: 26,
          status: 'Ended',
          tagline: 'Everything is connected.',
          genres: [{ name: 'Mystery' }, { name: 'Sci-Fi & Fantasy' }],
          created_by: [{ name: 'Baran bo Odar' }, { name: 'Jantje Friese' }],
          external_ids: { imdb_id: 'not-a-valid-id' },
          content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-MA' }] },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchTmdbDataForTitle('Dark', 2017, 'tv', 'v3key12345678901234567890123456');
    expect(first.cacheHit).toBe(false);
    expect(first.matched).toBe(true);
    expect(first.data).toMatchObject({
      rating: 8.4,
      seasons: 3,
      episodes: 26,
      showStatus: 'Ended',
      tagline: 'Everything is connected.',
      creditsLabel: 'Created by Baran bo Odar, Jantje Friese',
      contentRating: 'TV-MA',
      tmdbUrl: 'https://www.themoviedb.org/tv/70523',
      imdbUrl: undefined,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const cacheKey = [...store.keys()][0];
    expect(cacheKey).toContain('/tmdb/v2/tv/');
    expect(cacheKey).not.toContain('v3key');

    const second = await fetchTmdbDataForTitle('Dark', 2017, 'tv', 'v3key12345678901234567890123456');
    expect(second.cacheHit).toBe(true);
    expect(second.data).toEqual(first.data);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once on transient network/TLS reset error', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/search/movie')) {
        calls += 1;
        if (calls === 1) {
          throw new TypeError('TLS handshake failed: Connection reset by peer');
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 129,
                title: 'Spirited Away',
                release_date: '2001-07-20',
                poster_path: '/spirited.jpg',
                vote_average: 8.5,
                vote_count: 16000,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 129,
          release_date: '2001-07-20',
          poster_path: '/spirited.jpg',
          runtime: 125,
          vote_average: 8.5,
          vote_count: 16000,
          external_ids: { imdb_id: 'tt0245429' },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchTmdbDataForTitle(
      'Spirited Away',
      2001,
      'movie',
      'abcdef1234567890abcdef1234567890'
    );
    expect(calls).toBe(2);
    expect(res.matched).toBe(true);
    expect(res.data.runtimeMinutes).toBe(125);
  });

  it('handles malformed JSON on 200 responses gracefully without crashing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not-json', { status: 200 })));

    const res = await fetchTmdbDataForTitle(
      'Dark',
      2017,
      'tv',
      'abcdef1234567890abcdef1234567890'
    );
    expect(res).toEqual({ data: {}, cacheHit: false, matched: false });
  });
});
