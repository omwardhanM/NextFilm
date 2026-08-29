import { useState, useRef, useEffect } from 'react';
import { Sparkles, AlertCircle, RefreshCw, ChevronRight, Plus, Check } from 'lucide-react';
import type { RecommendedItem } from './types/movie';
import { getRecommendations } from './services/nfAI_Service';
import { RecommendationCard } from './components/RecommendationCard';
import { BackdropModal } from './components/BackdropModal';
import { BrailleLoader, SimpleBrailleLoader } from './components/BrailleLoader';
import { validateRecommendationInput } from './utils/validation';



const PROMPT_PHRASES = [
  'cinematic taste',
  'watch history',
  'current mood',
  'favorite movies',
  'comfort shows',
  'late-night craving',
  'guilty pleasures'
];

const TASTE_CHIPS = [
  'Atmospheric',
  'Mind-Bending',
  'Slow Burn',
  'Neo-Noir',
  'Psychological',
  'Cozy & Warm'
];

const PLACEHOLDER_PROMPTS = [
  'I liked Interstellar, but now I am looking for...',
  'Something atmospheric and mysterious like...',
  'I want a slow-burn thriller with...',
  'Loved Dark and Severance, looking for...',
  'Something emotional, strange, and...',
  'A movie that feels like a rainy...',
  'No superheroes. Give me something...',
  'Something visually stunning with...',
  'I loved Dune, but want something...'
];

