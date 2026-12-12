import { useEffect, useState } from 'react';
import { IntlProvider, useTranslations } from 'use-intl';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { GhostBand } from '@/types/job';
import type { ParseJobRequest } from '@/types/parse-job';
import { resolveApiBase } from '../shared/api-base';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/settings';
import { sendMessage } from '../shared/messaging';
import type { QueueState } from '../shared/messages';
import { queueReason } from '../shared/queue-copy';
import { EXTENSION_VERSION } from '../shared/version';

const CATALOGS = { pl, en } as const;
type Locale = keyof typeof CATALOGS;
const LOCALE_KEY = 'didiapply.locale';
const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE as string | undefined);

/** Semantic ghost-risk pill colours (Spec 07). */
const GHOST_PILL: Record<GhostBand, string> = {
  clear: 'bg-good-soft text-good',
  caution: 'bg-caution-soft text-caution',
  high_risk: 'bg-risk-soft text-risk',
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Popup root: resolves the shared locale (chrome.storage.sync, English default) then renders. */
export function App() {
  const [locale, setLocale] = useState<Locale>('en');

  useEffect(() => {
    void chrome.storage.sync.get(LOCALE_KEY).then((result) => {
      const stored = result[LOCALE_KEY];
      if (stored === 'en' || stored === 'pl') setLocale(stored);
    });
  }, []);

  function changeLocale(next: Locale) {
    setLocale(next);
    void chrome.storage.sync.set({ [LOCALE_KEY]: next });
  }

  return (
    <IntlProvider locale={locale} messages={CATALOGS[locale]}>
      <Popup locale={locale} onLocaleChange={changeLocale} />
    </IntlProvider>
  );
}

interface Preview {
  title: string;
  company: string;
  host: string;
  score: number;
  band: GhostBand;
}
type ScanState = 'idle' | 'loading' | 'none' | 'ready';

function Popup({ locale, onLocaleChange }: { locale: Locale; onLocaleChange: (next: Locale) => void }) {
  const t = useTranslations('popup');
  const tLocale = useTranslations('common.locale');
  const tBand = useTranslations('job.ghostBand');
  const [auth, setAuth] = useState<{ signedIn: boolean; email?: string } | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [capture, setCapture] = useState<ParseJobRequest | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [scan, setScan] = useState<ScanState>('idle');
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    void sendMessage({ type: 'GET_AUTH_STATE' }).then((reply) => {
      if (reply.type === 'AUTH_STATE') setAuth(reply.payload);
    });
    void sendMessage({ type: 'GET_SETTINGS' }).then((reply) => {
      if (reply.type === 'SETTINGS_CHANGED') setSettings(reply.payload);
    });
    void sendMessage({ type: 'GET_QUEUE_STATE' }).then((reply) => {
      if (reply.type === 'QUEUE_STATE') setQueue(reply.payload);
    });
  }, []);

  async function onRetryQueue() {
    setRetrying(true);
    try {
      const reply = await sendMessage({ type: 'DRAIN_QUEUE_NOW' });
      if (reply.type === 'QUEUE_STATE') setQueue(reply.payload);
    } finally {
      setRetrying(false);
    }
  }

  // Preview the active tab's posting + ghost risk once we know the user is signed in.
  useEffect(() => {
    if (!auth?.signedIn) return;
    let cancelled = false;
    void (async () => {
      setScan('loading');
      const captured = await sendMessage({ type: 'CAPTURE_ACTIVE_PAGE' });
      if (cancelled) return;
      if (captured.type !== 'PAGE_CAPTURED') {
        setScan('none');
        return;
      }
      setCapture(captured.payload);
      const parsed = await sendMessage({ type: 'PARSE_JOB', payload: captured.payload });
      if (cancelled) return;
      if (parsed.type !== 'PARSE_RESULT') {
        setScan('none');
        return;
      }
      setPreview({
        title: parsed.payload.job.title,
        company: parsed.payload.job.company,
        host: hostOf(captured.payload.sourceUrl),
        score: parsed.payload.ghost.score,
        band: parsed.payload.ghost.band,
      });
      setScan('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, [auth?.signedIn]);

  async function onSave() {
    setSaving(true);
    setStatus(null);
    try {
      // Reuse the previewed capture when we have it; otherwise capture now.
      let payload = capture;
      if (!payload) {
        const captured = await sendMessage({ type: 'CAPTURE_ACTIVE_PAGE' });
        if (captured.type !== 'PAGE_CAPTURED') {
          setStatus(captured.type === 'ERROR' ? captured.payload.message : t('saveFailed'));
          return;
        }
        payload = captured.payload;
      }
      const result = await sendMessage({ type: 'SAVE_JOB', payload });
      if (result.type === 'SAVE_RESULT') {
        if (result.payload.ok) {
          setStatus(t('saved'));
        } else if (result.payload.queued) {
          // The save failed but the capture is not lost — a different thing to
          // tell the user than "couldn't save" (Spec 17 §6).
          setStatus(t('queue.queuedForLater'));
          const state = await sendMessage({ type: 'GET_QUEUE_STATE' });
          if (state.type === 'QUEUE_STATE') setQueue(state.payload);
        } else {
          setStatus(result.payload.error || t('saveFailed'));
        }
      } else if (result.type === 'ERROR') {
        setStatus(result.payload.message || t('saveFailed'));
      } else {
        setStatus(t('saveFailed'));
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggle(key: keyof ExtensionSettings, value: boolean) {
    setSettings((current) => ({ ...current, [key]: value })); // optimistic — feels instant
    const reply = await sendMessage({ type: 'SET_SETTINGS', payload: { [key]: value } });
    if (reply.type === 'SETTINGS_CHANGED') setSettings(reply.payload);
  }

  return (
    <main className="w-80 space-y-3.5 bg-background p-5 text-foreground">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-md bg-primary text-[13px] font-bold text-primary-foreground shadow-sm">
            D
          </span>
          <span className="text-sm font-semibold tracking-tight">DidIApply</span>
        </div>
        <div className="flex items-center gap-2">
          {auth?.signedIn ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good-soft px-2 py-0.5 text-xs font-medium text-good">
              <span className="size-1.5 rounded-full bg-current" aria-hidden />
              {t('signedIn')}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => onLocaleChange(locale === 'pl' ? 'en' : 'pl')}
            className="rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {/* The visible code must be part of the name (WCAG 2.5.3), so the
                purpose is a hidden prefix rather than an aria-label that hides it. */}
            <span className="sr-only">{tLocale('label')}: </span>
            {locale === 'pl' ? 'EN' : 'PL'}
          </button>
        </div>
      </header>

      {/* Above the quick-save control, and outside the auth branch: "sign in to
          send 3 captures" is exactly the case a signed-out user needs to see. */}
      {queue && queue.pending > 0 ? (
        <QueueBlock state={queue} retrying={retrying} onRetry={onRetryQueue} />
      ) : null}

      {auth == null ? (
        <div className="rounded-lg border bg-card p-3 text-xs text-muted-foreground">…</div>
      ) : auth.signedIn ? (
        <>
          {scan === 'loading' ? (
            <div className="rounded-lg border bg-card p-3 text-xs text-muted-foreground">
              {t('scanning')}
            </div>
          ) : scan === 'ready' && preview ? (
            <div className="rounded-lg border bg-card p-3 shadow-sm">
              <div className="truncate text-sm font-semibold" title={preview.title}>
                {preview.title}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {preview.company}
                {preview.host ? ` · ${preview.host}` : ''}
              </div>
              <div className="mt-2.5">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold',
                    GHOST_PILL[preview.band],
                  )}
                >
                  <span className="size-1.5 rounded-full bg-current" aria-hidden />
                  {tBand(preview.band)} · <span className="tabular-nums">{preview.score}</span>
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed bg-card/50 p-3 text-xs text-muted-foreground">
              {t('noPosting')}
            </div>
          )}

          <Button
            size="lg"
            className="h-11 w-full"
            onClick={onSave}
            disabled={saving || scan === 'loading'}
          >
            {saving ? t('saving') : t('saveJob')}
          </Button>
          {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}

          <Button
            variant="outline"
            className="h-10 w-full justify-center"
            onClick={() => chrome.tabs.create({ url: `${API_BASE}/dashboard` })}
          >
            {t('openDashboard')}
          </Button>

          {/* Spec 26 §4.1: "signed in as …" was a statement with no adjacent
              action. A sign-out button here cannot work — the extension stores no
              token and no session, it authenticates with the web app's cookie, so
              it has nothing to clear — and an ingress that cleared it remotely
              would make Spec 17 §7 stale, which declined to drop the retry queue
              precisely because the extension cannot tell a revoked session from an
              expired one and must hold. So the honest control is a labelled
              navigation to the surface that can act. `chrome.tabs.create`, because
              the popup's frame is not a browser window and cannot host the app;
              the origin comes from `api-base.ts`, never a literal. */}
          <div className="space-y-2 rounded-lg border bg-card p-3">
            <p className="truncate text-xs text-muted-foreground" title={auth.email}>
              {auth.email ? t('signedInAs', { email: auth.email }) : t('signedIn')}
            </p>
            <Button
              variant="outline"
              className="h-9 w-full justify-center"
              onClick={() => chrome.tabs.create({ url: `${API_BASE}/settings` })}
            >
              {t('manageAccount')}
            </Button>
          </div>

          <Separator />

          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settingsTitle')}
            </p>
            <SettingRow
              label={t('showGhostIndicators')}
              checked={settings.showGhostIndicators}
              onChange={(value) => toggle('showGhostIndicators', value)}
            />
            <SettingRow
              label={t('autoScan')}
              checked={settings.autoScan}
              onChange={(value) => toggle('autoScan', value)}
            />
            <SettingRow
              label={t('autoCapture')}
              checked={settings.autoCapture}
              onChange={(value) => toggle('autoCapture', value)}
            />
          </div>
        </>
      ) : (
        <div className="rounded-lg border bg-card p-4 text-center shadow-sm">
          <p className="text-sm text-muted-foreground">{t('signInPrompt')}</p>
          <Button
            className="mt-3 h-11 w-full"
            onClick={() => chrome.tabs.create({ url: `${API_BASE}/login` })}
          >
            {t('signIn')}
          </Button>
        </div>
      )}

      {/* The extension's own version (Spec 21 §3), always visible in both auth
          branches. Not a catalog entry — a `v` and MAJOR.MINOR.PATCH integers
          need no translation. Muted mono numerals, per the design system. */}
      <p className="pt-0.5 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
        v{EXTENSION_VERSION}
      </p>
    </main>
  );
}

/** One catalog line per diagnosis — spelled out, so the keys stay greppable. */
const REASON_KEY = {
  auth: 'reasonAuth',
  offline: 'reasonOffline',
  rateLimited: 'reasonRateLimited',
  server: 'reasonServer',
  unknown: 'reasonUnknown',
} as const;

/**
 * Captures that could not be sent (Spec 17 §6). Deliberately NOT wearing the
 * semantic ghost trio — green/amber/red means ghost risk (Spec 07), and a
 * queue is a pending errand, not a risky posting.
 */
function QueueBlock({
  state,
  retrying,
  onRetry,
}: {
  state: QueueState;
  retrying: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('popup.queue');
  const reason = queueReason(state);

  return (
    <div className="space-y-2 rounded-lg border bg-muted/50 p-3">
      <p className="text-xs font-semibold">{t('waiting', { count: state.pending })}</p>
      {reason ? <p className="text-xs text-muted-foreground">{t(REASON_KEY[reason])}</p> : null}
      <Button variant="outline" size="sm" className="h-8 w-full" onClick={onRetry} disabled={retrying}>
        {retrying ? t('retrying') : t('retryNow')}
      </Button>
    </div>
  );
}

/**
 * Native toggle (not the Base UI Switch, which didn't register clicks in the
 * popup) — a plain button, so it is always clickable; styled to match Spec 07.
 */
function SettingRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
          checked ? 'bg-primary' : 'bg-input',
        )}
      >
        <span
          className={cn(
            'inline-block size-4 rounded-full bg-white shadow-sm transition-transform',
            checked ? 'translate-x-4.5' : 'translate-x-0.5',
          )}
        />
      </button>
    </div>
  );
}
