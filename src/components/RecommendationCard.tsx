import React, { useCallback } from 'react';
import { Film, Tv, Sparkles, Star } from 'lucide-react';
import type { RecommendedItem } from '../types/movie';
import { getAmbientBackdropUrl, getSafeExternalUrl } from '../utils/validation';

interface RecommendationCardProps {
  item: RecommendedItem;
  onSelect: (item: RecommendedItem) => void;
}

const preloadedBackdrops = new Set<string>();

function preloadBackdrop(url: string | undefined): void {
  if (!url || preloadedBackdrops.has(url) || typeof Image === 'undefined') return;
  preloadedBackdrops.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}

export const RecommendationCard: React.FC<RecommendationCardProps> = React.memo(
  ({ item, onSelect }) => {
    const safePosterUrl = getSafeExternalUrl(item.posterUrl);
    const safeBackdropUrl = getSafeExternalUrl(item.backdropUrl);
    const ambientBackdropUrl = getAmbientBackdropUrl(safeBackdropUrl);
    const hasRating = typeof item.rating === 'number' && item.rating > 0;

    const handleClick = useCallback(() => {
      onSelect(item);
    }, [onSelect, item]);

    const handleWarmBackdrop = useCallback(() => {
      preloadBackdrop(safeBackdropUrl);
    }, [safeBackdropUrl]);

    return (
      <button
        type="button"
        onClick={handleClick}
        onPointerEnter={handleWarmBackdrop}
        onFocus={handleWarmBackdrop}
        className="tactile-panel recommendation-card-link rec-card-container rec-card-button"
        aria-label={`View details for ${item.title}${item.year ? ` (${item.year})` : ''}`}
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--border-soft)',
          position: 'relative',
          color: 'inherit',
          overflow: 'hidden',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        {/* Lightweight w300 Ambient Backdrop Glow */}
        {ambientBackdropUrl && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 0,
              pointerEvents: 'none',
              opacity: 0.25,
              backgroundImage: `url(${ambientBackdropUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: 'blur(12px) saturate(1.15)',
              transform: 'translateZ(0) scale(1.1)',
              maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)',
            }}
          />
        )}

        {/* Card Content Container */}
        <div
          className="rec-card-content"
          style={{
            position: 'relative',
            zIndex: 1,
            width: '100%',
          }}
        >
          {/* Top Genre & Type Tag */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10.5px',
                fontWeight: 700,
                letterSpacing: '0.07em',
                color: 'var(--ink)',
                textTransform: 'uppercase',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                minWidth: 0,
                opacity: 0.8,
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  width: '10px',
                  height: '1px',
                  backgroundColor: 'var(--accent)',
                  flexShrink: 0,
                }}
              />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {item.genre}
              </span>
            </div>
            <div
              className="tactile-chip"
              style={{ fontSize: '10px', flexShrink: 0, padding: '3px 7px', display: 'flex', alignItems: 'center', gap: '3px' }}
            >
              {item.type === 'Show' ? (
                <Tv size={11} style={{ color: 'var(--accent)' }} />
              ) : (
                <Film size={11} style={{ color: 'var(--accent)' }} />
              )}
              <span>{item.type.toUpperCase()}</span>
            </div>
          </div>

          {/* Movie Poster */}
          {safePosterUrl ? (
            <div
              style={{
                width: '100%',
                aspectRatio: '2/3',
                borderRadius: '8px',
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <img
                src={safePosterUrl}
                alt={`Poster for ${item.title}`}
                loading="lazy"
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              {/* Inset Shadow Overlay */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '8px',
                  boxShadow:
                    'inset 0 10px 20px rgba(0, 0, 0, 0.85), inset 0 3px 8px rgba(0, 0, 0, 0.95), inset 0 0 0 1px rgba(0, 0, 0, 0.8)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          ) : (
            <div
              className="tactile-recessed"
              style={{
                width: '100%',
                aspectRatio: '2/3',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                letterSpacing: '0.05em',
              }}
            >
              NO POSTER
            </div>
          )}

          {/* Title & Metadata */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
            <h3
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(18px, 3.8vw, 22px)',
                fontWeight: 800,
                color: 'var(--ink)',
                letterSpacing: '-0.02em',
                lineHeight: 1.15,
                margin: 0,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                lineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {item.title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-end', flexShrink: 0, marginTop: '2px' }}>
              {hasRating && (
                <span className="tactile-recessed card-meta-pill card-meta-rating">
                  <Star size={10} fill="currentColor" /> {item.rating!.toFixed(1)}
                </span>
              )}
              {item.year && (
                <span className="tactile-recessed card-meta-pill card-meta-year">
                  {item.year}
                </span>
              )}
            </div>
          </div>

          {/* AI Recommendation Reason */}
          <div
            className="tactile-recessed"
            style={{
              padding: '10px 12px',
              borderLeft: '2.5px solid var(--accent)',
              backgroundColor: 'rgba(0, 0, 0, 0.3)',
              borderRadius: '0 6px 6px 0',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                marginBottom: '4px',
                fontFamily: 'var(--font-mono)',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.05em',
                color: 'var(--accent)',
                textTransform: 'uppercase',
              }}
            >
              <Sparkles size={10} />
              <span>Why For You</span>
            </div>
            <p
              style={{
                fontSize: '12.5px',
                lineHeight: '1.45',
                color: 'var(--ink)',
                fontStyle: 'italic',
                opacity: 0.9,
                margin: 0,
              }}
            >
              {item.whyForYou}
            </p>
          </div>

          {/* Synopsis */}
          <p
            style={{
              fontSize: '13px',
              lineHeight: '1.45',
              color: 'var(--body)',
              margin: 0,
              display: '-webkit-box',
              WebkitLineClamp: 3,
              lineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {item.synopsis}
          </p>
        </div>
      </button>
    );
  }
);
