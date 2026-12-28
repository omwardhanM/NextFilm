# Next Film

> **AI Powered Movies & TV Shows Recommendations**
>
> **Live Demo**: [nextfilm.pages.dev](https://nextfilm.pages.dev)

Next Film is a cinematic curation platform powered by Google Gemini AI and The Movie Database (TMDB) that delivers three distinct-genre movie and TV recommendations tailored to your tastes, mood, watch history, and aesthetic preferences.

---

## Features

- **Natural & Multilingual Input**: Enter specific titles (*"Loved Dark and Severance"*), moods (*"rainy Sunday melancholic vibe"*), negative constraints (*"no superheroes"*), or non-Latin titles (*"千と千尋の神隠し"*, *"기생충"*). Supports `Ctrl/Cmd + Enter` to submit.
- **Quick Vibe Filters**: Instant toggles for Atmospheric, Mind-Bending, Slow Burn, Neo-Noir, Psychological, and Cozy & Warm.
- **Resilient 3-Tier Gemini Cascade**: Automatically routes requests across **`gemini-helium` → `gemini-3.8-flash` → `gemini-3.5-flash-lite`** with `QuotaFailure`/`RetryInfo` cooldown tracking and a bounded wall-clock timeout budget.
- **Rich TMDB Enrichment**: Single-call `append_to_response` details with HD posters/backdrops, ratings, US certifications, runtime/seasons/episodes/status, taglines, director/creator credits, official YouTube trailer links, and direct IMDb & TMDB links—cached at the edge for 24 hours via `caches.default`.
- **Session Exclusion Memory**: Tracks up to 30 recommended titles across refreshes for the active prompt so repeated clicks stay fresh.
- **Security & Accessibility**: Zero exposed client-side API keys, CSP/security headers (`public/_headers`), bounded streaming request validation, scoped CORS, keyboard focus trapping/restoration in modals, `:focus-visible` outlines, and `prefers-reduced-motion` support.

---

## Tech Stack

- **Frontend**: React 19, TypeScript 7 (`strict`), Vite 8, Vanilla CSS design tokens.
- **Backend / Edge Proxy**: Cloudflare Pages Advanced Mode (`worker/index.ts` bundled to `dist/_worker.js` via `esbuild`).
- **AI Intelligence**: Google Gemini `generateContent` v1beta API (3-tier fallback chain, `x-goog-api-key` auth, `responseSchema`).
- **Movie Data**: TMDB v3 API (`append_to_response`, v3 key or v4 Bearer JWT auto-detected).
- **Tooling**: `oxlint`, `vitest`, GitHub Actions CI.

---

## Getting Started

### Prerequisites

- Node.js ≥ v22 (v26 Active LTS recommended via `nvm use`)
- npm

### 1. Installation & Environment Setup

```bash
git clone https://github.com/omwardhanM/NextFilm.git
cd NextFilm
npm install
cp .dev.vars.example .dev.vars
```

Add your API keys to `.dev.vars`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
TMDB_API_KEY=your_tmdb_api_key_here
```

- Get a **Gemini API key** at [Google AI Studio](https://aistudio.google.com/).
- Get a **TMDB API key** at [The Movie Database Settings](https://www.themoviedb.org/settings/api) (v3 key or v4 Read Access Token both work).

### 2. Local Development

Run the Cloudflare Pages Worker proxy and the Vite frontend together:

```bash
# Terminal 1: Backend Pages Worker (port 8787)
npm run dev:worker

# Terminal 2: Vite Frontend Dev Server (port 5173)
npm run dev
```

Visit `http://localhost:5173`.

### 3. Scripts & Checks

| Command | Purpose |
| :--- | :--- |
| `npm run check` | Runs `lint`, `typecheck`, `test`, and `build` |
| `npm run lint` | Runs `oxlint` (with `typescript/no-explicit-any: error`) |
| `npm run typecheck` | Runs `tsc -b --noEmit` across `app`, `node`, and `worker` |
| `npm test` | Runs Vitest unit tests (`src/` and `worker/`) |
| `npm run build` | Builds Vite SPA + `dist/_worker.js` |

### 4. API Endpoints

- `GET /api/health` — Returns `{ ok: true, configured: { gemini, tmdb } }` (no secrets exposed).
- `POST /api/recommendations` — Accepts `{ query, vibes?, previousTitles? }` (≤16 KB JSON), returns 3 enriched `RecommendedItem` objects or `{ error, code, requestId }`.

### 5. Deploy to Cloudflare Pages

Configure `GEMINI_API_KEY` and `TMDB_API_KEY` as encrypted secrets on your Pages project (either via Cloudflare Dashboard or CLI):

```bash
npx wrangler pages secret put GEMINI_API_KEY --project-name nextfilm
npx wrangler pages secret put TMDB_API_KEY --project-name nextfilm
npm run build && npx wrangler pages deploy dist --project-name nextfilm --branch main
```

For global rate limiting across Cloudflare PoPs, add a **WAF Rate Limiting rule** targeting `POST /api/recommendations` in the Cloudflare Dashboard (the Worker also enforces an in-isolate burst guard).

---

## Attribution & License

- *This product uses the TMDB API but is not endorsed or certified by TMDB.*
- Licensed under GNU Affero General Public License v3.0 ([AGPL-3.0](LICENSE)).
