import { describe, expect, it } from 'vitest';
import { normalizeTitle, stripTitleNoise } from './titles';

describe('titles helpers', () => {
  it('strips trailing year, format, and uppercase country tags without mangling real titles', () => {
    expect(stripTitleNoise('(500) Days of Summer')).toBe('(500) Days of Summer');
    expect(stripTitleNoise('Birdman or (The Unexpected Virtue of Ignorance)')).toBe(
      'Birdman or (The Unexpected Virtue of Ignorance)'
    );
    expect(stripTitleNoise('Love (No)')).toBe('Love (No)');
    expect(stripTitleNoise('Dark (2017)')).toBe('Dark');
    expect(stripTitleNoise('"Severance (TV Series)"')).toBe('Severance');
    expect(stripTitleNoise('Chernobyl (Miniseries)')).toBe('Chernobyl');
    expect(stripTitleNoise('The Office [US]')).toBe('The Office');
    expect(stripTitleNoise('Shameless (UK)')).toBe('Shameless');
  });

  it('normalizes Latin and Unicode titles cleanly', () => {
    expect(normalizeTitle('Pan’s Labyrinth: Special!')).toBe('pan s labyrinth special');
    expect(normalizeTitle('千と千尋の神隠し')).toBe('千と千尋の神隠し');
    expect(normalizeTitle('!!!')).toBe('');
  });
});
