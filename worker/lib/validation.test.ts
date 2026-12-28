import { describe, expect, it } from 'vitest';
import { ApiError } from './errors';
import {
  getAllowedCorsOrigin,
  readJsonBodyBounded,
  sanitizeRequestBody,
  sanitizeTitleList,
  sanitizeVibes,
} from './validation';

describe('validation', () => {
  it('accepts valid Latin and Unicode prompts', () => {
    expect(sanitizeRequestBody({ query: 'Loved Dark and Severance' })).toEqual({
      query: 'Loved Dark and Severance',
      vibes: undefined,
      previousTitles: undefined,
    });
    expect(sanitizeRequestBody({ query: '千と千尋の神隠し' }).query).toBe('千と千尋の神隠し');
    expect(sanitizeRequestBody({ query: '기생충' }).query).toBe('기생충');
    expect(sanitizeRequestBody({ query: 'दंगल' }).query).toBe('दंगल');
    expect(sanitizeRequestBody({ query: 'Amélie' }).query).toBe('Amélie');
    expect(sanitizeRequestBody({ query: 'Dark\u0007\nSeverance' }).query).toBe('Dark\nSeverance');
  });

  it('rejects empty, whitespace, and symbols-only prompts with 422', () => {
    for (const query of ['', '   ', '!!!???...']) {
      try {
        sanitizeRequestBody({ query });
        expect.unreachable(`Expected error for query: ${JSON.stringify(query)}`);
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        const apiErr = err as ApiError;
        expect(apiErr.status).toBe(422);
        expect(apiErr.code).toBe('INVALID_INPUT');
      }
    }
  });

  it('rejects non-object bodies, missing query, and oversized query with 400', () => {
    expect(() => sanitizeRequestBody(null)).toThrowError(ApiError);
    expect(() => sanitizeRequestBody(['array'])).toThrowError(ApiError);
    expect(() => sanitizeRequestBody({ vibes: ['Neo-Noir'] })).toThrowError(ApiError);
    expect(() => sanitizeRequestBody({ query: 'a'.repeat(501) })).toThrowError(ApiError);
  });

  it('filters and deduplicates vibes against the allowlist', () => {
    expect(
      sanitizeVibes(['Atmospheric', 'Atmospheric', 'MadeUp', ' Cozy & Warm ', 42])
    ).toEqual(['Atmospheric', 'Cozy & Warm']);
    expect(sanitizeVibes(['InvalidOnly'])).toBeUndefined();
    expect(sanitizeVibes('Atmospheric')).toBeUndefined();
  });

  it('sanitizes, deduplicates, and caps previousTitles', () => {
    const raw = [
      '  Dark\n<script>  ',
      'dark script',
      'x'.repeat(200),
      ...Array.from({ length: 40 }, (_, i) => `Movie ${i}`),
    ];
    const result = sanitizeTitleList(raw);
    expect(result).toBeDefined();
    expect(result?.length).toBe(30);
    expect(result?.[0]).toBe('Dark script');
    expect(result?.[1].length).toBe(120);
  });

  it('rejects malformed JSON and payloads exceeding byte limit', async () => {
    const badJson = new Request('https://nextfilm.pages.dev/api/recommendations', {
      method: 'POST',
      body: '{invalid',
    });
    await expect(readJsonBodyBounded(badJson)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_JSON',
    });

    const tooLargeByHeader = new Request('https://nextfilm.pages.dev/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Length': '20000' },
      body: JSON.stringify({ query: 'Dark' }),
    });
    await expect(readJsonBodyBounded(tooLargeByHeader)).rejects.toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });

    const tooLargeStream = new Request('https://nextfilm.pages.dev/api/recommendations', {
      method: 'POST',
      body: JSON.stringify({ query: 'a'.repeat(17_000) }),
    });
    await expect(readJsonBodyBounded(tooLargeStream)).rejects.toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });

  it('allows only allowlisted CORS origins', () => {
    const url = new URL('https://nextfilm.pages.dev/api/recommendations');
    const makeReq = (origin?: string) =>
      new Request(url.toString(), {
        headers: origin ? { Origin: origin } : undefined,
      });

    expect(getAllowedCorsOrigin(makeReq('https://nextfilm.pages.dev'), url)).toBe(
      'https://nextfilm.pages.dev'
    );
    expect(getAllowedCorsOrigin(makeReq('https://abc123.nextfilm.pages.dev'), url)).toBe(
      'https://abc123.nextfilm.pages.dev'
    );
    expect(getAllowedCorsOrigin(makeReq('http://localhost:5173'), url)).toBe(
      'http://localhost:5173'
    );
    expect(getAllowedCorsOrigin(makeReq('https://evil.example.com'), url)).toBeNull();
    expect(getAllowedCorsOrigin(makeReq('https://evilnextfilm.pages.dev'), url)).toBeNull();
    expect(getAllowedCorsOrigin(makeReq(), url)).toBeNull();
  });
});
