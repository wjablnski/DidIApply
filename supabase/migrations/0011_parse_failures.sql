-- 0011: observability — parse failures + fail-open events (Spec 20).
-- RLS-locked with NO policies (like rate_limit_hits): neither anon nor
-- authenticated can read or write it. The only writer is the security-definer
-- RPC below; the only reader is the service-role client behind the operator gate.

create table if not exists public.parse_failures (
  id            uuid        primary key default gen_random_uuid(),
  at            timestamptz not null default now(),
  code          text        not null,
  board_host    text,          -- host only, never a full URL (Spec 20 §2)
  extractor     text,          -- extraction path, or the limiter policy for a fail-open row
  completeness  real,          -- CHECK 0..1
  ext_version   text,          -- Spec 21 ingress field; null = build too old to send it
  constraint parse_failures_completeness_range
    check (completeness is null or (completeness >= 0 and completeness <= 1))
);

comment on table public.parse_failures is
  'Observability diagnostics (Spec 20): parse-failure exits + limiter fail-open events. No content, no full URL, no user_id. Written only by public.record_parse_failure().';

create index if not exists parse_failures_at_idx        on public.parse_failures (at desc);
create index if not exists parse_failures_board_at_idx  on public.parse_failures (board_host, at desc);

alter table public.parse_failures enable row level security;
-- Intentionally no policies: RLS with none denies all direct access.

create or replace function public.record_parse_failure(
  p_code         text,
  p_board_host   text default null,
  p_extractor    text default null,
  p_completeness real default null,
  p_ext_version  text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.parse_failures (code, board_host, extractor, completeness, ext_version)
  values (p_code, p_board_host, p_extractor, p_completeness, p_ext_version);

  -- Opportunistic retention sweep (~1% of calls), same idiom as rate_limit_hit:
  -- 90 days is plenty to spot a board redesign; older rows answer nothing.
  if random() < 0.01 then
    delete from public.parse_failures where at < now() - interval '90 days';
  end if;
end;
$$;

comment on function public.record_parse_failure(text, text, text, real, text) is
  'Best-effort observability writer (Spec 20 §3). Granted to anon+authenticated because a parse failure can happen before auth; the table stays unreadable regardless.';

-- Granted to both roles because the ingress may fail BEFORE auth.getUser() (an
-- invalid_request on a malformed body arrives unauthenticated), and a failure
-- that happens pre-auth is exactly one worth recording. The grant is on the
-- writer, not the table — the table stays unreadable.
grant execute on function public.record_parse_failure(text, text, text, real, text)
  to anon, authenticated;
