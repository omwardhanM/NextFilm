export interface RecommendedItem {
  id: string;
  title: string;
  year?: number | string;
  type: 'Movie' | 'Show';
  genre: string; // Strictly different genre per recommendation
  whyForYou: string; // Why it's recommended based on the user's input
  synopsis: string;
  posterUrl?: string;
  rating?: number;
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
