import { useState, useRef, useEffect, useCallback } from 'react';
import { Sparkles, AlertCircle, RefreshCw, ChevronRight, Plus, Check } from 'lucide-react';
import { ALLOWED_VIBES, MAX_PREVIOUS_TITLES, MAX_QUERY_LENGTH } from './types/api';
import type { RecommendedItem } from './types/movie';
import { getRecommendations } from './services/nfAI_Service';
import { RecommendationCard } from './components/RecommendationCard';
import { BackdropModal } from './components/BackdropModal';
import { BrailleLoader, SimpleBrailleLoader } from './components/BrailleLoader';
import { HeroTypewriter } from './components/HeroTypewriter';
import { validateRecommendationInput } from './utils/validation';

const PLACEHOLDER_PROMPTS = [
  'I liked Interstellar, but now I am looking for...',
  'Something atmospheric and mysterious like...',
  'I want a slow-burn thriller with...',
  'Loved Dark and Severance, looking for...',
  'Something emotional, strange, and...',
  'A movie that feels like a rainy...',
  'No superheroes. Give me something...',
  'Something visually stunning with...',
  'I loved Dune, but want something...',
];

function buildRequestKey(query: string, vibes: string[]): string {
  return `${query.trim().toLowerCase()}::${[...vibes].sort().join('|')}`;
}

