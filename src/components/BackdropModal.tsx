import React, { useEffect, useState, useCallback } from 'react';
import { X, ExternalLink, Film, Tv, Star, Sparkles } from 'lucide-react';
import type { RecommendedItem } from '../types/movie';

interface BackdropModalProps {
  item: RecommendedItem | null;
  onClose: () => void;
}

export const BackdropModal: React.FC<BackdropModalProps> = ({ item, onClose }) => {
  const [isClosing, setIsClosing] = useState(false);

  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, 420);
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    if (item) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, handleClose]);

  if (!item) return null;

  const searchQuery = [item.title, item.year].filter(Boolean).join(' ');
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`;

  return (
    <div 
      className={`modal-overlay-pad ${isClosing ? "crt-overlay crt-overlay-closing" : "crt-overlay"}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(10, 10, 10, 0.95)',
        backdropFilter: 'blur(10px)',
        padding: '24px'
      }}
      onClick={handleClose}
    >
      <div 
        className={`tactile-panel modal-container ${isClosing ? "crt-modal crt-modal-closing" : "crt-modal"}`}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '1200px',
          aspectRatio: '16/11',
          maxHeight: '92vh',
          backgroundColor: 'var(--surface)',
          borderRadius: '26px',
          border: '1px solid var(--border-soft)',
          padding: '16px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 48px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.08)'
        }}
        onClick={e => e.stopPropagation()} // Prevent click from closing modal
      >
        {/* Background Backdrop Glow on Outer Frame (Matching Recommendation Cards & HUD) */}
        {item.backdropUrl && (
          <div style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            pointerEvents: 'none',
            opacity: 0.2,
            backgroundImage: `url(${item.backdropUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'blur(20px) saturate(1.2)',
            transform: 'scale(1.15)',
            maskImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 32%, rgba(0, 0, 0, 0.6) 55%, rgba(0, 0, 0, 0.1) 78%, rgba(0, 0, 0, 0) 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 32%, rgba(0, 0, 0, 0.6) 55%, rgba(0, 0, 0, 0.1) 78%, rgba(0, 0, 0, 0) 100%)'
          }} />
        )}

        {/* Recessed Inner Screen Viewport */}
        <div className="modal-inner-screen">
          {/* Top Backdrop Image Viewport */}
          <div className="modal-backdrop-viewport">
            {item.backdropUrl ? (
              <img 
                src={item.backdropUrl} 
                alt={item.title} 
                className="modal-backdrop-img"
              />
            ) : (
              <div className="modal-backdrop-empty">
                NO BACKDROP AVAILABLE
              </div>
            )}
            
            {/* Layered Gradient & Progressive Frosted Blur Overlays */}
            <div className="modal-overlay-radial" />
            <div className="modal-overlay-frosted" />
            <div className="modal-overlay-darken" />
            <div className="modal-overlay-cavity" />
          </div>

          {/* Close Button */}
          <button
            onClick={handleClose}
            className="modal-close-btn"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>

          {/* Content Section / HUD Shelf */}
          <div className="modal-hud-content">
            <div className="modal-content-grid">
              
              {/* Main Info (Badges, Title, Why For You, Synopsis) */}
              <div className="modal-main-info">
                
                {/* Cohesive HUD Metadata Badges */}
                <div className="modal-badges-row">
                  <span className="tactile-chip modal-badge-chip">
                    {item.type === 'Show' ? <Tv size={12} style={{ color: 'var(--accent)' }} /> : <Film size={12} style={{ color: 'var(--accent)' }} />}
                    <span>{item.type}</span>
                  </span>
                  
                  <span className="tactile-recessed modal-badge-recessed modal-badge-genre">
                    {item.genre}
                  </span>

                  {item.rating !== undefined && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-rating">
                      <Star size={11} fill="currentColor" /> {item.rating}
                    </span>
                  )}

                  {item.year && (
                    <span className="tactile-recessed modal-badge-recessed modal-badge-year">
                      {item.year}
                    </span>
                  )}
                </div>
                
                {/* Title */}
                <h2 className="modal-title">
                  {item.title}
                </h2>

                {/* Synopsis */}
                <p className="modal-synopsis">
                  {item.synopsis}
                </p>
              </div>

              {/* CTA & Actions Column */}
              <div className="modal-cta-col">
                {/* AI Curation Match Card */}
                <div className="modal-why-box tactile-recessed">
                  <div className="modal-why-header">
                    <Sparkles size={11} />
                    <span>Why For You</span>
                  </div>
                  <p className="modal-why-text">
                    {item.whyForYou}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="modal-action-buttons">
                  <a
                    href={googleSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile-btn-google modal-action-btn"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.35 24 12 24z"/>
                      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                    </svg>
                    <span>Google</span>
                    <ExternalLink size={11} style={{ opacity: 0.55 }} />
                  </a>

                  {item.imdbUrl && (
                    <a
                      href={item.imdbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tactile-btn-imdb modal-action-btn"
                    >
                      <span>IMDb</span>
                      <ExternalLink size={11} style={{ opacity: 0.65 }} />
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
