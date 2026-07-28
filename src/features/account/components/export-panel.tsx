'use client';

import { useState, useTransition } from 'react';
import { DownloadIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { exportUserData } from '@/features/account/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Format = 'json' | 'csv';

/**
 * Data export (Spec 19 §3, GDPR Arts. 15 & 20).
 *
 * The Server Action assembles the copy from RLS-scoped reads; this component only
 * turns the returned strings into a file the browser saves. The download itself
 * has to happen here — a Server Action cannot stream a file, and building the blob
 * client-side keeps the user's data out of any intermediate URL or log.
 *
 * The CSV is prefixed with a UTF-8 BOM so a Polish-locale Excel opens “Łódź” and
 * “Café” correctly instead of mojibake — the single most common real-world export
 * complaint, and invisible until someone with diacritics in their data opens it.
 */
export function ExportPanel() {
  const t = useTranslations('settings');
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState(false);

  function triggerDownload(text: string, filename: string, mime: string) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleExport(format: Format) {
    setError(false);
    setBusy(format);
    startTransition(async () => {
      const result = await exportUserData();
      if (!result.ok) {
        setError(true);
        setBusy(null);
        return;
      }
      if (format === 'json') {
        triggerDownload(result.json, `${result.filename}.json`, 'application/json');
      } else {
        // Prepend the UTF-8 BOM (U+FEFF) so spreadsheet apps detect the encoding
        // and open diacritics (Łódź, Café) correctly instead of mojibake.
        triggerDownload(`﻿${result.csv}`, `${result.filename}.csv`, 'text/csv;charset=utf-8');
      }
      setBusy(null);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('export.title')}</CardTitle>
        <CardDescription>{t('export.description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => handleExport('json')}
          >
            <DownloadIcon aria-hidden />
            {busy === 'json' ? t('export.preparing') : t('export.json')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => handleExport('csv')}
          >
            <DownloadIcon aria-hidden />
            {busy === 'csv' ? t('export.preparing') : t('export.csv')}
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {t('export.error')}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
