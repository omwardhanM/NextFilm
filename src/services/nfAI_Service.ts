import type { RecommendedItem } from '../types/movie';
import { validateRecommendationInput } from '../utils/validation';

export function formatErrorMessage(rawError: string, status?: number): string {
  const lower = (rawError || '').toLowerCase();

  // 1. High Demand / Capacity / Unavailable (503)
  if (status === 503 || lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded') || lower.includes('temporarily')) {
    return 'Our film curator is experiencing high demand right now. Please wait a few seconds and try again.';
  }

  // 2. Rate Limits & Quota (429)
  if (status === 429 || lower.includes('quota') || lower.includes('resource has been exhausted') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return "You've requested several recommendations recently. Please pause for a moment before trying again.";
  }

  // 3. Safety Guidelines Block
  if (lower.includes('safety') || lower.includes('blocked') || lower.includes('recitation') || lower.includes('blocklist')) {
    return 'Unable to generate recommendations for this search due to content guidelines. Please try a different query.';
  }

  // 4. Offline / Network Connection
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('load failed')) {
    return 'Connection lost. Please check your internet connection and try again.';
  }

  // 5. Server Outage / Backend Error (500 / 502 / 504)
  if (status === 500 || status === 502 || status === 504 || lower.includes('internal error') || lower.includes('internal server error')) {
    return 'Our curation service encountered a temporary issue. Please refresh and try again.';
  }

  // 6. Gibberish / No Titles
  if (lower.includes('could not recognize') || lower.includes('gibberish') || lower.includes('not a valid request')) {
    return "We couldn't recognize any titles, genres, or moods in your input. Try naming a favorite movie or describing a vibe.";
  }

  // 7. Empty Recommendations
  if (lower.includes('no recommendations')) {
    return "Couldn't find strong matches for this combination. Try broadening your prompt or mixing different genres.";
  }

  // 8. JSON Parse / Malformed Output
  if (lower.includes('could not be parsed') || lower.includes('no response generated')) {
    return 'Our curation service encountered a momentary formatting glitch. Please try again.';
  }

  return 'An unexpected error occurred while curating your recommendations. Please try again later.';
}

export async function getRecommendations(
  userInput: string,
  previousTitles?: string[],
  vibes?: string[]
): Promise<RecommendedItem[]> {
  const validation = validateRecommendationInput(userInput);
  if (!validation.isValid) {
    throw new Error(validation.error || "Please enter some favorite movies, shows, or a mood you're in the mood to watch.");
  }

  try {
    const url = '/api/recommendations';
    
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: validation.sanitized,
        vibes,
        previousTitles
      })
    });

    if (!response.ok) {
      let errorMsg = `Server error: ${response.statusText}`;
      try {
        const errorData = await response.json();
        errorMsg = errorData.error || errorMsg;
      } catch {
        // use default errorMsg
      }
      throw new Error(formatErrorMessage(errorMsg, response.status));
    }

    const data = await response.json();
    return data as RecommendedItem[];

  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.warn('[NextFilm] Backend API call encountered an error:', err);
    throw new Error(formatErrorMessage(rawMsg));
  }
}
