'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import { DURATION, EASE_OUT, staggerDelay } from '@/lib/motion';

/**
 * The animated half of the hero board mock (Spec 08 §5a).
 *
 * A pointer reaches in, picks a card up and drags it Saved → Applied, then drags
 * it back. This is the only looping animation on the site, and it is the product
 * demo: the whole pitch is "your applications move through a pipeline", so
 * showing that beats describing it. The cursor is what makes it read as a
 * *drag* rather than a card teleporting.
 *
 * Everything here is `aria-hidden` decoration. Under reduced motion the loop
 * never starts and the board renders in its resting state.
 *
 * Only `transform` and `opacity` are animated — including the card's journey,
 * which framer-motion performs as a FLIP transform rather than a re-layout — so
 * the compositor owns every frame and the sequence holds the display's refresh
 * rate. The lanes are a **fixed height** for the same reason: a lane that grows
 * and shrinks as the card leaves and arrives is both a layout animation and, as
 * the resizing panel showed, ugly.
 */

export interface MockCardData {
  id: string;
  title: string;
  company: string;
  score: number;
  tone: 'good' | 'caution' | 'risk';
  tags: string[];
}

export interface MockColumn {
  status: 'saved' | 'applied' | 'interviewing';
  /** Already translated — the server half owns the catalogs. */
  label: string;
  marker: string;
  cards: MockCardData[];
}

/**
 * One drag: which card to move. Every step advances the card **exactly one lane
 * to the right** — there is no direction, because a demo that can also drag
 * backwards is a demo that can drag a card out of the three visible lanes. The
 * script runs in order and loops; the server half owns it, next to the card data
 * it refers to.
 */
export interface DragStep {
  cardId: string;
}

/** The beats of a single drag, in ms from the moment it starts. */
const BEAT = {
  grab: 550,
  travel: 800,
  release: 1700,
  /** When the next drag begins. The gap before its `grab` is the reach-over. */
  next: 2300,
  /** After the last drag: how long the finished pipeline is held before it glides home. */
  restart: 1200,
  /** How long the glide home is given to finish before the next pass grabs a card. */
  settle: 1000,
} as const;

const TONE_CLASS: Record<MockCardData['tone'], string> = {
  good: 'bg-good-soft text-good',
  caution: 'bg-caution-soft text-caution',
  risk: 'bg-risk-soft text-risk',
};

/**
 * A pointer arrow, outlined in the surface colour so it reads on either theme.
 *
 * Two things make the sequence read as a hand rather than a slideshow:
 *
 * 1. It renders **inside the card it is dragging**, so the card's FLIP transform
 *    carries it along and the two can never drift apart or arrive at different
 *    times. Positioning it over the lane instead — the first attempt — left it
 *    visibly offset and made the card look self-propelled.
 * 2. It is **never unmounted**. Only one card renders it at a time, but the
 *    shared `layoutId` means moving it to the next card is a layout transition
 *    rather than a disappearance: the pointer glides from the card it just
 *    dropped to the one it is about to pick up. Fading it out between drags —
 *    the previous version — broke the illusion every 2.3 seconds.
 */
function Cursor({ grabbing }: { grabbing: boolean }) {
  return (
    <motion.div
      layoutId="mock-cursor"
      className="pointer-events-none absolute top-1/2 left-[42%] z-30"
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: grabbing ? 0.9 : 1 }}
      transition={{ duration: DURATION.feedback * 2, ease: EASE_OUT }}
    >
      <svg viewBox="0 0 24 24" className="size-5 drop-shadow-md" aria-hidden>
        <path
          d="M5 2.5 5 18.5 9.2 14.6 11.8 20.4 14.6 19.1 12 13.4 17.6 13.1Z"
          className="fill-foreground stroke-background"
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </svg>
      {/* The "click": a ring that snaps in the moment the card is picked up. */}
      <motion.span
        className="absolute -top-1.5 -left-1.5 size-8 rounded-full border-2 border-primary"
        initial={false}
        animate={{ opacity: grabbing ? 1 : 0, scale: grabbing ? 1 : 0.5 }}
        transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
      />
    </motion.div>
  );
}

