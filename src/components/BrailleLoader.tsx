import React, { useState, useEffect } from 'react';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

const BRAILLE_FRAMES = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'];

export const BrailleLoader: React.FC = () => {
  const reducedMotion = usePrefersReducedMotion();
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = setInterval(() => {
      setFrame((prev) => (prev + 1) % BRAILLE_FRAMES.length);
    }, 85);

    return () => clearInterval(timer);
  }, [reducedMotion]);

  // A 3x3 matrix with circular frame offsets to create a cohesive swirling effect
  const grid = [
    [0, 1, 2],
    [7, 0, 3],
    [6, 5, 4],
  ];

  return (
    <div
      aria-hidden="true"
      style={{
        display: 'inline-grid',
        gridTemplateColumns: 'repeat(3, 10px)',
        gridTemplateRows: 'repeat(3, 10px)',
        gap: '2px',
        fontFamily: 'var(--font-mono)',
        color: 'var(--accent)',
        fontWeight: 800,
        fontSize: '10px',
        lineHeight: 1,
        textShadow: '0 0 8px rgba(235, 94, 40, 0.6), 0 0 16px rgba(235, 94, 40, 0.4)',
      }}
    >
      {grid.map((row, rowIndex) =>
        row.map((offset, colIndex) => (
          <span
            key={`${rowIndex}-${colIndex}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '10px',
              height: '10px',
            }}
          >
            {BRAILLE_FRAMES[(frame + offset) % BRAILLE_FRAMES.length]}
          </span>
        ))
      )}
    </div>
  );
};

export const SimpleBrailleLoader: React.FC<{ size?: number }> = ({ size = 16 }) => {
  const reducedMotion = usePrefersReducedMotion();
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = setInterval(() => {
      setFrame((prev) => (prev + 1) % BRAILLE_FRAMES.length);
    }, 85);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  return (
    <span
      aria-hidden="true"
      style={{
        fontFamily: 'var(--font-mono)',
        fontWeight: 800,
        fontSize: `${size}px`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: `${size}px`,
        height: `${size}px`,
      }}
    >
      {BRAILLE_FRAMES[frame]}
    </span>
  );
};
