'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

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
 * One drag: which card, and how many lanes to the right (negative = back).
 * The script runs in order and loops; the server half owns it, next to the
 * card data it refers to.
 */
export interface DragStep {
  cardId: string;
  direction: 1 | -1;
}

/** The beats of a single drag, in ms from the moment it starts. */
const BEAT = {
  cursorIn: 150,
  grab: 650,
  travel: 900,
  release: 1800,
  cursorOut: 2300,
  /** When the next drag in the script begins. */
  next: 2900,
} as const;

const TONE_CLASS: Record<MockCardData['tone'], string> = {
  good: 'bg-good-soft text-good',
  caution: 'bg-caution-soft text-caution',
  risk: 'bg-risk-soft text-risk',
};

/**
 * A pointer arrow, outlined in the surface colour so it reads on either theme.
 *
 * It renders **inside the card it is dragging**, which is the whole trick: the
 * card's FLIP transform carries the cursor with it, so the two can never drift
 * apart or arrive at different times. Positioning it over the lane instead — the
 * first attempt — left it offset from the card and made the card look
 * self-propelled rather than dragged.
 */
function Cursor({ shown, grabbing }: { shown: boolean; grabbing: boolean }) {
  return (
    <motion.div
      className="pointer-events-none absolute top-1/2 left-[42%] z-30"
      initial={false}
      animate={{
        opacity: shown ? 1 : 0,
        // Reaches in from below-right, then presses down onto the card.
        x: shown ? 0 : 14,
        y: shown ? 0 : 14,
        scale: grabbing ? 0.9 : 1,
      }}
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
  const [activeId, setActiveId] = useState<string | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const [cursorShown, setCursorShown] = useState(false);

  useEffect(() => {
    if (reduced || script.length === 0) return;

    // A self-scheduling chain rather than one interval: each drag has to finish
    // before the next begins, and the script loops as a whole.
    let timers: ReturnType<typeof setTimeout>[] = [];
    const runStep = (i: number) => {
      const { cardId, direction } = script[i];
      timers = [
        setTimeout(() => {
          setActiveId(cardId);
          setCursorShown(true);
        }, BEAT.cursorIn),
        setTimeout(() => setGrabbing(true), BEAT.grab),
        setTimeout(
          () =>
            setOffsets((o) => ({
              ...o,
              [cardId]: (o[cardId] ?? 0) + direction,
            })),
          BEAT.travel,
        ),
        setTimeout(() => setGrabbing(false), BEAT.release),
        setTimeout(() => setCursorShown(false), BEAT.cursorOut),
        setTimeout(() => runStep((i + 1) % script.length), BEAT.next),
      ];
    };

    runStep(0);
    return () => timers.forEach(clearTimeout);
  }, [reduced, script]);

  const placed = columns.flatMap((column, home) =>
    column.cards.map((card) => ({
      card,
      home,
      lane: home + (offsets[card.id] ?? 0),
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
                    {active && <Cursor shown={cursorShown} grabbing={grabbing} />}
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