function MockCard({ card, held }: { card: MockCardData; held: boolean }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-md border bg-card p-2',
        held ? 'shadow-lg' : 'shadow-sm',
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-xs font-medium">{card.title}</p>
        <p className="truncate text-[10px] text-muted-foreground">{card.company}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
            TONE_CLASS[card.tone],
          )}
        >
          <span className="size-1.5 rounded-full bg-current" />
          <span className="font-mono tabular-nums">{card.score}/100</span>
        </span>
        {card.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full border px-1.5 py-0.5 text-[10px] text-muted-foreground"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BoardMockAnimated({
  columns,
  script,
}: {
  columns: MockColumn[];
  script: DragStep[];
}) {
  const reduced = useReducedMotion();
  /** Lanes moved from home, per card id. Absent = still at home. */
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const [activeId, setActiveId] = useState<string | null>(script[0]?.cardId ?? null);
  const [grabbing, setGrabbing] = useState(false);
  // Every timer this component has outstanding. A ref, not a local, because the
  // chain reschedules itself: the previous implementation REASSIGNED a local
  // array on each step, so cleanup could only ever cancel the last four timers.
  // A re-run of the effect (StrictMode's double-invoke, or a new `script` array
  // identity from a parent re-render) therefore left the old chain running and
  // started a second one beside it. Both advanced the same offsets, the lane
  // index drifted past the last column, and the card rendered in no lane at all
  // — it vanished. Collecting every timer in one ref makes the cleanup total.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // The script is a prop array, so it gets a fresh identity on every parent
  // render. Depending on its identity would restart the loop for no reason;
  // depending on its *content* restarts it only when the demo actually changes.
  const scriptKey = script.map((step) => step.cardId).join('|');

  useEffect(() => {
    if (reduced || script.length === 0) return;

    const steps = script;
    const at = (ms: number, fn: () => void) => {
      timers.current.push(setTimeout(fn, ms));
    };

    // A self-scheduling chain rather than one interval: each drag has to finish
    // before the next begins, and the script loops as a whole.
    const runStep = (i: number) => {
      // Every timer from the previous step has already fired by now — this call
      // came from one of them — so dropping them keeps the list bounded to a
      // single step instead of growing for as long as the page stays open.
      timers.current = [];

      const { cardId } = steps[i];
      at(BEAT.grab, () => setGrabbing(true));
      at(BEAT.travel, () => setOffsets((o) => ({ ...o, [cardId]: (o[cardId] ?? 0) + 1 })));
      at(BEAT.release, () => setGrabbing(false));

      const last = i === steps.length - 1;
      if (!last) {
        at(BEAT.next, () => {
          // Hand the pointer to the next card *before* that drag's beats start;
          // the gap up to `grab` is what you see as the reach-over.
          setActiveId(steps[i + 1].cardId);
          runStep(i + 1);
        });
        return;
      }

      // End of the pass: hold the finished pipeline, then let every card glide
      // back to its starting lane.
      //
      // A remount (keying the cards by pass) was tried first and reset them
      // *instantly*, which read as the animation being cut off mid-loop. Clearing
      // the offsets against a stable `layoutId` instead lets framer FLIP them
      // home, so the loop closes as one continuous movement. It is not a third
      // drag: the pointer is not grabbing, and every card returns at once.
      at(BEAT.next + BEAT.restart, () => {
        setOffsets({});
        setActiveId(steps[0].cardId);
      });
      // Give the glide time to land, so the next pass does not grab a card that
      // is still travelling.
      at(BEAT.next + BEAT.restart + BEAT.settle, () => runStep(0));
    };

    runStep(0);
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
    // `script` is intentionally read through `scriptKey`; see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, scriptKey]);

  const lastLane = columns.length - 1;
  const placed = columns.flatMap((column, home) =>
    column.cards.map((card) => ({
      card,
      home,
      // Clamped to the visible lanes. The script cannot overshoot on its own, but
      // a card whose lane falls outside this range renders in NO column, and a
      // silently missing card is the worst failure this decoration can have.
      lane: Math.min(lastLane, Math.max(0, home + (offsets[card.id] ?? 0))),
    })),
  );

  // Arrivals append below the cards already in the lane, so a resident card never
  // shifts to make room — the shuffling is what made the panel look unsettled.
  const laneCards = (columnIndex: number): MockCardData[] =>
    [
      ...placed.filter((p) => p.home === columnIndex && p.lane === columnIndex),
      ...placed.filter((p) => p.home !== columnIndex && p.lane === columnIndex),
    ].map((p) => p.card);

  return (
    <div aria-hidden className="relative rounded-xl border bg-background p-3 shadow-lg select-none">
      <div className="flex gap-2">
        {columns.map((column, columnIndex) => (
          <motion.div
            key={column.status}
            data-motion="lane"
            className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: DURATION.enter,
              ease: EASE_OUT,
              delay: staggerDelay(columnIndex),
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b px-2 py-1.5">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium">
                <span className={cn('size-1.5 shrink-0 rounded-sm', column.marker)} />
                <span className="truncate">{column.label}</span>
              </span>
              <span className="shrink-0 rounded-md bg-secondary px-1.5 font-mono text-[10px] tabular-nums">
                {laneCards(columnIndex).length}
              </span>
            </div>
            {/* Fixed height, and tall enough for two cards plus the lift: the lane
                must not resize as the card leaves and arrives, and it must not
                clip the card it is holding. */}
            <div className="flex h-44 flex-col gap-1.5 p-1.5">
              {laneCards(columnIndex).map((card) => {
                const active = card.id === activeId;
                const held = grabbing && active;
                return (
                  <motion.div
                    // Stable across passes on purpose: the loop's reset is a FLIP
                    // back to the starting lane, which only works while framer
                    // sees the same element between renders.
                    key={card.id}
                    layout
                    layoutId={card.id}
                    className="relative"
                    animate={{
                      scale: held ? 1.04 : 1,
                      rotate: held ? -1.5 : 0,
                    }}
                    transition={{ duration: DURATION.demo, ease: EASE_OUT }}
                    style={{ zIndex: held ? 20 : 1 }}
                  >
                    <MockCard card={card} held={held} />
                    {active && <Cursor grabbing={grabbing} />}
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
