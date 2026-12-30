import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useInView, useReducedMotion } from 'framer-motion';

/* Movement for the public pages. Things move into place but never fade in: if
   an animation stalls or is scrolled past, every word can still be read. */

export const EASE = [0.22, 1, 0.36, 1] as const;

const FROM = {
  up: { y: 40 },
  left: { x: -28, y: 14 },
  right: { x: 28, y: 14 },
  scale: { scale: 0.93, y: 30 },
} as const;

/** Moves its content into place the first time it is seen. */
export const Reveal: React.FC<{
  children: React.ReactNode;
  from?: keyof typeof FROM;
  delay?: number;
  className?: string;
  id?: string;
}> = ({ children, from = 'up', delay = 0, className, id }) => (
  <motion.div
    id={id}
    className={className}
    initial={FROM[from]}
    whileInView={{ x: 0, y: 0, scale: 1 }}
    viewport={{ once: true, margin: '0px 0px -40px' }}
    transition={{ duration: 0.75, delay, ease: EASE }}
  >
    {children}
  </motion.div>
);

/** Counts up to a number when it comes into view. */
export const CountUp: React.FC<{ to: number; seconds?: number }> = ({ to, seconds = 1.3 }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true });
  const still = useReducedMotion();
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (!seen || still) return;
    const run = animate(0, to, { duration: seconds, ease: 'easeOut', onUpdate: (v) => setValue(Math.round(v)) });
    return () => { run.stop(); setValue(to); };
  }, [seen, still, to, seconds]);
  return <span ref={ref} className="lp-count">{value}</span>;
};

/** One word after another in the same place. Screen readers hear the whole list once. */
export const Rotating: React.FC<{ words: string[]; every?: number }> = ({ words, every = 2200 }) => {
  const [at, setAt] = useState(0);
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const timer = window.setInterval(() => setAt((n) => (n + 1) % words.length), every);
    return () => window.clearInterval(timer);
  }, [still, words.length, every]);
  return (
    <>
      <span className="lp-sr">{words.join(', ')}</span>
      <span className="lp-rotating" aria-hidden>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={words[at]} initial={{ y: '0.9em', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-0.9em', opacity: 0 }} transition={{ duration: 0.28, ease: EASE }}>
            {words[at]}
          </motion.span>
        </AnimatePresence>
      </span>
    </>
  );
};

/** Steps through 0..count-1 while on screen, then stays on the last one. */
export const useSteps = (count: number, every: number, start = 500) => {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.3 });
  const still = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (still) { setStep(count - 1); return; }
    const timers = Array.from({ length: count - 1 }, (_, i) => window.setTimeout(() => setStep(i + 1), start + every * i));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [seen, still, count, every, start]);
  return { ref, step, setStep };
};
