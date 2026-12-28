import { describe, expect, it } from 'vitest';
import { MAX_QUERY_LENGTH } from '../types/api';
import {
  getAmbientBackdropUrl,
  getSafeExternalUrl,
  validateRecommendationInput,
} from './validation';

describe('frontend validation', () => {
  it('accepts valid Latin and Unicode prompts', () => {
    expect(validateRecommendationInput('  Loved Dark and Severance  ')).toEqual({
      isValid: true,
      sanitized: 'Loved Dark and Severance',
    });
    expect(validateRecommendationInput('千と千尋の神隠し').isValid).toBe(true);
    expect(validateRecommendationInput('기생충').isValid).toBe(true);
    expect(validateRecommendationInput('दंगल').isValid).toBe(true);
    expect(validateRecommendationInput('Amélie').isValid).toBe(true);
  });

  it('rejects empty, symbols-only, and over-limit prompts', () => {
    expect(validateRecommendationInput('').isValid).toBe(false);
    expect(validateRecommendationInput('   \n\t  ').isValid).toBe(false);
    expect(validateRecommendationInput('!!!???...').isValid).toBe(false);
    expect(validateRecommendationInput('a'.repeat(MAX_QUERY_LENGTH + 1)).isValid).toBe(false);
    expect(validateRecommendationInput('a'.repeat(MAX_QUERY_LENGTH)).isValid).toBe(true);
  });

  it('allows only https URLs for external links and images', () => {
    expect(getSafeExternalUrl('https://www.imdb.com/title/tt2543164/')).toBe(
      'https://www.imdb.com/title/tt2543164/'
    );
    expect(getSafeExternalUrl('https://image.tmdb.org/t/p/w500/poster.jpg')).toBe(
      'https://image.tmdb.org/t/p/w500/poster.jpg'
    );
    expect(getSafeExternalUrl('javascript:alert(1)')).toBeUndefined();
    expect(getSafeExternalUrl('http://insecure.example.com')).toBeUndefined();
    expect(getSafeExternalUrl('not-a-url')).toBeUndefined();
    expect(getSafeExternalUrl(undefined)).toBeUndefined();
  });

  it('downscales TMDB w1280 backdrops to w300 for blurred ambient glows', () => {
    expect(getAmbientBackdropUrl('https://image.tmdb.org/t/p/w1280/abc.jpg')).toBe(
      'https://image.tmdb.org/t/p/w300/abc.jpg'
    );
    expect(getAmbientBackdropUrl('https://other.example.com/bg.jpg')).toBe(
      'https://other.example.com/bg.jpg'
    );
    expect(getAmbientBackdropUrl(undefined)).toBeUndefined();
  });
});
