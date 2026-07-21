import { getTranslations } from 'next-intl/server';

import { cn } from '@/lib/utils';

/**
 * Decorative mini pipeline board for the landing hero (Spec 08 §3). Pure
 * illustration — `aria-hidden`, no interactivity.
 *
 * It deliberately mirrors the **real** board's anatomy (Spec 04 §3): bordered
 * `bg-muted/40` lanes on a single row, a header with a pipeline-hue marker and a
 * mono count badge, and cards carrying an `N/100` ghost score in the semantic
 * trio plus the extracted employment facts. A hero that promises a different
 * product than the one behind the login is worse than no hero, so this uses the
 * same tokens and the same shared `board.status.*` catalog the dashboard does.
 */

function MockCard({
  title,
  company,
  score,
  tone,
  tags,
}: {
  title: string;
  company: string;
  score: number;
  tone: 'good' | 'caution' | 'risk';
  tags: string[];
}) {
  const scoreTone =
    tone === 'good'
      ? 'bg-good-soft text-good'
      : tone === 'caution'
        ? 'bg-caution-soft text-caution'
        : 'bg-risk-soft text-risk';

  return (
    <div className="flex flex-col gap-1.5 rounded-md border bg-card p-2 shadow-sm">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium">{title}</p>
        <p className="truncate text-[10px] text-muted-foreground">{company}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
            scoreTone,
          )}
        >
          <span className="size-1.5 rounded-full bg-current" />
          <span className="font-mono tabular-nums">{score}/100</span>
        </span>
        {tags.map((tag) => (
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

export async function BoardMock() {
  const t = await getTranslations('landing.hero');
  const tStatus = await getTranslations('board.status');

  const columns = [
    {
      status: 'saved' as const,
      marker: 'bg-pipeline-saved',
      cards: [
        {
          title: t('mockJobTitle'),
          company: t('mockJobCompany'),
          score: 12,
          tone: 'good' as const,
          tags: ['Senior', 'B2B'],
        },
        {
          title: 'Data Engineer',
          company: 'Nordic Cloud',
          score: 74,
          tone: 'risk' as const,
          tags: ['Mid'],
        },
      ],
    },
    {
      status: 'applied' as const,
      marker: 'bg-pipeline-applied',
      cards: [
        {
          title: 'QA Specialist',
          company: 'Softhouse',
          score: 41,
          tone: 'caution' as const,
          tags: ['Hybryda'],
        },
      ],
    },
    {
      status: 'interviewing' as const,
      marker: 'bg-pipeline-interviewing',
      cards: [
        {
          title: 'UX Designer',
          company: 'Brightlane',
          score: 9,
          tone: 'good' as const,
          tags: ['Zdalna'],
        },
      ],
    },
  ];

  return (
    <div aria-hidden className="rounded-xl border bg-background p-3 shadow-lg select-none">
      <div className="flex gap-2">
        {columns.map((column) => (
          <div
            key={column.status}
            className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
          >
            <div className="flex items-center justify-between gap-2 border-b px-2 py-1.5">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium">
                <span className={cn('size-1.5 shrink-0 rounded-sm', column.marker)} />
                <span className="truncate">{tStatus(column.status)}</span>
              </span>
              <span className="shrink-0 rounded-md bg-secondary px-1.5 font-mono text-[10px] tabular-nums">
                {column.cards.length}
              </span>
            </div>
            <div className="flex min-h-32 flex-col gap-1.5 p-1.5">
              {column.cards.map((card) => (
                <MockCard key={card.title} {...card} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
