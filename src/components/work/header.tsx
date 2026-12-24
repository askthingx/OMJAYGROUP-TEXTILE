'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Languages, Moon, Power, Settings, Sun, Type, UserCog, UserRound, Users } from 'lucide-react';
import { signOut } from '@/app/preferences';
import { useT } from '@/components/ui/language-provider';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ROLE_KEYS } from '@/lib/access-rules';
import { LANG_OPTIONS } from '@/lib/i18n';
import { DASH_DATES_PREFIX, useApp } from './provider';

/**
 * The app header, in the warm look:
 *   - LEFT: the round brand avatar with the company name and a "who · when" subtitle.
 *   - RIGHT: the page's own actions, then the person's PROFILE button. It opens one menu: who you are,
 *     appearance, language, text size, users and settings (admins), my account and sign out.
 */
export function AppHeader({ title, subtitle, avatarText, accent, actions, menu, subBar }: {
  title: string;
  subtitle: string;
  avatarText: string;
  /** Optional department colour (OKLCH) for the brand avatar wash, matching the worker's section. */
  accent?: string;
  actions?: React.ReactNode;
  /** Extra items (DropdownMenuItem…) for the profile menu. */
  menu?: React.ReactNode;
  subBar?: React.ReactNode;
}) {
  const menuText = useT();
  const { user, isAdmin, t, theme, setTheme, lang, setLang, fontSize, setFontSize } = useApp();

  const logout = () => {
    // The Dashboard dates are forgotten on sign out, so the next person starts from the default range.
    try { Object.keys(localStorage).filter((k) => k.startsWith(DASH_DATES_PREFIX)).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
    void signOut();
  };
  const links = [
    ...(isAdmin ? [{ href: '/users', Icon: Users, label: menuText('usersRights') }, { href: '/settings', Icon: Settings, label: menuText('settings') }] : []),
    { href: '/account', Icon: UserCog, label: menuText('myAccount') },
  ];

  // Publish the sticky header's live height so tables can pin their column row just beneath it.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--tx-header-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header ref={headerRef} className="tx-header sticky top-0 z-20">
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-2 py-2.5 sm:gap-3 md:py-3.5">
          <span
            aria-hidden
            className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-[13px] text-xs font-bold md:h-11 md:w-11 md:text-sm', !accent && 'text-white')}
            style={accent
              ? { backgroundColor: `color-mix(in oklch, ${accent} 16%, transparent)`, color: accent, boxShadow: `0 0 20px -6px ${accent}` }
              : { backgroundImage: 'linear-gradient(135deg, var(--tx-va), var(--tx-deliv))', boxShadow: '0 0 22px -7px var(--tx-va)' }}
          >
            {avatarText}
          </span>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-bold leading-tight tracking-tight md:text-[17px]">{title}</h1>
            <p className="truncate text-[length:var(--tx-fs-10,10px)] font-medium leading-tight text-muted-foreground md:text-xs">{subtitle}</p>
          </div>

          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button" aria-label={t('profile')} title={t('profile')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:h-10 md:w-10"
              >
                <UserRound className="h-4 w-4 md:h-5 md:w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="space-y-0.5 px-2 py-1.5">
                <p className="truncate text-sm font-semibold">{user.name}</p>
                <p className="truncate text-xs font-normal text-muted-foreground">{menuText(ROLE_KEYS[user.role])}</p>
              </div>
              <DropdownMenuSeparator />
              {/* Appearance + Language live here now (plain rows, so a click toggles without closing the menu). */}
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="flex items-center gap-2 text-sm font-medium"><Sun className="h-4 w-4 text-muted-foreground" />{t('appearance')}</span>
                <div role="group" aria-label={t('appearance')} className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/50 p-0.5">
                  {([['light', Sun], ['dark', Moon]] as const).map(([mode, Icon]) => (
                    <button
                      key={mode} type="button" onClick={() => setTheme(mode)} aria-pressed={theme === mode}
                      title={t(mode === 'light' ? 'themeLight' : 'themeDark')}
                      className={cn('grid h-6 w-6 place-items-center rounded-full transition', theme === mode ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                    ><Icon className="h-3.5 w-3.5" /></button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="flex items-center gap-2 text-sm font-medium"><Languages className="h-4 w-4 text-muted-foreground" />{t('language')}</span>
                <div role="group" aria-label={t('language')} className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/50 p-0.5">
                  {LANG_OPTIONS.map((o) => (
                    <button
                      key={o.value} type="button" onClick={() => setLang(o.value)} aria-pressed={lang === o.value} title={o.label}
                      className={cn('h-6 rounded-full px-2 text-[length:var(--tx-fs-11,11px)] font-semibold transition', lang === o.value ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                    >{o.short}</button>
                  ))}
                </div>
              </div>
              {/* Reading size: today's size, bigger, or biggest. The three A's show the ramp; scales text module-wide. */}
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="flex items-center gap-2 text-sm font-medium"><Type className="h-4 w-4 text-muted-foreground" />{t('textSize')}</span>
                <div role="group" aria-label={t('textSize')} className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/50 p-0.5">
                  {/* One base size, centred identically in every pill; the small→big ramp is a scale transform
                      about each glyph's own centre, so the three A's stay perfectly aligned (no font-metric drift). */}
                  {([['default', 'scale-75', 'textNormal'], ['big', 'scale-100', 'textBig'], ['xl', 'scale-125', 'textXl']] as const).map(([size, scaleCls, titleKey]) => (
                    <button
                      key={size} type="button" onClick={() => setFontSize(size)} aria-pressed={fontSize === size} title={t(titleKey)}
                      className={cn('grid h-6 w-6 place-items-center rounded-full text-[16px] font-bold leading-none transition', fontSize === size ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                    ><span className={cn('block', scaleCls)}>A</span></button>
                  ))}
                </div>
              </div>
              <DropdownMenuSeparator />
              {menu}
              {menu && <DropdownMenuSeparator />}
              {links.map(({ href, Icon, label }) => (
                <DropdownMenuItem key={href} asChild>
                  <Link href={href}><Icon className="mr-2 h-4 w-4" /> {label}</Link>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={logout}>
                <Power className="mr-2 h-4 w-4 text-muted-foreground" strokeWidth={2} /> {t('logout')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {subBar}
      </div>
    </header>
  );
}
