import { useEffect, useState } from 'react';
import { IntlProvider, useTranslations } from 'use-intl';
import { ExternalLinkIcon } from 'lucide-react';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import type { ExtensionSettings } from '../shared/settings';
import { sendMessage } from '../shared/messaging';

const CATALOGS = { pl, en } as const;
type Locale = keyof typeof CATALOGS;
const LOCALE_KEY = 'didiapply.locale';
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:3000';

/** Popup root: resolves the shared locale (chrome.storage.sync, Polish default) then renders. */
export function App() {
  const [locale, setLocale] = useState<Locale>('pl');

  useEffect(() => {
    void chrome.storage.sync.get(LOCALE_KEY).then((result) => {
      const stored = result[LOCALE_KEY];
      if (stored === 'en' || stored === 'pl') setLocale(stored);
    });
  }, []);

  return (
    <IntlProvider locale={locale} messages={CATALOGS[locale]}>
      <Popup />
    </IntlProvider>
  );
}

function Popup() {
  const t = useTranslations('popup');
  const [auth, setAuth] = useState<{ signedIn: boolean; email?: string } | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    void sendMessage({ type: 'GET_AUTH_STATE' }).then((reply) => {
      if (reply.type === 'AUTH_STATE') setAuth(reply.payload);
    });
    void sendMessage({ type: 'GET_SETTINGS' }).then((reply) => {
      if (reply.type === 'SETTINGS_CHANGED') setSettings(reply.payload);
    });
  }, []);

  async function onSave() {
    setSaving(true);
    setStatus(null);
    try {
      // 1. Ask the content script (via the SW) to capture the active tab.
      const captured = await sendMessage({ type: 'CAPTURE_ACTIVE_PAGE' });
      if (captured.type !== 'PAGE_CAPTURED') {
        // Surface the real reason (e.g. "Could not capture the active tab" when
        // the content script isn't present) instead of a generic failure.
        setStatus(captured.type === 'ERROR' ? captured.payload.message : t('saveFailed'));
        return;
      }
      // 2. Parse + persist server-side; show the API's message on failure.
      const result = await sendMessage({ type: 'SAVE_JOB', payload: captured.payload });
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
    const reply = await sendMessage({ type: 'SET_SETTINGS', payload: { [key]: value } });
    if (reply.type === 'SETTINGS_CHANGED') setSettings(reply.payload);
  }

  return (
    <main className="w-80 space-y-3 bg-background p-4 text-foreground">
      <div className="flex items-center justify-between">
        <span className="text-base font-semibold tracking-tight">DidIApply</span>
        {auth?.signedIn ? <Badge variant="secondary">●</Badge> : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">
            {auth == null
              ? '…'
              : auth.signedIn
                ? t('signedInAs', { email: auth.email ?? '' })
                : t('notSignedIn')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {auth?.signedIn ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => chrome.tabs.create({ url: `${API_BASE}/dashboard` })}
            >
              <ExternalLinkIcon />
              {t('openDashboard')}
            </Button>
          ) : (
            <Button
              size="sm"
              className="w-full"
              onClick={() => chrome.tabs.create({ url: `${API_BASE}/login` })}
            >
              {t('signIn')}
            </Button>
          )}
        </CardContent>
      </Card>

      <Button className="w-full" onClick={onSave} disabled={saving || !auth?.signedIn}>
        {saving ? t('saving') : t('saveJob')}
      </Button>
      {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}

      <Separator />

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground">{t('settingsTitle')}</p>
        <SettingRow
          label={t('showGhostIndicators')}
          checked={settings?.showGhostIndicators ?? true}
          disabled={settings == null}
          onChange={(value) => toggle('showGhostIndicators', value)}
        />
        <SettingRow
          label={t('autoScan')}
          checked={settings?.autoScan ?? false}
          disabled={settings == null}
          onChange={(value) => toggle('autoScan', value)}
        />
      </div>
    </main>
  );
}

function SettingRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label className="text-sm font-normal">{label}</Label>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
