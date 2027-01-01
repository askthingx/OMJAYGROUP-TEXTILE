import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppProvider } from '@/components/work/provider';
import { getAccess } from '@/lib/access';
import { DEFAULT_NAME } from '@/lib/brand';
import { getContext } from '@/lib/context';
import { asFontSize, asTheme, FONT_COOKIE, THEME_COOKIE } from '@/lib/cookies';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const context = await getContext();
  if (context.askPassword) redirect('/welcome');
  const access = await getAccess();
  const jar = await cookies();
  return (
    <AppProvider
      user={{ id: context.user.id, name: context.user.name, role: context.user.role }}
      companyName={context.settings?.companyName ?? DEFAULT_NAME}
      alerts={{ overdueDays: context.settings?.overdueDays ?? 30, valueAddDays: context.settings?.valueAddAlertDays ?? 5 }}
      perms={access!.perms}
      theme={asTheme(jar.get(THEME_COOKIE)?.value)}
      fontSize={asFontSize(jar.get(FONT_COOKIE)?.value)}
    >
      {children}
    </AppProvider>
  );
}
