import React, { useEffect, useState, useCallback, useRef } from 'react';
import { X, ExternalLink, Film, Tv, Star, Sparkles, Play, Clock } from 'lucide-react';
import type { RecommendedItem } from '../types/movie';
import { getAmbientBackdropUrl, getSafeExternalUrl } from '../utils/validation';

interface BackdropModalProps {
  item: RecommendedItem | null;
  onClose: () => void;
}

const CLOSE_ANIMATION_MS = 280;
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function formatRuntimeOrSeasons(item: RecommendedItem): string | null {
  if (item.type === 'Movie' && typeof item.runtimeMinutes === 'number' && item.runtimeMinutes > 0) {
    return `${item.runtimeMinutes} min`;
  }
  if (item.type === 'Show') {
    const parts: string[] = [];
    if (typeof item.seasons === 'number' && item.seasons > 0) {
      parts.push(`${item.seasons}S`);
    }
    if (typeof item.episodes === 'number' && item.episodes > 0) {
      parts.push(`${item.episodes}E`);
    }
    if (item.showStatus) {
      parts.push(item.showStatus);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }
  return null;
}

export const BackdropModal: React.FC<BackdropModalProps> = ({ item, onClose }) => {
  const [closingItemId, setClosingItemId] = useState<string | null>(null);
  const closingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isClosingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isClosing = item !== null && closingItemId === item.id;

  const clearClosingTimer = useCallback(() => {
    if (closingTimerRef.current !== null) {
      clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    if (!item || isClosingRef.current) return;
    isClosingRef.current = true;
    setClosingItemId(item.id);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    clearClosingTimer();
    closingTimerRef.current = setTimeout(
      () => {
        closingTimerRef.current = null;
        isClosingRef.current = false;
        setClosingItemId(null);
        onClose();
      },
      reducedMotion ? 0 : CLOSE_ANIMATION_MS
    );
  }, [item, clearClosingTimer, onClose]);

  // Clear pending close timer when item changes or modal unmounts.
  useEffect(() => {
    isClosingRef.current = false;
    return () => {
      clearClosingTimer();
    };
  }, [item, clearClosingTimer]);

  // Focus management, Tab trap, Escape key, and body scroll lock.
  useEffect(() => {
    if (!item) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus close button on next frame after dialog mounts.
    const rafId = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [item, handleClose]);

  if (!item) return null;

  const searchQuery = [item.title, item.year].filter(Boolean).join(' ');
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`;
  const safeBackdropUrl = getSafeExternalUrl(item.backdropUrl);
  const ambientBackdropUrl = getAmbientBackdropUrl(safeBackdropUrl);
  const safeImdbUrl = getSafeExternalUrl(item.imdbUrl);
  const safeTmdbUrl = getSafeExternalUrl(item.tmdbUrl);
  const safeTrailerUrl = getSafeExternalUrl(item.trailerUrl);
  const durationLabel = formatRuntimeOrSeasons(item);
  const hasRating = typeof item.rating === 'number' && item.rating > 0;

  return (
    <div
      className={`modal-overlay-pad ${isClosing ? 'crt-overlay crt-overlay-closing' : 'crt-overlay'}`}
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-movie-title"
        className={`tactile-panel modal-container ${isClosing ? 'crt-modal crt-modal-closing' : 'crt-modal'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compositor-only CRT phosphor flash overlay */}
        <div
          className={`crt-flash-layer ${isClosing ? 'crt-flash-closing' : 'crt-flash-opening'}`}
          aria-hidden="true"
        />

        {/* Lightweight w300 Ambient Backdrop Glow on Outer Frame */}
        {ambientBackdropUrl && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 0,
              pointerEvents: 'none',
              opacity: 0.22,
              backgroundImage: `url(${ambientBackdropUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: 'blur(12px) saturate(1.15)',
              transform: 'translateZ(0) scale(1.1)',
              maskImage:
                'linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 32%, rgba(0, 0, 0, 0.55) 55%, rgba(0, 0, 0, 0.08) 78%, rgba(0, 0, 0, 0) 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 32%, rgba(0, 0, 0, 0.55) 55%, rgba(0, 0, 0, 0.08) 78%, rgba(0, 0, 0, 0) 100%)',
            }}
          />
        )}

        {/* Recessed Inner Screen Viewport */}
        <div className="modal-inner-screen">
          {/* Top Backdrop Image Viewport */}
          <div className="modal-backdrop-viewport">
            {safeBackdropUrl ? (
              <img
                src={safeBackdropUrl}
                alt={item.title}
                decoding="async"
                className="modal-backdrop-img"
              />
            ) : (
              <div className="modal-backdrop-empty">NO BACKDROP AVAILABLE</div>
            )}

            {/* Lightweight Gradient Overlays (zero nested backdrop-filter) */}
            <div className="modal-overlay-radial" />
            <div className="modal-overlay-darken" />
            <div className="modal-overlay-cavity" />
          </div>

          {/* Close Button */}
          <button
            ref={closeBtnRef}
            type="button"
            onClick={handleClose}
            className="modal-close-btn"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>

          {/* Content Section / HUD Shelf */}
          <div className="modal-hud-content">
            <div className="modal-content-grid">
              {/* Main Info */}
              <div className="modal-main-info">
                {/* Cohesive HUD Metadata Badges */}
                <div className="modal-badges-row">
                  <span className="tactile-chip modal-badge-chip">
                    {item.type === 'Show' ? (
                      <Tv size={12} style={{ color: 'var(--accent)' }} />
                    ) : (
                      <Film size={12} style={{ color: 'var(--accent)' }} />
                    )}
                    <span>{item.type}</span>
                  </span>

                  <span className="tactile-recessed modal-badge-recessed modal-badge-genre">
                    {item.genre}
                  </span>

                  {item.contentRating && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-cert">
                      {item.contentRating}
                    </span>
                  )}

                  {hasRating && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-rating">
                      <Star size={11} fill="currentColor" /> {item.rating!.toFixed(1)}
                    </span>
                  )}

                  {item.year && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-year">
                      {item.year}
                    </span>
                  )}

                  {durationLabel && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-duration">
                      <Clock size={11} style={{ opacity: 0.8 }} />
                      <span>{durationLabel}</span>
                    </span>
                  )}
                </div>

                {/* Title */}
                <h2 id="modal-movie-title" className="modal-title">
                  {item.title}
                </h2>

                {/* Tagline & Credits */}
                {(item.tagline || item.creditsLabel) && (
                  <div className="modal-meta-lines">
                    {item.tagline && <p className="modal-tagline">“{item.tagline}”</p>}
                    {item.creditsLabel && <p className="modal-credits">{item.creditsLabel}</p>}
                  </div>
                )}

                {/* Synopsis */}
                <p className="modal-synopsis">{item.synopsis}</p>
              </div>

              {/* CTA & Actions Column */}
              <div className="modal-cta-col">
                {/* AI Curation Match Card */}
                <div className="modal-why-box tactile-recessed">
                  <div className="modal-why-header">
                    <Sparkles size={11} />
                    <span>Why For You</span>
                  </div>
                  <p className="modal-why-text">{item.whyForYou}</p>
                </div>

                {/* Action Buttons */}
                <div className="modal-action-buttons">
                  <a
                    href={googleSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile-btn-google modal-action-btn"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" style={{ flexShrink: 0 }} aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.35 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
                    </svg>
                    <span>Google</span>
                    <ExternalLink size={11} style={{ opacity: 0.55 }} aria-hidden="true" />
                  </a>

                  {safeImdbUrl && (
                    <a
                      href={safeImdbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-btn-imdb modal-action-btn"
                    >
                      <span>IMDb</span>
                      <ExternalLink size={11} style={{ opacity: 0.65 }} aria-hidden="true" />
                    </a>
                  )}

                  {safeTrailerUrl && (
                    <a
                      href={safeTrailerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-btn-trailer modal-action-btn"
                    >
                      <Play size={12} fill="currentColor" aria-hidden="true" />
                      <span>Trailer</span>
                    </a>
                  )}

                  {safeTmdbUrl && (
                    <a
                      href={safeTmdbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-btn-tmdb modal-action-btn"
                    >
                      <span>TMDB</span>
                      <ExternalLink size={11} style={{ opacity: 0.7 }} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
