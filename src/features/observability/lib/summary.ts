/**
 * Aggregate raw `parse_failures` rows into the three views the operator
 * dashboard exists for (Spec 20 §6). Pure and `now`-injected, so the windowing
 * and the grouping are unit-tested; the service-role query that produces the rows
 * is glue.
 *
 *   1. Which boards are failing, and how much  → `byBoard` (the adapter-broke alarm)
 *   2. The failure timeline                     → `timeline` (per day, per code)
 *   3. Platform health                          → `failOpenTotal` (the fail-open count)
 */

/** The fail-open marker; a row with this code is a limiter event, not a parse failure. */
export const FAIL_OPEN_CODE = 'rate_limit_store_unavailable';

/** One raw diagnostics row as read from `parse_failures`. */
export interface ParseFailureRow {
  at: string;
  code: string;
  board_host: string | null;
  extractor: string | null;
  completeness: number | null;
  ext_version: string | null;
}

export interface BoardFailureCount {
  host: string;
  count: number;
}

export interface DayBucket {
  /** `YYYY-MM-DD` in UTC. */
  day: string;
  total: number;
  byCode: { code: string; count: number }[];
}

export interface ObservabilitySummary {
  windowDays: number;
  /** Parse-failure rows in the window (excludes fail-open events). */
  parseFailureTotal: number;
  /** Fail-open (limiter store unavailable) events in the window. */
  failOpenTotal: number;
  /** Failure count per board, descending — the spike jumps out at the top. */
  byBoard: BoardFailureCount[];
  /** Distinct parse-failure codes present, sorted — the timeline legend. */
  codes: string[];
  /** One bucket per day that has any parse failure, ascending by day. */
  timeline: DayBucket[];
}

/** UTC `YYYY-MM-DD` for a timestamp; the axis "did it start breaking" is read on. */
function utcDay(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

function sortedCount(counts: Map<string, number>): { key: string; count: number }[] {
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    // Highest first; ties broken alphabetically so the order is deterministic.
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * Summarise the failure stream over the last `windowDays` (default 30). Rows
 * outside the window are dropped here as well as in the query, so the function is
 * correct on an unfiltered input too.
 */
export function summarizeFailures(
  rows: readonly ParseFailureRow[],
  { now, windowDays = 30 }: { now: Date; windowDays?: number },
): ObservabilitySummary {
  const cutoff = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const inWindow = rows.filter((row) => {
    const t = new Date(row.at).getTime();
    return Number.isFinite(t) && t >= cutoff && t <= now.getTime();
  });

  const parseFailures = inWindow.filter((row) => row.code !== FAIL_OPEN_CODE);
  const failOpenTotal = inWindow.length - parseFailures.length;

  const boardCounts = new Map<string, number>();
  const codeSet = new Set<string>();
  // day -> (code -> count)
  const dayCounts = new Map<string, Map<string, number>>();

  for (const row of parseFailures) {
    if (row.board_host) {
      boardCounts.set(row.board_host, (boardCounts.get(row.board_host) ?? 0) + 1);
    }
    codeSet.add(row.code);

    const day = utcDay(row.at);
    const perCode = dayCounts.get(day) ?? new Map<string, number>();
    perCode.set(row.code, (perCode.get(row.code) ?? 0) + 1);
    dayCounts.set(day, perCode);
  }

  const byBoard: BoardFailureCount[] = sortedCount(boardCounts).map(({ key, count }) => ({
    host: key,
    count,
  }));

  const timeline: DayBucket[] = [...dayCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, perCode]) => {
      const byCode = sortedCount(perCode).map(({ key, count }) => ({ code: key, count }));
      const total = byCode.reduce((sum, entry) => sum + entry.count, 0);
      return { day, total, byCode };
    });

  return {
    windowDays,
    parseFailureTotal: parseFailures.length,
    failOpenTotal,
    byBoard,
    codes: [...codeSet].sort(),
    timeline,
  };
}
