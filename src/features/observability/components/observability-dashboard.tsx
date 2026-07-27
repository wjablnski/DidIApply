import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ObservabilitySummary } from '@/features/observability/lib/summary';

/**
 * Operator observability dashboard (Spec 20 §6). Presentational only — the
 * windowing and grouping are in the tested pure `summary.ts`; this renders it.
 *
 * **Neutral in colour, deliberately.** Green/amber/red is ghost risk (Spec 07); a
 * failing board is an operational fact, not a ghost band, so a spike earns
 * emphasis through weight and size, never the semantic trio. Bars use the cobalt
 * accent; figures are mono numerals. Both themes come free from the tokens.
 */

const NUM = 'font-mono tabular-nums';

/** Humane label for a stored `code`; unknown codes fall back to the raw value. */
const CODE_LABELS: Record<string, string> = {
  invalid_request: 'Invalid request',
  unparseable_content: 'Unparseable content',
  internal_error: 'Internal error',
};

function codeLabel(code: string): string {
  return CODE_LABELS[code] ?? code;
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription className="uppercase tracking-wide text-xs">{label}</CardDescription>
        <CardTitle className={`text-3xl ${NUM}`}>{value.toLocaleString('en-US')}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export function ObservabilityDashboard({ summary }: { summary: ObservabilitySummary }) {
  const { windowDays, parseFailureTotal, failOpenTotal, byBoard, timeline } = summary;
  const maxBoard = Math.max(1, ...byBoard.map((b) => b.count));

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Parse failures"
          value={parseFailureTotal}
          hint={`Across the last ${windowDays} days. The adapter-broke early signal.`}
        />
        <Stat
          label="Boards affected"
          value={byBoard.length}
          hint="Distinct hosts with at least one failure."
        />
        <Stat
          label="Limiter fail-opens"
          value={failOpenTotal}
          hint="Rate-limit store was unreachable and the request was allowed through."
        />
      </section>

      {parseFailureTotal === 0 && failOpenTotal === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No failures recorded in the last {windowDays} days.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* 1. Which boards are failing, and how much — the spike jumps out at the top. */}
          <Card>
            <CardHeader>
              <CardTitle>Failures by board</CardTitle>
              <CardDescription>
                Host only — never a full URL. Highest first.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {byBoard.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No board-attributable failures — every failure came from an unparseable URL.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {byBoard.map((board) => (
                    <li key={board.host} className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium">{board.host}</span>
                        <span className={`text-sm ${NUM}`}>{board.count}</span>
                      </div>
                      <div
                        className="h-2 overflow-hidden rounded-sm bg-muted"
                        role="presentation"
                      >
                        <div
                          className="h-full rounded-sm bg-primary"
                          style={{ width: `${Math.max(4, (board.count / maxBoard) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* 2. The failure timeline — "it started on the 3rd" is one glance. */}
          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
              <CardDescription>Parse failures per day (UTC), by code.</CardDescription>
            </CardHeader>
            <CardContent>
              {timeline.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parse failures in the window.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {timeline.map((day) => (
                    <li key={day.day} className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className={`text-sm ${NUM} text-muted-foreground`}>{day.day}</span>
                        <span className={`text-sm ${NUM}`}>{day.total}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {day.byCode.map((entry) => (
                          <span
                            key={entry.code}
                            className="inline-flex items-center gap-1 rounded-sm bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground"
                          >
                            {codeLabel(entry.code)}
                            <span className={NUM}>{entry.count}</span>
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