export function App() {
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [userInput, setUserInput] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isPlaceholderFading, setIsPlaceholderFading] = useState(false);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedItem[] | null>(null);
  const [selectedBackdrop, setSelectedBackdrop] = useState<RecommendedItem | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resultsRef = useRef<HTMLDivElement>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const placeholderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const seenTitlesRef = useRef<string[]>([]);
  const lastQueryKeyRef = useRef<string | null>(null);

  const clearScrollTimers = useCallback(() => {
    for (const id of scrollTimersRef.current) {
      clearTimeout(id);
    }
    scrollTimersRef.current = [];
  }, []);

  const handleSelectBackdrop = useCallback((item: RecommendedItem) => {
    setSelectedBackdrop(item);
  }, []);

  const handleCloseBackdrop = useCallback(() => {
    setSelectedBackdrop(null);
  }, []);

  // Abort any pending fetch and clear timers on unmount.
  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      if (placeholderTimerRef.current !== null) {
        clearTimeout(placeholderTimerRef.current);
      }
      clearScrollTimers();
    };
  }, [clearScrollTimers]);

  // Smoothly rotate placeholder periodically when input is empty.
  useEffect(() => {
    if (userInput.trim()) {
      return;
    }

    const interval = setInterval(() => {
      setIsPlaceholderFading(true);
      if (placeholderTimerRef.current !== null) {
        clearTimeout(placeholderTimerRef.current);
      }
      placeholderTimerRef.current = setTimeout(() => {
        placeholderTimerRef.current = null;
        setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_PROMPTS.length);
        setIsPlaceholderFading(false);
      }, 250);
    }, 4200);

    return () => {
      clearInterval(interval);
      if (placeholderTimerRef.current !== null) {
        clearTimeout(placeholderTimerRef.current);
        placeholderTimerRef.current = null;
      }
    };
  }, [userInput]);

  const toggleVibe = (chip: string) => {
    setSelectedVibes((prev) =>
      prev.includes(chip) ? prev.filter((v) => v !== chip) : [...prev, chip]
    );
  };

  const handleSubmit = async (e?: React.FormEvent, isRefresh: boolean = false) => {
    if (e) e.preventDefault();
    setHasSubmitted(true);

    const validation = validateRecommendationInput(userInput);
    if (!validation.isValid) {
      setErrorMsg(validation.error || 'Please enter valid movie or show titles.');
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    const requestKey = buildRequestKey(validation.sanitized, selectedVibes);
    if (!isRefresh || requestKey !== lastQueryKeyRef.current) {
      seenTitlesRef.current = [];
      lastQueryKeyRef.current = requestKey;
    }

    const previousTitles =
      isRefresh && seenTitlesRef.current.length > 0 ? [...seenTitlesRef.current] : undefined;

    setIsLoading(true);
    setErrorMsg(null);
    clearScrollTimers();

    scrollTimersRef.current.push(
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60)
    );

    try {
      const items = await getRecommendations(
        validation.sanitized,
        previousTitles,
        selectedVibes,
        controller.signal
      );

      if (controller.signal.aborted) return;

      // Accumulate unique titles seen across refreshes for this query+vibes pair.
      const seenLower = new Set(seenTitlesRef.current.map((t) => t.toLowerCase()));
      for (const item of items) {
        const key = item.title.toLowerCase();
        if (!seenLower.has(key)) {
          seenLower.add(key);
          seenTitlesRef.current.push(item.title);
        }
      }
      if (seenTitlesRef.current.length > MAX_PREVIOUS_TITLES) {
        seenTitlesRef.current = seenTitlesRef.current.slice(-MAX_PREVIOUS_TITLES);
      }

      setRecommendations(items);

      scrollTimersRef.current.push(
        setTimeout(() => {
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120)
      );
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Recommendation failed.');
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isLoading && userInput.trim()) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <>
      {/* Laser Scanline when Generating */}
      <div className={`scanline ${isLoading ? 'scanning' : ''}`} aria-hidden="true" />

      <main className="app-container" style={{ maxWidth: '1200px', margin: '0 auto', padding: '8vh 20px 60px' }}>
        {/* Hero Section */}
        <section className="hero-section">
          <div className="hero-brand-group">
            <img src="/logo.svg" alt="Next Film Logo" className="hero-brand-logo" />
            <span className="hero-brand-title">
              <span style={{ color: '#fffcf2' }}>Next</span>
              <span style={{ color: 'var(--accent)' }}>Film</span>
            </span>
          </div>

          <h1
            className="hero-headline"
            aria-label="Describe your cinematic taste. Get finely tailored recommendations."
          >
            <span className="hero-line hero-line-1" aria-hidden="true">
              Describe your <HeroTypewriter shouldStop={hasSubmitted} />
            </span>
            <span className="hero-line hero-line-2" aria-hidden="true">
              Get finely <span style={{ color: 'var(--accent)' }}>tailored</span> recommendations.
            </span>
          </h1>
        </section>

        {/* Freeform Input Panel */}
        <section className="tactile-panel" style={{ padding: '28px 24px', marginBottom: '36px' }}>
          <form onSubmit={handleSubmit}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '10px',
              }}
            >
              <label
                htmlFor="taste-prompt"
                className="label-micro-accent"
                style={{ fontSize: '13px', letterSpacing: '0.12em' }}
              >
                What movies or TV shows have you enjoyed lately?
              </label>

              {userInput.length >= 400 && (
                <span
                  className={`char-counter ${userInput.length > MAX_QUERY_LENGTH ? 'over-limit' : ''}`}
                >
                  {userInput.length} / {MAX_QUERY_LENGTH}
                </span>
              )}
            </div>

            <div className="tactile-recessed" style={{ position: 'relative', padding: '16px 18px', marginBottom: '24px' }}>
              {!userInput && (
                <div
                  className={`animated-placeholder ${isPlaceholderFading ? 'placeholder-exit' : 'placeholder-enter'}`}
                  aria-hidden="true"
                >
                  {PLACEHOLDER_PROMPTS[placeholderIndex]}
                </div>
              )}
              <textarea
                id="taste-prompt"
                value={userInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setUserInput(next);
                  if (next.trim() && isPlaceholderFading) setIsPlaceholderFading(false);
                  if (errorMsg) setErrorMsg(null);
                }}
                onKeyDown={handleTextareaKeyDown}
                maxLength={MAX_QUERY_LENGTH}
                rows={3}
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--ink)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '17px',
                  lineHeight: '1.6',
                  resize: 'vertical',
                }}
              />
            </div>

            {/* Action Row: Quick Vibes Chips + Submit CTA */}
            <div
              className="action-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                width: '100%',
              }}
            >
              {/* Quick Taste Chips */}
              <div
                className="quick-vibes-strip"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  flexWrap: 'nowrap',
                  overflowX: 'auto',
                  scrollbarWidth: 'none',
                  minWidth: 0,
                }}
              >
                <span
                  className="label-micro"
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.8)',
                    letterSpacing: '0.06em',
                    marginRight: '2px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  QUICK VIBES:
                </span>
                {ALLOWED_VIBES.map((chip) => {
                  const isActive = selectedVibes.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleVibe(chip)}
                      className={`taste-chip ${isActive ? 'active' : ''}`}
                      title={
                        isActive
                          ? `Active vibe: ${chip} (click to toggle off)`
                          : `Click to activate ${chip} vibe`
                      }
                      aria-pressed={isActive}
                      style={{ flexShrink: 0 }}
                    >
                      {isActive ? (
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                      ) : (
                        <Plus size={12} style={{ opacity: 0.75 }} aria-hidden="true" />
                      )}
                      <span>{chip}</span>
                    </button>
                  );
                })}
              </div>

              {/* Submit CTA */}
              <button
                type="submit"
                disabled={isLoading || !userInput.trim()}
                className="tactile-btn-accent"
                style={{ padding: '16px 32px', fontSize: '14px', flexShrink: 0 }}
              >
                {isLoading ? (
                  <>
                    <SimpleBrailleLoader size={16} />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} aria-hidden="true" />
                    <span>Recommend</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              borderRadius: '12px',
              padding: '14px 18px',
              marginBottom: '28px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: '#f87171',
              fontSize: '13.5px',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Output Section */}
        <div ref={resultsRef} style={{ scrollMarginTop: '20px' }}>
          {isLoading && (
            <div style={{ marginBottom: '40px' }}>
              <div
                role="status"
                aria-live="polite"
                style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}
              >
                <BrailleLoader />
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '20px',
                    fontWeight: 700,
                    color: 'var(--ink)',
                  }}
                >
                  Analyzing Your Taste &amp; Curating Genres...
                </h2>
              </div>
              <div className="recommendations-grid" aria-hidden="true">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="skeleton-card" style={{ padding: '24px', gap: '16px' }}>
                    <div className="skeleton-block" style={{ width: '100%', aspectRatio: '2/3', borderRadius: '10px' }} />

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', minHeight: '68px', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <div className="skeleton-block" style={{ width: '85%', height: '26px', marginBottom: '8px' }} />
                        <div className="skeleton-block" style={{ width: '50%', height: '26px' }} />
                      </div>
                      <div className="skeleton-block" style={{ width: '45px', height: '18px', borderRadius: '4px', flexShrink: 0 }} />
                    </div>

                    <div className="tactile-recessed" style={{ padding: '14px 16px', borderRadius: '0 8px 8px 0', borderLeft: '3px solid rgba(255,255,255,0.05)' }}>
                      <div className="skeleton-block" style={{ width: '40%', height: '12px', marginBottom: '12px' }} />
                      <div className="skeleton-block" style={{ width: '100%', height: '14px', marginBottom: '8px' }} />
                      <div className="skeleton-block" style={{ width: '85%', height: '14px' }} />
                    </div>

                    <div>
                      <div className="skeleton-block" style={{ width: '100%', height: '14px', marginBottom: '8px' }} />
                      <div className="skeleton-block" style={{ width: '92%', height: '14px', marginBottom: '8px' }} />
                      <div className="skeleton-block" style={{ width: '96%', height: '14px', marginBottom: '8px' }} />
                      <div className="skeleton-block" style={{ width: '70%', height: '14px' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isLoading && recommendations && (
            <section style={{ marginBottom: '40px' }}>
              <div
                className="results-header"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                  marginBottom: '20px',
                }}
              >
                <div>
                  <h2
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '26px',
                      fontWeight: 800,
                      color: 'var(--ink)',
                      marginTop: '2px',
                      letterSpacing: '-0.02em',
                    }}
                  >
                    Recommended For You
                  </h2>
                </div>

                <div
                  className="tactile-recessed"
                  style={{
                    padding: '6px',
                    borderRadius: '12px',
                    display: 'inline-flex',
                    backgroundColor: 'rgba(0,0,0,0.7)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void handleSubmit(undefined, true)}
                    disabled={isLoading}
                    className="tactile-btn"
                    style={{
                      background: '#232320',
                      border: '1px solid rgba(0,0,0,0.8)',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05)',
                      margin: 0,
                      borderRadius: '8px',
                    }}
                  >
                    <RefreshCw size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    <span>Refresh Recommendations</span>
                  </button>
                </div>
              </div>

              {/* 3 Distinct Genre Cards Grid / Mobile Carousel */}
              <div className="recommendations-grid">
                {recommendations.map((item) => (
                  <RecommendationCard
                    key={item.id}
                    item={item}
                    onSelect={handleSelectBackdrop}
                  />
                ))}
              </div>

              {/* Mobile Swipe Hint */}
              <div className="mobile-scroll-hint" aria-hidden="true">
                <span>← Swipe cards to explore →</span>
              </div>
            </section>
          )}
        </div>

        {/* Backdrop Modal */}
        <BackdropModal item={selectedBackdrop} onClose={handleCloseBackdrop} />
      </main>

      {/* Static Bottom Footer */}
      <footer className="app-footer">
        <div className="app-footer-inner">
          <div className="footer-brand-wrap">
            {/* TMDB Logo Link */}
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-logo-link"
              title="The Movie Database (TMDB)"
            >
              <img src="/tmdb.svg" alt="TMDB Logo" className="footer-tmdb-logo" />
            </a>

            {/* Attribution & Author Credits */}
            <div className="footer-text-group">
              <a
                href="https://www.themoviedb.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="footer-link"
                title="The Movie Database (TMDB)"
              >
                This product uses the TMDB API but is not endorsed or certified by TMDB.
              </a>

              <a
                href="https://omwardhan.pages.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="author-link"
                title="Portfolio of Omwardhan Mishra"
              >
                Developed by <strong>Omwardhan Mishra</strong>
              </a>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}

export default App;
