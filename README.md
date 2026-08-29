# Next Film

> **AI Powered Movies & TV Shows Recommendations**
>
> 🌐 **Live Demo**: [nextfilm.pages.dev](https://nextfilm.pages.dev)

Next Film is a cinematic curation platform that uses Gemini AI and The Movie Database (TMDB) to deliver tailored movie and television recommendations based on your tastes, current mood, watch history, and aesthetic preferences.

---

## ✨ Features

- **Conversational & Natural Input**: Express anything from specific movie titles ("*Loved Dark and Severance*") to moods ("*rainy Sunday melancholic vibe*").
- **Quick Vibe Filters**: Instant toggles for Atmospheric, Mind-Bending, Slow Burn, Neo-Noir, Psychological, and Cozy moods.
- **Model Switcher**: Select between **Gemini 3.5 Flash-Lite** (ultra-fast responses) and **Gemini 3.7 Flash** (deep reasoning & nuance).
- **Rich TMDB Metadata**: Live HD posters, backdrops, ratings, synopses, release dates, and direct links to IMDb & TMDB.
- **Exclusion Memory**: Automatically prevents repeated recommendations during refresh sessions.
- **Serverless Architecture**: Zero exposed client-side API keys, powered by Cloudflare Workers and Vite SPA static assets.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Vanilla CSS design tokens.
- **Backend / Edge Proxy**: Cloudflare Workers with Node.js compatibility (`worker/index.ts`).
- **AI Intelligence**: Google Gemini API via serverless edge streaming/fetch.
- **Movie Data**: TMDB (The Movie Database) API.

---

## 🚀 Getting Started

### Prerequisites

- Node.js ≥ v22 (v24 recommended via `nvm use`)
- npm

### 1. Installation & Environment Setup

```bash
# Clone the repository
git clone https://github.com/<your-username>/next-film.git
cd next-film

# Install dependencies
npm install

# Copy or rename the example environment file
cp .dev.vars.example .dev.vars
```

Open `.dev.vars` and add your API keys:

```env
GEMINI_API_KEY=your_gemini_api_key_here
TMDB_API_KEY=your_tmdb_api_key_here
```

> **Note:**
> - Get a free **Gemini API key** at [Google AI Studio](https://aistudio.google.com/).
> - Get a free **TMDB API key** at [The Movie Database Settings](https://www.themoviedb.org/settings/api).

### 2. Local Development

Start the Cloudflare Worker backend and the Vite frontend simultaneously:

```bash
# Terminal 1: Backend Worker Proxy (port 8787)
npm run dev:worker

# Terminal 2: Vite Frontend Dev Server (port 5173)
npm run dev
```

Visit `http://localhost:5173` in your browser.

### 3. Deploy to Cloudflare

Set your production secrets and deploy:

```bash
# Add secrets to Cloudflare
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put TMDB_API_KEY

# Build & deploy
npm run deploy
```

---

## 📄 License

GNU Affero General Public License v3.0 ([AGPL-3.0](LICENSE))

