// Strip outer quotes and trailing year/format tags (e.g. "(2017)", "(TV Series)", "[US]")
// without mangling real parenthetical titles like "(500) Days of Summer" or "Birdman or (...)".
const TRAILING_FORMAT_TAG_RE =
  /\s*[([]\s*(?:(?:19|20)\d{2}|TV\s+Series|TV\s+Mini[-\s]?Series|Miniseries|Mini-Series|TV\s+Show|Film|Movie)\s*[)\]]$/i;
const TRAILING_COUNTRY_TAG_RE = /\s*[([]\s*[A-Z]{2}\s*[)\]]$/;

export function stripTitleNoise(rawTitle: string): string {
  return (rawTitle || '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(TRAILING_FORMAT_TAG_RE, '')
    .replace(TRAILING_COUNTRY_TAG_RE, '')
    .trim();
}

export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
