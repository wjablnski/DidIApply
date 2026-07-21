-- 0004: durable rate limiting (Spec 09).
--
-- A fixed-window counter shared by every serverless instance. The table is
-- RLS-locked with NO policies, so neither `anon` nor `authenticated` can touch it
-- directly; the only door is the `security definer` function below, which does the
-- read-modify-write in a single statement (concurrent requests cannot interleave).

create table if not exists public.rate_limit_hits (
  bucket       text        not null,
  subject      text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (bucket, subject, window_start)
);

comment on table public.rate_limit_hits is
  'Fixed-window rate-limit counters (Spec 09). Written only by public.rate_limit_hit().';
comment on column public.rate_limit_hits.subject is
  'Namespaced caller id: ip:<addr> | user:<uuid> | email:<sha256>. Emails are never stored in plaintext.';

-- Sweeping finished windows is a range scan on the leading key otherwise.
create index if not exists rate_limit_hits_window_start_idx
  on public.rate_limit_hits (window_start);

alter table public.rate_limit_hits enable row level security;
-- Intentionally no policies: RLS with none denies all direct access.

create or replace function public.rate_limit_hit(
  p_bucket         text,
  p_subject        text,
  p_limit          integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, retry_after integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now          timestamptz := now();
  v_window_start timestamptz;
  v_hits         integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'rate_limit_hit: p_limit and p_window_seconds must be >= 1';
  end if;

  -- Floor `now` to the window size so every instance agrees on the current window
  -- without coordinating.
  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into public.rate_limit_hits (bucket, subject, window_start, hits)
  values (p_bucket, p_subject, v_window_start, 1)
  on conflict (bucket, subject, window_start)
    do update set hits = public.rate_limit_hits.hits + 1
  returning public.rate_limit_hits.hits into v_hits;

  -- Opportunistic sweep (~1% of calls) keeps the table bounded without a cron job.
  if random() < 0.01 then
    delete from public.rate_limit_hits
    where window_start < v_now - interval '1 day';
  end if;

  allowed   := v_hits <= p_limit;
  remaining := greatest(p_limit - v_hits, 0);
  retry_after := case
    when v_hits <= p_limit then 0
    -- Whole seconds until this window closes; never 0, or a client retries instantly.
    else greatest(ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds)) - v_now))::integer, 1)
  end;

  return next;
end;
$$;

comment on function public.rate_limit_hit(text, text, integer, integer) is
  'Atomically counts one hit in the current fixed window and reports whether it is allowed (Spec 09 §3.2).';

-- The RPC is the only sanctioned access path, so both roles may call it.
grant execute on function public.rate_limit_hit(text, text, integer, integer) to anon, authenticated;
