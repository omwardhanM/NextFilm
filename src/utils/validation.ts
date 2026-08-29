export interface ValidationResult {
  isValid: boolean;
  error?: string;
  sanitized: string;
}

/**
 * Validates whether the user's input is non-empty and contains at least some alphanumeric characters.
 * Defers actual semantic understanding, gibberish detection, and prompt-injection handling to the Gemini API.
 */
export function validateRecommendationInput(input: string): ValidationResult {
  const raw = input || '';
  const trimmed = raw.trim();

  // 1. Empty or whitespace-only
  if (!trimmed) {
    return {
      isValid: false,
      error: "Please enter some favorite movies, shows, or a mood you're in the mood to watch.",
      sanitized: ''
    };
  }

  // 2. Strip non-alphanumeric characters to check for symbols/punctuation only
  const alphanumericOnly = trimmed.replace(/[^a-zA-Z0-9]/g, '');
  if (alphanumericOnly.length === 0) {
    return {
      isValid: false,
      error: 'Please enter valid words, movie/show titles, or moods instead of symbols only.',
      sanitized: trimmed
    };
  }

  // If it passes basic sanity checks, let the AI handle the rest.
  return {
    isValid: true,
    sanitized: trimmed
  };
}
