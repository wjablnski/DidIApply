'use client';

import { useState, type ReactNode } from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  SETTINGS_TABS,
  type SettingsTab,
} from '@/features/account/lib/settings-tabs';

/**
 * The `/settings` tab strip (Spec 19 §6.1).
 *
 * The panels are **server-rendered and passed in as props** — this component
 * owns which tab is active and nothing else, so the profile read, the export
 * action and the delete panel stay exactly where they were and no data crosses
 * the boundary that did not before.
 *
 * The active tab is written to the URL so it can be linked and reloaded, via
 * `history.replaceState` rather than `router.replace`: the tab is a client
 * concern, the server render does not depend on it beyond the initial value,
 * and a soft navigation per tab click would re-run the page's Supabase read to
 * produce identical markup. `replace`, not `push`, because three tabs on one
 * page are not three pages — stacking them would make Back mean "previous tab"
 * and trap the user on the settings page.
 */
export function SettingsTabs({
  initialTab,
  labels,
  panels,
}: {
  initialTab: SettingsTab;
  labels: Record<SettingsTab, string>;
  panels: Record<SettingsTab, ReactNode>;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = value as SettingsTab;
        setTab(next);
        const url = new URL(window.location.href);
        url.searchParams.set('tab', next);
        window.history.replaceState(null, '', url);
      }}
      className="gap-4"
    >
      <TabsList>
        {SETTINGS_TABS.map((value) => (
          <TabsTrigger key={value} value={value} className="text-foreground/70">
            {labels[value]}
          </TabsTrigger>
        ))}
      </TabsList>

      {SETTINGS_TABS.map((value) => (
        <TabsContent key={value} value={value} className="flex flex-col gap-6">
          {panels[value]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
