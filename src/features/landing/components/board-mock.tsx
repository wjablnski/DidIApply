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
   * The demo: one card is dragged Saved → Applied, then the one already in
   * Applied is dragged on to Interviewing. That forward pipeline is the whole
   * pitch, and two drags is enough to say it — the loop then resets to this
   * starting state rather than dragging everything back.
   *
   * **Forward only, and never past the last lane.** The previous script dragged
   * both cards back again, which doubled the loop's length for no extra meaning
   * and gave the offsets somewhere to drift to when the timer chain leaked (see
   * `board-mock-animated.tsx`) — cards ended up in lanes that do not exist and
   * disappeared from the hero entirely.
   */
  const script: DragStep[] = [{ cardId: 'travelling' }, { cardId: 'qa' }];

  return <BoardMockAnimated columns={columns} script={script} />;
}
