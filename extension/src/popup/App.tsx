import { useEffect, useState } from 'react';
import { IntlProvider, useTranslations } from 'use-intl';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { GhostBand } from '@/types/job';
import type { ParseJobRequest } from '@/types/parse-job';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/settings';
import { sendMessage } from '../shared/messaging';

const CATALOGS = { pl, en } as const;
type Locale = keyof typeof CATALOGS;
const LOCALE_KEY = 'didiapply.locale';
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:3000';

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

/** Popup root: resolves the shared locale (chrome.storage.sync, Polish default) then renders. */
export function App() {
  const [locale, setLocale] = useState<Locale>('pl');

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
  const tBand = useTranslations('job.ghostBand');
  const [auth, setAuth] = useState<{ signedIn: boolean; email?: string } | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [capture, setCapture] = useState<ParseJobRequest | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [scan, setScan] = useState<ScanState>('idle');

  useEffect(() => {
    void sendMessage({ type: 'GET_AUTH_STATE' }).then((reply) => {
      if (reply.type === 'AUTH_STATE') setAuth(reply.payload);
    });
    void sendMessage({ type: 'GET_SETTINGS' }).then((reply) => {
      if (reply.type === 'SETTINGS_CHANGED') setSettings(reply.payload);
    });
  }, []);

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
        setStatus(result.payload.ok ? t('saved') : result.payload.error || t('saveFailed'));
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
            aria-label="Language"
          >
            {locale === 'pl' ? 'EN' : 'PL'}
          </button>
        </div>
      </header>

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
    </main>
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
