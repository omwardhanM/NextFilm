import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

const PROMPT_PHRASES = [
  'cinematic taste',
  'watch history',
  'current mood',
  'favorite movies',
  'comfort shows',
  'late-night craving',
  'guilty pleasures',
];

interface HeroTypewriterProps {
  shouldStop: boolean;
}

export const HeroTypewriter: React.FC<HeroTypewriterProps> = React.memo(
  ({ shouldStop }) => {
    const reducedMotion = usePrefersReducedMotion();
    const [text, setText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [wordIndex, setWordIndex] = useState(0);

    const typingSpeed = 60;
    const deletingSpeed = 30;
    const pauseTime = 5500;
    const isFinished =
      reducedMotion || (shouldStop && text === PROMPT_PHRASES[0] && !isDeleting);

    useEffect(() => {
      if (reducedMotion) return;
      if (shouldStop && wordIndex === 0 && text === PROMPT_PHRASES[0] && !isDeleting) {
        return;
      }

      const targetWordIndex = shouldStop ? 0 : wordIndex % PROMPT_PHRASES.length;
      const currentWord = PROMPT_PHRASES[targetWordIndex];

      let delay = isDeleting ? deletingSpeed : typingSpeed;
      if (!isDeleting && text === currentWord) {
        if (shouldStop && targetWordIndex === 0) return;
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
        } else if (text === '') {
          setIsDeleting(false);
          setWordIndex(shouldStop ? 0 : (prev) => (prev + 1) % PROMPT_PHRASES.length);
        } else {
          setText(currentWord.slice(0, text.length - 1));
        }
      }, delay);

      return () => clearTimeout(timer);
    }, [text, isDeleting, wordIndex, shouldStop, reducedMotion]);

    const displayText = reducedMotion ? PROMPT_PHRASES[0] : text;

    return (
      <span className="hero-animated-slot">
        {displayText}
        <span className={`typewriter-cursor ${isFinished ? 'finished' : ''}`}>|</span>
      </span>
    );
  }
);
