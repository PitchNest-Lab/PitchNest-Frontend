import { useState } from 'react';
import { isSupportedSttLocale, TRANSCRIPTION_LOCALES } from '../../lib/transcriptionLocales';
import { SectionHeader, SettingRow, SettingsGroup, usePersistSettings, useStoredUser } from './shared';

export default function VoiceSection() {
  const user = useStoredUser();
  const persist = usePersistSettings();
  // `null` means "no preference": the server picks, and a later change to its
  // default reaches everyone who never actively chose.
  const [locale, setLocale] = useState<string | null>(() =>
    isSupportedSttLocale(user.settings?.sttLocale) ? user.settings!.sttLocale : null,
  );

  const change = (next: string) => {
    if (next === 'auto') {
      setLocale(null);
      void persist({ sttLocale: 'auto' });
      return;
    }
    if (!isSupportedSttLocale(next)) return;
    setLocale(next);
    void persist({ sttLocale: next });
  };

  return (
    <>
      <SectionHeader title="Voice & language" description="How live sessions listen to you." />
      <SettingsGroup>
        <SettingRow label="Recognition language" description="Applies to live voice sessions. Typed pitches are unaffected.">
          <select
            aria-label="Recognition language"
            value={locale ?? 'auto'}
            onChange={(e) => change(e.target.value)}
            className="w-full min-w-0 cursor-pointer rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm text-ink-700 outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-ink-700 dark:bg-ink-950 dark:text-ink-200 sm:w-auto sm:min-w-56"
          >
            <option value="auto">Automatic (recommended)</option>
            {TRANSCRIPTION_LOCALES.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </SettingRow>
      </SettingsGroup>
    </>
  );
}
