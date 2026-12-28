import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecommendationErrorCode } from '../types/api';
import { formatErrorMessage, getRecommendations, RecommendationError } from './nfAI_Service';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const SAMPLE_ITEMS = [
  {
    id: 'rec-1',
    title: 'Arrival',
    year: '2016',
    type: 'Movie',
    genre: 'Sci-Fi Drama',
    whyForYou: 'Atmospheric first-contact mystery.',
    synopsis: 'A linguist works to communicate with extraterrestrials.',
  },
];

describe('nfAI_Service', () => {
  it('preserves specific error messages without double-formatting masking', async () => {
    const cases: Array<{
      status: number;
      code: RecommendationErrorCode;
      error: string;
      expectedSubstring: string;
    }> = [
      {
        status: 429,
        code: 'RATE_LIMITED',
        error: 'Rate limited',
        expectedSubstring: 'requested several recommendations',
      },
      {
        status: 500,
        code: 'CONFIG_ERROR',
        error: 'Not configured',
        expectedSubstring: 'temporarily misconfigured',
      },
      {
        status: 502,
        code: 'UPSTREAM_ERROR',
        error: 'Bad gateway',
        expectedSubstring: 'temporary issue',
      },
      {
        status: 503,
        code: 'OVERLOADED',
        error: 'Busy',
        expectedSubstring: 'high demand',
      },
      {
        status: 504,
        code: 'TIMEOUT',
        error: 'Slow',
        expectedSubstring: 'took too long',
      },
      {
        status: 422,
        code: 'INVALID_INPUT',
        error: 'Looks like keyboard mashing. Please enter real titles.',
        expectedSubstring: 'keyboard mashing',
      },
      {
        status: 422,
        code: 'SAFETY_BLOCKED',
        error: 'Blocked',
        expectedSubstring: 'content guidelines',
      },
      {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Too big',
        expectedSubstring: 'too long',
      },
      {
        status: 400,
        code: 'INVALID_JSON',
        error: 'Bad JSON',
        expectedSubstring: 'could not be processed',
      },
    ];

    for (const c of cases) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(JSON.stringify({ error: c.error, code: c.code }), { status: c.status })
        )
      );

      try {
        await getRecommendations('Dark');
        expect.unreachable(`Expected error for ${c.status}/${c.code}`);
      } catch (err) {
        expect(err).toBeInstanceOf(RecommendationError);
        const recErr = err as RecommendationError;
        expect(recErr.code).toBe(c.code);
        expect(recErr.status).toBe(c.status);
        expect(recErr.message).toContain(c.expectedSubstring);
        expect(recErr.message).not.toContain('unexpected error');
      }
    }
  });

  it('rethrows AbortError without wrapping it as a generic error', async () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw abortErr;
    }));

    await expect(getRecommendations('Dark')).rejects.toBe(abortErr);
  });

  it('rejects malformed 200 JSON shapes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([{ bad: true }]), { status: 200 }))
    );

    await expect(getRecommendations('Dark')).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      status: 502,
    });
  });

  it('returns validated recommendation items and passes AbortSignal', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(SAMPLE_ITEMS), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const items = await getRecommendations('Dark', ['Devs'], ['Atmospheric'], controller.signal);
    expect(items).toEqual(SAMPLE_ITEMS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1];
    expect(init?.signal).toBe(controller.signal);
  });

  it('formats offline network errors cleanly', () => {
    expect(formatErrorMessage('Failed to fetch')).toContain('Connection lost');
  });
});
