'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { PartyPopperIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { DURATION, EASE_OUT, burstPieces } from '@/lib/motion';

/**
 * The one moment in this product worth celebrating: a job reaching **Offer**.
 *
 * Everything else on the board is admin — a card moves, a toast confirms it. An
 * offer is the outcome the whole pipeline exists for, so it gets the only
 * celebratory animation in the app. Overusing this would spend its meaning; it
 * fires on arrival at Offer and nowhere else (`isOfferWin`).
 *
 * Unlike the shared primitives in `components/shared/motion.tsx`, this branches
 * on `useReducedMotion()` directly and that is safe: the component only ever
 * mounts on the client in response to a drag, so there is no server render to
 * disagree with. With reduced motion the banner appears and holds still — no
 * burst, no scale — which is the point rather than a degradation.
 */

const BURST_COUNT = 14;
const HOLD_MS = 2600;

/** Pipeline + chart hues. The ghost trio is off-limits — it means risk (Spec 07). */
const CONFETTI = [
  'bg-pipeline-offer',
  'bg-pipeline-interviewing',
  'bg-primary',
  'bg-chart-5',
  'bg-chart-2',
];

export function OfferCelebration({ trigger }: { trigger: number }) {
  const t = useTranslations('board.offerWin');
  const reduced = useReducedMotion();
  // Visibility is *derived* — which celebration has been dismissed, rather than a
  // `shown` flag. Setting `shown` in the effect body would be a cascading render
  // (and the linter says so); this way the banner is visible the moment `trigger`
  // increments, and the timeout only records the dismissal.
  const [dismissed, setDismissed] = useState(0);
  const shown = trigger > 0 && dismissed !== trigger;

  useEffect(() => {
    if (trigger === 0) return;
    const id = setTimeout(() => setDismissed(trigger), HOLD_MS);
    return () => clearTimeout(id);
  }, [trigger]);

  // Seeded by the celebration index, so two offers in a row burst differently
  // while the layout stays pure — `Math.random()` in render is not.
  const burst = useMemo(() => burstPieces(BURST_COUNT, trigger), [trigger]);

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          // Non-interactive and self-dismissing, so it never traps focus or
          // blocks the board underneath.
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
        >
          <div className="relative">
            {!reduced &&
              burst.map((piece, i) => (
                <motion.span
                  key={i}
                  aria-hidden
                  className={`absolute top-1/2 left-1/2 size-2 rounded-xs ${CONFETTI[i % CONFETTI.length]}`}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                  animate={{
                    x: piece.x,
                    y: piece.y,
                    scale: 1,
                    rotate: piece.rotate,
                    opacity: 0,
                  }}
                  transition={{ duration: 1.1, ease: EASE_OUT }}
                />
              ))}

            <motion.div
              // `aria-live` rather than a role: the news should reach a screen
              // reader without stealing focus from the board.
              role="status"
              aria-live="polite"
              className="flex items-center gap-3 rounded-xl border bg-card px-5 py-4 shadow-lg"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 8 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
              transition={{ duration: DURATION.enter, ease: EASE_OUT }}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-pipeline-offer/15 text-pipeline-offer">
                <PartyPopperIcon aria-hidden className="size-5" />
              </span>
              <div>
                <p className="font-semibold">{t('title')}</p>
                <p className="text-sm text-muted-foreground">{t('body')}</p>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
