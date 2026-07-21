'use client';

import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { DURATION, EASE_OUT, RISE, VIEWPORT, staggerDelay } from '@/lib/motion';

/**
 * The app's animated primitives (Spec 07 §2.7, Spec 08 §5a). Shared by the
 * landing page, login and the dashboard so every surface moves the same way.
 *
 * These are `'use client'` islands on purpose: the pages composing them stay
 * Server Components and pass already-translated strings down, so `next-intl`
 * never reaches the client bundle for the sake of a fade.
 *
 * **Reduced motion is handled in CSS, not with a JS branch.** `useReducedMotion`
 * resolves to `false` during SSR and to the real preference on the client, so
 * branching on it here would render two different trees and hand React a
 * hydration mismatch — for precisely the users who asked for less motion. Instead
 * every element below is tagged `data-motion`, and `globals.css` pins those to
 * their resting state under `prefers-reduced-motion: reduce`. Same markup on both
 * sides; the media query does the work, and it works before hydration.
 *
 * Only `transform` and `opacity` are animated, so the compositor owns every frame
 * (see `@/lib/motion`).
 */

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Position within a staggered group; drives the delay. */
  index?: number;
  /** `mount` for above-the-fold content, `scroll` for anything further down. */
  trigger?: 'mount' | 'scroll';
}

export function Reveal({ children, className, index = 0, trigger = 'scroll' }: RevealProps) {
  const transition = {
    duration: DURATION.enter,
    ease: EASE_OUT,
    delay: staggerDelay(index),
  };

  return (
    <motion.div
      data-motion="reveal"
      className={className}
      initial={{ opacity: 0, y: RISE }}
      {...(trigger === 'mount'
        ? { animate: { opacity: 1, y: 0 } }
        : { whileInView: { opacity: 1, y: 0 }, viewport: VIEWPORT })}
      transition={transition}
    >
      {children}
    </motion.div>
  );
}

/**
 * A card-sized surface that lifts under the pointer.
 *
 * Hover feedback is the one motion here that is not decoration: it tells the
 * visitor the tile is a surface rather than a picture. It is also why this
 * wrapper exists instead of a Tailwind `hover:` — the lift has to share the
 * page's easing and be dropped under reduced motion.
 */
export function LiftOnHover({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      data-motion="lift"
      className={cn('h-full', className)}
      whileHover={{ y: -2 }}
      transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}
