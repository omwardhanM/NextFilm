import type { Fetcher, ExportedHandler } from '@cloudflare/workers-types';

export interface Env {
  ASSETS: Fetcher;
  GEMINI_API_KEY: string;
  TMDB_API_KEY: string;
}

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/w500';
const BACKDROP_BASE_URL = 'https://image.tmdb.org/t/p/w1280';

export default {
  async fetch(request: any, env: Env): Promise<any> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env, url);
    }

    // Serve static assets from the configured directory (./dist)
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitRecord>();

function isRateLimited(clientIp: string, maxAllowed = 4, windowSeconds = 30): boolean {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const entry = rateLimitStore.get(clientIp);

  if (rateLimitStore.size > 2000) {
    for (const [ip, rec] of rateLimitStore.entries()) {
      if (now > rec.resetAt) {
        rateLimitStore.delete(ip);
      }
    }
  }

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(clientIp, { count: 1, resetAt: now + windowMs });
    return false;
  }

  if (entry.count >= maxAllowed) {
    return true;
  }

  entry.count += 1;
  return false;
}

async function fetchTMDBDataForTitleServer(title: string, year: string | undefined, env: Env) {
  if (!env.TMDB_API_KEY) return {};

  const cleanTitle = (title || '')
    .replace(/\s*[([{].*?[)\]}]/g, '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
  
  if (!cleanTitle) return {};

  let searchUrl = `${TMDB_BASE_URL}/search/multi?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(cleanTitle)}&include_adult=false&language=en-US&page=1`;

  try {
    let response = await fetch(searchUrl);
    let data = response.ok ? ((await response.json()) as any) : { results: [] };

    const rawTitle = title.trim();
    if ((!data.results || data.results.length === 0) && cleanTitle !== rawTitle) {
      searchUrl = `${TMDB_BASE_URL}/search/multi?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(rawTitle)}&include_adult=false&language=en-US&page=1`;
      response = await fetch(searchUrl);
      if (response.ok) {
        data = (await response.json()) as any;
      }
    }

    const validResults = (data.results || []).filter(
      (res: any) => (res.media_type === 'movie' || res.media_type === 'tv') && res.poster_path
    );

    let bestMatch = validResults[0];
    if (!bestMatch) return {};

    if (year && validResults.length > 1) {
      const parsedYear = parseInt(year.toString(), 10);
      const exactMatch = validResults.find((res: any) => {
        const date = res.release_date || res.first_air_date;
        return date && date.startsWith(year.toString());
      });

      if (exactMatch) {
        bestMatch = exactMatch;
      } else if (!isNaN(parsedYear)) {
        const closeMatch = validResults.find((res: any) => {
          const date = res.release_date || res.first_air_date;
          if (!date) return false;
          const resYear = parseInt(date.substring(0, 4), 10);
          return !isNaN(resYear) && Math.abs(resYear - parsedYear) <= 1;
        });
        if (closeMatch) bestMatch = closeMatch;
      }
    }

    const releaseDate = bestMatch.release_date || bestMatch.first_air_date || '';
    let imdbUrl: string | undefined = undefined;
    
    try {
      const detailsUrl = `${TMDB_BASE_URL}/${bestMatch.media_type}/${bestMatch.id}/external_ids?api_key=${env.TMDB_API_KEY}`;
      const detailsRes = await fetch(detailsUrl);
      if (detailsRes.ok) {
        const detailsData = (await detailsRes.json()) as any;
        if (detailsData.imdb_id) {
          imdbUrl = `https://www.imdb.com/title/${detailsData.imdb_id}/`;
        }
      }
    } catch (e) {
      console.warn('Failed to fetch external IDs from TMDB', e);
    }

    return {
      posterUrl: `${IMAGE_BASE_URL}${bestMatch.poster_path}`,
      rating: bestMatch.vote_average ? Math.round(bestMatch.vote_average * 10) / 10 : undefined,
      synopsis: bestMatch.overview,
      year: releaseDate ? releaseDate.substring(0, 4) : undefined,
      type: bestMatch.media_type === 'tv' ? 'Show' : 'Movie',
      backdropUrl: bestMatch.backdrop_path ? `${BACKDROP_BASE_URL}${bestMatch.backdrop_path}` : undefined,
      imdbUrl,
    };
  } catch (err) {
    console.warn('Failed TMDB fetch in worker:', err);
    return {};
  }
}

async function callGemini(query: string, vibes: string[] | undefined, previousTitles: string[] | undefined, modelName: string, env: Env) {
  let finalQuery = query;
  if (vibes && vibes.length > 0) {
    finalQuery = `${finalQuery}\n\n[Active Vibe Filters: ${vibes.join(', ')}]`;
  }

  const exclusionText = previousTitles && previousTitles.length > 0
    ? `\n4. EXCLUSIONS: You MUST NOT recommend any of the following titles, as the user was just recommended them: ${previousTitles.join(', ')}.`
    : '';

  const prompt = `You are Next Film, an elite film & TV curator and cinematic intelligence system with encyclopedic knowledge of global cinema, auteur works, streaming television, and narrative craft.

USER PROMPT & PREFERENCES:
"""${finalQuery}"""

INPUT MODALITIES TO RECOGNIZE & HANDLE:
The user input may take diverse expressive forms:
1. SPECIFIC TITLES & WATCH HISTORY: (e.g. "Loved Dark and Severance, looking for...", "I liked Interstellar and Arrival").
2. MOOD, ATMOSPHERE & EMOTIONAL VIBES: (e.g. "Something atmospheric and mysterious", "A movie that feels like a rainy evening", "Something emotional, strange, and melancholic").
3. NEGATIVE & EXCLUSIONARY CONSTRAINTS: (e.g. "No superheroes. Give me something grounded", "I don't like action movies", "I loved Dune, but want something less action-heavy"). You MUST strictly honor negative constraints!
4. PACING, STYLE & CINEMATOGRAPHY: (e.g. "I want a slow-burn thriller with deep tension", "Something visually stunning with neo-noir aesthetics").
5. ACTIVE VIBE FILTERS: Any active vibe tags indicated via [Active Vibe Filters: ...].

TASK:
1. INPUT VALIDATION:
   - Accept: Specific titles, moods, genres, vibes, directors, themes, aesthetic descriptions, or pacing requests.
   - Reject (isValidRequest = false): Pure random keyboard mashing (e.g. 'asdfghjk', '12984712'), spam, or text with zero cinematic/viewing intent. If invalid, provide a polite errorMessage explaining what is needed.

2. CURATION (if valid):
   - Recommend EXACTLY 3 exceptional movies or TV shows tailored to the user's taste profile.
   - STRICT CONSTRAINT 1 (GENRE DIVERSITY): Each of the 3 recommendations MUST be of a COMPLETELY DIFFERENT GENRE from each other (e.g. Rec 1: Sci-Fi / Mystery, Rec 2: Psychological Thriller, Rec 3: Neo-Noir Drama).
   - STRICT CONSTRAINT 2 (STRICT EXCLUSION COMPLIANCE): Strictly avoid genres, tropes, or styles the user explicitly asked not to see.
    - STRICT CONSTRAINT 3 (BESPOKE "WHY FOR YOU"): For each recommendation, provide an insightful 1-2 sentence tailored explanation directly connecting to the user's specific mood, prompt, or referenced titles.
    - STRICT CONSTRAINT 4 (METADATA PRECISION & PURE TITLES): Provide the exact canonical title in the 'title' field (e.g. 'Dark', 'Interstellar', 'Severance'). NEVER include release years, parentheses, quotes, or format tags like '(TV Series)' or '(Miniseries)' in the title field—put the release year ONLY in the 'year' field.${exclusionText}`;

  const responseSchema = {
    type: 'object',
    properties: {
      isValidRequest: {
        type: 'boolean',
        description: 'True if the user input contains recognizable movie/TV titles, moods, genres, or viewing preferences. False if pure random gibberish.'
      },
      errorMessage: {
        type: 'string',
        description: 'If isValidRequest is false, provide a polite error message. If true, provide an empty string.'
      },
      recommendations: {
        type: 'array',
        description: 'If isValidRequest is true, exactly 3 distinct-genre recommendations. If false, empty array [].',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Unique identifier, e.g. rec-1, rec-2, rec-3' },
            title: { type: 'string', description: 'Canonical title of the movie or TV show' },
            year: { type: 'integer', description: 'Release year of the movie or TV show' },
            genre: { type: 'string', description: 'Distinctive, specific genre classification' },
            whyForYou: {
              type: 'string',
              description: '1-2 sentence curated reasoning connecting directly to the user prompt, mood, or watch history'
            }
          },
          required: ['id', 'title', 'year', 'genre', 'whyForYou']
        }
      }
    },
    required: ['isValidRequest', 'errorMessage', 'recommendations']
  };

  const targetModel = modelName || 'gemini-3.5-flash-lite';
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const response = await fetch(geminiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
        responseSchema: responseSchema
      }
    })
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const message = (errorBody as any)?.error?.message || `Gemini API error: ${response.statusText}`;
    throw new Error(message);
  }

  const data = await response.json() as any;
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) {
    throw new Error('No response generated from Gemini API.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch (err) {
    console.error('Failed to parse Gemini JSON output:', rawText, err);
    throw new Error('The AI response could not be parsed. Please try again.');
  }

  if (parsed.isValidRequest === false) {
    throw new Error(parsed.errorMessage || 'I could not recognize any movies or shows in your input. Please try again with real titles.');
  }

  const items = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
  if (items.length === 0) {
    throw new Error('No recommendations were generated. Please try again with different titles.');
  }

  return items.slice(0, 3).map((item: any, idx: number) => {
    const rawTitle = typeof item.title === 'string' ? item.title : 'Untitled Recommendation';
    const cleanTitle = rawTitle
      .replace(/\s*[([{].*?[)\]}]/g, '')
      .replace(/^["']+|["']+$/g, '')
      .trim();

    return {
      id: item.id || `rec-${idx}-${Date.now()}`,
      title: cleanTitle || rawTitle,
      year: item.year || '',
      type: 'Movie',
      genre: item.genre || 'Cinematic',
      whyForYou: item.whyForYou || 'Recommended based on your watch history.',
      synopsis: 'No synopsis available.'
    };
  });
}

async function handleApiRequest(request: any, env: Env, url: URL): Promise<any> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*', 
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (url.pathname === '/api/recommendations' && request.method === 'POST') {
      const clientIp = request.headers.get('cf-connecting-ip') || 'unknown';

      if (isRateLimited(clientIp, 4, 30)) {
        return new Response(
          JSON.stringify({
            error: "You've requested several recommendations recently. Please pause for a moment before trying again."
          }),
          {
            status: 429,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      const body = await request.json() as any;
      const { query, vibes, previousTitles } = body;

      if (!query || typeof query !== 'string') {
        return new Response(JSON.stringify({ error: 'Missing or invalid query parameter' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const selectedModel = 'gemini-3.5-flash-lite';

      let items: any[] = [];
      try {
        items = await callGemini(query, vibes, previousTitles, selectedModel, env);
      } catch (err: unknown) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const isHighDemandOrOverloaded =
          rawMsg.toLowerCase().includes('high demand') ||
          rawMsg.toLowerCase().includes('unavailable') ||
          rawMsg.toLowerCase().includes('503') ||
          rawMsg.toLowerCase().includes('overloaded');

        if (isHighDemandOrOverloaded) {
          console.warn(`[NextFilm] ${selectedModel} is at capacity. Automatically falling back to gemini-3.7-flash...`);
          try {
            items = await callGemini(query, vibes, previousTitles, 'gemini-3.7-flash', env);
          } catch (fallbackErr: unknown) {
            console.warn('[NextFilm] Fallback model also encountered an error:', fallbackErr);
            const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
            throw new Error(fallbackMsg);
          }
        } else {
          throw new Error(rawMsg);
        }
      }

      // Sequentially fetch TMDB data for all items to avoid rate limits (300ms delay)
      const itemsWithPosters = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const tmdbData = await fetchTMDBDataForTitleServer(item.title, item.year?.toString(), env);
        itemsWithPosters.push({ 
          ...item, 
          posterUrl: tmdbData.posterUrl, 
          rating: tmdbData.rating,
          backdropUrl: tmdbData.backdropUrl,
          imdbUrl: tmdbData.imdbUrl,
          synopsis: tmdbData.synopsis || item.synopsis || 'No synopsis available.',
          year: tmdbData.year || item.year,
          type: tmdbData.type || item.type
        });
        
        // Stagger requests to TMDB to prevent burst connection drops
        if (i < items.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }

      return new Response(JSON.stringify(itemsWithPosters), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('API Error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Internal Server Error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
}
