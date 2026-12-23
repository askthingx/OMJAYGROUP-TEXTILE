'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setLanguage as saveLanguage } from '@/app/preferences';
import { useLanguage } from '@/components/ui/language-provider';
import { FONT_COOKIE, THEME_COOKIE, type Theme, type FontSize } from '@/lib/cookies';
import { WORK_DICTS, type Language, type WorkKey } from '@/lib/i18n';
import type { Role } from '@/lib/access-rules';
import { type Perms, type StepGroup } from '@/lib/permissions';
import { DEFAULT_STEP_CONFIG, pickName, type StepConfig } from '@/lib/steps';
import type { NumberKind } from '@/services/number.service';
import { apiFetch } from '@/lib/api-client';

export type { Theme, FontSize };

interface AppContextValue {
  user: { name: string; role: Role };
  companyName: string;
  /** From Settings: days after which an open challan, or a design waiting in Value Add, turns red. */
  alerts: { overdueDays: number; valueAddDays: number };
  hasAccess: boolean;
  isAdmin: boolean;
  perms: Perms;
  lang: Language;
  setLang: (l: Language) => void;
  /** Light "premium paper" or the dark command-center world, remembered on this device. */
  theme: Theme;
  setTheme: (tm: Theme) => void;
  /** The reading size for text (default / big / extra-big), remembered on this device. */
  fontSize: FontSize;
  setFontSize: (f: FontSize) => void;
  t: (key: WorkKey) => string;
  steps: StepConfig;
  /** A step's name in the user's language. */
  stepName: (no: number) => string;
  /** A group's name (Check, Production, ...) in the user's language. */
  groupName: (group: StepGroup, fallbackKey: WorkKey) => string;
  /** The wording of the "do it" action for a step. */
  actionName: (no: number) => string;
  /** A main step's name by its key. */
  sectionName: (key: string, fallbackKey: WorkKey) => string;
  /** The number the next design / challan / refinish will get (a preview; the real one is taken on save). */
  numbers: Partial<Record<NumberKind, string>>;
  refreshNumber: (kind: NumberKind) => void;
}

const Ctx = createContext<AppContextValue | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}

/** localStorage keys of the Dashboard's remembered dates start with this; they are wiped when the user signs out. */
export const DASH_DATES_PREFIX = 'app_dash_dates_';

/** How long the colour cross-fade runs when the theme changes (keep in sync with `.tx-animating` in theme.css). */
const SWITCH_MS = 450;
let fadeTimer: number | undefined;

/** Kept for a year, and read by the root layout on the next page load. */
const remember = (name: string, value: string) => { document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`; };

export function AppProvider({ children, user, companyName, alerts, perms, theme: savedTheme, fontSize: savedFontSize }: {
  children: React.ReactNode;
  user: { name: string; role: Role };
  companyName: string;
  alerts: { overdueDays: number; valueAddDays: number };
  perms: Perms;
  theme: Theme;
  fontSize: FontSize;
}) {
  const lang = useLanguage();
  const isAdmin = user.role !== 'user';
  const hasAccess = Object.values(perms).some(Boolean);
  const steps = DEFAULT_STEP_CONFIG;
  const [theme, setThemeState] = useState(savedTheme);
  const [fontSize, setFontSizeState] = useState(savedFontSize);
  const [numbers, setNumbers] = useState<Partial<Record<NumberKind, string>>>({});

  // Applied to <html> at once so dialogs follow; the cookie makes the next page load match.
  const setTheme = useCallback((tm: Theme) => {
    const el = document.documentElement;
    window.clearTimeout(fadeTimer);
    el.classList.add('tx-animating');
    el.setAttribute('data-tx-theme', tm);
    fadeTimer = window.setTimeout(() => el.classList.remove('tx-animating'), SWITCH_MS);
    setThemeState(tm);
    remember(THEME_COOKIE, tm);
  }, []);
  const setFontSize = useCallback((f: FontSize) => {
    document.documentElement.setAttribute('data-tx-font', f);
    setFontSizeState(f);
    remember(FONT_COOKIE, f);
  }, []);
  const setLang = useCallback((l: Language) => { void saveLanguage(l); }, []);

  /** Fetch one preview number (quietly; the old one stays on screen until the new one lands). */
  const refreshNumber = useCallback((kind: NumberKind) => {
    apiFetch<{ number: string }>(`/api/numbers/next?kind=${kind}`)
      .then((d) => setNumbers((n) => ({ ...n, [kind]: d.number })))
      .catch(() => { /* the box stays as it was; saving still gets a number */ });
  }, []);

  // Load the previews for everything this user may add.
  useEffect(() => {
    if (perms.can_add_design) refreshNumber('design');
    if (perms.can_add_challan) refreshNumber('challan');
    if (perms.can_add_refinish) { refreshNumber('refinish'); refreshNumber('fromrf'); }
  }, [perms.can_add_design, perms.can_add_challan, perms.can_add_refinish, refreshNumber]);

  const t = useCallback((key: WorkKey) => WORK_DICTS[lang][key] ?? WORK_DICTS.en[key], [lang]);

  const stepName = useCallback((no: number) => {
    const own = steps.custom.find((c) => c.id === no);
    if (own) return pickName(lang, own.label, own.l10n, `Step ${no}`);
    const original = WORK_DICTS[lang][`step${no}` as WorkKey] ?? WORK_DICTS.en[`step${no}` as WorkKey] ?? `Step ${no}`;
    return pickName(lang, steps.stepNames[no], steps.stepL10n[no], original);
  }, [steps, lang]);
  const actionName = useCallback((no: number) => {
    const renamed = !!steps.stepNames[no] || (lang !== 'en' && !!steps.stepL10n[no]?.[lang]);
    if (steps.custom.some((c) => c.id === no) || renamed) return stepName(no);
    return WORK_DICTS[lang][`action${no}` as WorkKey] ?? WORK_DICTS.en[`action${no}` as WorkKey] ?? stepName(no);
  }, [steps, lang, stepName]);
  const groupName = useCallback(
    (group: StepGroup, fallbackKey: WorkKey) =>
      pickName(lang, steps.groupNames[group], steps.groupL10n[group], WORK_DICTS[lang][fallbackKey] ?? WORK_DICTS.en[fallbackKey]),
    [steps, lang],
  );
  const sectionName = useCallback((key: string, fallbackKey: WorkKey) => {
    const own = steps.customGroups.find((g) => g.key === key);
    return own ? pickName(lang, own.label, own.l10n, key) : groupName(key as StepGroup, fallbackKey);
  }, [steps, lang, groupName]);

  const value = useMemo<AppContextValue>(
    () => ({ user, companyName, alerts, hasAccess, isAdmin, perms, lang, setLang, theme, setTheme, fontSize, setFontSize, t, steps, stepName, actionName, groupName, sectionName, numbers, refreshNumber }),
    [user, companyName, alerts, hasAccess, isAdmin, perms, lang, setLang, theme, setTheme, fontSize, setFontSize, t, steps, stepName, actionName, groupName, sectionName, numbers, refreshNumber],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
