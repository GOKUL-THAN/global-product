'use client';
import { useEffect, useState } from 'react';
import { activate, changeLocale, chosenLocale, getLocale, LOCALES, t, type Locale } from '@/lib/i18n';
import { api, session } from '@/lib/api';

/** Draws nothing until the language is loaded, so no screen is first drawn in the wrong one. */
export function I18nGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { activate(chosenLocale()).catch(() => {}).finally(() => setReady(true)); }, []);
  return ready ? <>{children}</> : null;
}

/** Signed-in people keep their choice on their account, so it follows them to other devices. */
export function LanguagePicker() {
  async function pick(next: Locale) {
    if (session.access) await api('/auth/me/preferences', { method: 'PUT', body: JSON.stringify({ locale: next }) }).catch(() => {});
    changeLocale(next);
  }
  return (
    <select aria-label={t('Language')} value={getLocale()} onChange={(e) => pick(e.target.value as Locale)} className="rounded-md border border-line-strong px-2 py-1 text-sm">
      {Object.entries(LOCALES).map(([k, name]) => <option key={k} value={k} lang={k}>{name}</option>)}
    </select>
  );
}