function useTypewriter(words: string[], shouldStop = false, typingSpeed = 60, deletingSpeed = 30, pauseTime = 5500) {
  const [text, setText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);

  const isFinished = shouldStop && text === words[0] && !isDeleting;

  useEffect(() => {
    // If shouldStop is true, already on index 0 ('cinematic taste'), and fully typed: halt all timers
    if (shouldStop && wordIndex === 0 && text === words[0] && !isDeleting) {
      return;
    }

    const targetWordIndex = shouldStop ? 0 : wordIndex % words.length;
    const currentWord = words[targetWordIndex];

    let delay = isDeleting ? deletingSpeed : typingSpeed;

    if (!isDeleting && text === currentWord) {
      if (shouldStop && targetWordIndex === 0) {
        return;
      }
      // When submitted, initiate smooth deletion quickly (350ms) instead of waiting full pause
      delay = shouldStop ? 350 : pauseTime;
    } else if (isDeleting && text === '') {
      delay = 180;
    }

    const timer = setTimeout(() => {
      if (!isDeleting) {
        if (text === currentWord) {
          if (!shouldStop || targetWordIndex !== 0) {
            setIsDeleting(true);
          }
        } else {
          setText(currentWord.slice(0, text.length + 1));
        }
      } else {
        if (text === '') {
          setIsDeleting(false);
          if (shouldStop) {
            setWordIndex(0); // Route directly to 'cinematic taste'
          } else {
            setWordIndex((prev) => (prev + 1) % words.length);
          }
        } else {
          setText(currentWord.slice(0, text.length - 1));
        }
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [text, isDeleting, wordIndex, words, shouldStop, typingSpeed, deletingSpeed, pauseTime]);

  return { text, isFinished };
}

export function App() {
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const { text: animatedPhrase, isFinished } = useTypewriter(PROMPT_PHRASES, hasSubmitted);
  const [userInput, setUserInput] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isPlaceholderFading, setIsPlaceholderFading] = useState(false);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedItem[] | null>(null);
  const [selectedBackdrop, setSelectedBackdrop] = useState<RecommendedItem | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Smoothly rotate placeholder periodically when input is empty
  useEffect(() => {
    if (userInput.trim()) return;

    const interval = setInterval(() => {
      setIsPlaceholderFading(true);
      setTimeout(() => {
        setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_PROMPTS.length);
        setIsPlaceholderFading(false);
      }, 250);
    }, 4200);

    return () => clearInterval(interval);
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

    setIsLoading(true);
    setErrorMsg(null);

    // Auto-scroll immediately to skeleton loader / results on submit
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    try {
      const previousTitles = isRefresh && recommendations ? recommendations.map(r => r.title) : undefined;
      const items = await getRecommendations(userInput, previousTitles, selectedVibes);
      
      setRecommendations(items);

      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Recommendation failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Laser Scanline when Generating */}
      <div className={`scanline ${isLoading ? 'scanning' : ''}`} />

      <main className="app-container" style={{ maxWidth: '1200px', margin: '0 auto', padding: '8vh 20px 60px' }}>
        {/* Simple Hero Section */}
        <section className="hero-section">
          <div className="hero-brand-group">
            <img src="/logo.svg" alt="Next Film Logo" className="hero-brand-logo" />
            <span className="hero-brand-title">
              <span style={{ color: '#fffcf2' }}>Next</span><span style={{ color: 'var(--accent)' }}>Film</span>
            </span>
          </div>

          <h1 className="hero-headline">
            <span className="hero-line hero-line-1">
              Describe your{' '}
              <span className="hero-animated-slot">
                {animatedPhrase}
                <span 
                  className={`typewriter-cursor ${isFinished ? 'finished' : ''}`}
                  aria-hidden="true"
                >
                  |
                </span>
              </span>
            </span>
            <span className="hero-line hero-line-2">
              Get finely <span style={{ color: 'var(--accent)' }}>tailored</span> recommendations.
            </span>
          </h1>
        </section>

        {/* Freeform Input Panel */}
        <section className="tactile-panel" style={{ padding: '28px 24px', marginBottom: '36px' }}>
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
              <label className="label-micro-accent" style={{ fontSize: '13px', letterSpacing: '0.12em' }}>
                WHAT Movies/Tv Shows HAVE YOU ENJOYED LATELY?
              </label>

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
                value={userInput}
                onChange={(e) => {
                  setUserInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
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
                  outline: 'none',
                  resize: 'vertical'
                }}
              />
            </div>

            {/* Action Row: Quick Vibes Chips + Submit CTA */}
            <div className="action-row" style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%'
            }}>
              {/* Quick Taste Chips */}
              <div className="quick-vibes-strip" style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                flexWrap: 'nowrap',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                minWidth: 0
              }}>
                <span className="label-micro" style={{ fontSize: '11px', fontWeight: 700, color: 'rgba(255, 255, 255, 0.8)', letterSpacing: '0.06em', marginRight: '2px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  QUICK VIBES:
                </span>
                {TASTE_CHIPS.map((chip) => {
                  const isActive = selectedVibes.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleVibe(chip)}
                      className={`taste-chip ${isActive ? 'active' : ''}`}
                      title={isActive ? `Active vibe: ${chip} (click to toggle off)` : `Click to activate ${chip} vibe`}
                      aria-pressed={isActive}
                      style={{ flexShrink: 0 }}
                    >
                      {isActive ? (
                        <Check size={12} strokeWidth={3} />
                      ) : (
                        <Plus size={12} style={{ opacity: 0.75 }} />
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
                    <Sparkles size={16} />
                    <span>Recommend</span>
                    <ChevronRight size={15} />
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Error Alert */}
        {errorMsg && (
          <div style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '28px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            color: '#f87171',
            fontSize: '13.5px'
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Output Section */}
        <div ref={resultsRef} style={{ scrollMarginTop: '20px' }}>
          {isLoading && (
            <div style={{ marginBottom: '40px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
                <BrailleLoader />
                <h2 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '20px',
                  fontWeight: 700,
                  color: 'var(--ink)'
                }}>
                  Analyzing Your Taste & Curating Genres...
                </h2>
              </div>
              <div className="recommendations-grid">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="skeleton-card" style={{ padding: '24px', gap: '16px' }}>
                    
                    {/* Poster Skeleton */}
                    <div className="skeleton-block" style={{ width: '100%', aspectRatio: '2/3', borderRadius: '10px' }} />
                    
                    {/* Title & Year Skeleton */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', minHeight: '68px', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <div className="skeleton-block" style={{ width: '85%', height: '26px', marginBottom: '8px' }} />
                        <div className="skeleton-block" style={{ width: '50%', height: '26px' }} />
                      </div>
                      <div className="skeleton-block" style={{ width: '45px', height: '18px', borderRadius: '4px', flexShrink: 0 }} />
                    </div>

                    {/* Why For You Skeleton */}
                    <div className="tactile-recessed" style={{ padding: '14px 16px', borderRadius: '0 8px 8px 0', borderLeft: '3px solid rgba(255,255,255,0.05)' }}>
                      <div className="skeleton-block" style={{ width: '40%', height: '12px', marginBottom: '12px' }} />
                      <div className="skeleton-block" style={{ width: '100%', height: '14px', marginBottom: '8px' }} />
                      <div className="skeleton-block" style={{ width: '85%', height: '14px' }} />
                    </div>

                    {/* Synopsis Skeleton */}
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
              <div className="results-header" style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '20px'
              }}>
                <div>

                  <h2 style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '26px',
                    fontWeight: 800,
                    color: 'var(--ink)',
                    marginTop: '2px',
                    letterSpacing: '-0.02em'
                  }}>
                    Recommended For You
                  </h2>
                </div>

                <div 
                  className="tactile-recessed" 
                  style={{ 
                    padding: '6px', 
                    borderRadius: '12px', 
                    display: 'inline-flex',
                    backgroundColor: 'rgba(0,0,0,0.7)'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSubmit(undefined, true)}
                    disabled={isLoading}
                    className="tactile-btn"
                    style={{ 
                      background: '#232320',
                      border: '1px solid rgba(0,0,0,0.8)',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05)',
                      margin: 0,
                      borderRadius: '8px'
                    }}
                  >
                    <RefreshCw size={14} style={{ color: 'var(--accent)' }} />
                    <span>Refresh Recommendations</span>
                  </button>
                </div>
              </div>

              {/* 3 Distinct Genre Cards Grid / Mobile Carousel */}
              <div className="recommendations-grid">
                {recommendations.map((item) => (
                  <RecommendationCard key={item.id} item={item} onClick={() => setSelectedBackdrop(item)} />
                ))}
              </div>

              {/* Mobile Swipe Hint */}
              <div className="mobile-scroll-hint">
                <span>← Swipe cards to explore →</span>
              </div>
            </section>
          )}
        </div>

        {/* Backdrop Modal */}
        <BackdropModal item={selectedBackdrop} onClose={() => setSelectedBackdrop(null)} />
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
              title="Powered by The Movie Database (TMDB)"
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
                title="Powered by The Movie Database (TMDB)"
              >
                TMDB Api is used.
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
