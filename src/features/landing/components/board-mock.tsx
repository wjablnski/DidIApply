import { getTranslations } from 'next-intl/server';

import { cn } from '@/lib/utils';

/**
 * Decorative mini pipeline board for the landing hero (Spec 08 §3). Pure
 * illustration — `aria-hidden`, no interactivity, real design-system tokens so
 * it always matches the actual product (pipeline hues, ghost trio, mono score).
 */

function MockCard({
  title,
  company,
  score,
  tone,
  label,
}: {
  title: string;
  company: string;
  score: number;
  tone: 'good' | 'risk';
  label: string;
}) {
  return (
    <div className="rounded-md border bg-card p-2 shadow-sm">
      <p className="truncate text-xs font-medium">{title}</p>
      <p className="truncate text-[10px] text-muted-foreground">{company}</p>
      <span
        className={cn(
          'mt-1.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
          tone === 'good' ? 'bg-good-soft text-good' : 'bg-risk-soft text-risk',
        )}
      >
        <span className="size-1.5 rounded-full bg-current" />
        <span className="font-mono tabular-nums">{score}</span>
        <span className="sr-only">{label}</span>
      </span>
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
        { title: t('mockJobTitle'), company: t('mockJobCompany'), score: 12, tone: 'good' as const },
        { title: 'Data Engineer', company: 'Nordic Cloud', score: 74, tone: 'risk' as const },
      ],
    },
    {
      status: 'applied' as const,
      marker: 'bg-pipeline-applied',
      cards: [{ title: 'QA Specialist', company: 'Softhouse', score: 21, tone: 'good' as const }],
    },
    {
      status: 'interviewing' as const,
      marker: 'bg-pipeline-interviewing',
      cards: [{ title: 'UX Designer', company: 'Brightlane', score: 9, tone: 'good' as const }],
    },
  ];

  return (
    <div
      aria-hidden
      className="rounded-lg border bg-background p-3 shadow-lg select-none"
    >
      <div className="grid grid-cols-3 gap-2">
        {columns.map((column) => (
          <div key={column.status} className="rounded-md border bg-muted/40 p-1.5">
            <p className="flex items-center gap-1.5 px-1 pb-1.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
              <span className={cn('size-1.5 rounded-sm', column.marker)} />
              {tStatus(column.status)}
            </p>
            <div className="flex flex-col gap-1.5">
              {column.cards.map((card) => (
                <MockCard key={card.title} {...card} label={t('mockGhostLabel')} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
