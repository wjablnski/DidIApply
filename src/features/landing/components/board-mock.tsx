import { getTranslations } from 'next-intl/server';

import { BoardMockAnimated, type DragStep, type MockColumn } from './board-mock-animated';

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
 *
 * This half stays a Server Component: it resolves the catalogs and hands plain
 * strings to the client half, so `next-intl` never ships to the browser for the
 * sake of an animation (Spec 08 §5a constraint 3).
 */
export async function BoardMock() {
  const t = await getTranslations('landing.hero');
  const tStatus = await getTranslations('board.status');
  // The fact tags use the same vocabulary as the real board, so they come from
  // the shared catalogs — hardcoding them left "Hybryda"/"Zdalna" in the English
  // build and froze them when the locale changed.
  const tSeniority = await getTranslations('job.seniority');
  const tWorkMode = await getTranslations('job.workMode');

  const columns: MockColumn[] = [
    {
      status: 'saved',
      label: tStatus('saved'),
      marker: 'bg-pipeline-saved',
      cards: [
        {
          id: 'hero',
          title: t('mockJobTitle'),
          company: t('mockJobCompany'),
          score: 12,
          tone: 'good',
          tags: [tSeniority('senior')],
        },
        {
          id: 'travelling',
          title: 'Data Engineer',
          company: 'Nordic Cloud',
          score: 74,
          tone: 'risk',
          tags: [tSeniority('mid')],
        },
      ],
    },
    {
      status: 'applied',
      label: tStatus('applied'),
      marker: 'bg-pipeline-applied',
      cards: [
        {
          id: 'qa',
          title: 'QA Specialist',
          company: 'Softhouse',
          score: 41,
          tone: 'caution',
          tags: [tWorkMode('hybrid')],
        },
      ],
    },
    {
      status: 'interviewing',
      label: tStatus('interviewing'),
      marker: 'bg-pipeline-interviewing',
      cards: [
        {
          id: 'ux',
          title: 'UX Designer',
          company: 'Brightlane',
          score: 9,
          tone: 'good',
          tags: [tWorkMode('remote')],
        },
      ],
    },
  ];

  /**
   * The demo, in order: a card is dragged Saved → Applied, then the one already
   * in Applied is dragged on to Interviewing — that is the pipeline the whole
   * pitch is about. Both are then dragged back, in reverse, so the loop returns
   * to its starting state without anything snapping.
   */
  const script: DragStep[] = [
    { cardId: 'travelling', direction: 1 },
    { cardId: 'qa', direction: 1 },
    { cardId: 'qa', direction: -1 },
    { cardId: 'travelling', direction: -1 },
  ];

  return <BoardMockAnimated columns={columns} script={script} />;
}
