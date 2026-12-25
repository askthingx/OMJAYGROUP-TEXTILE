import { getT } from '@/lib/language';
import { loginImageVersion } from '@/services/login-image.service';
import { companyName } from '@/services/settings.service';

/**
 * Sign in and first password: a light card over the darkened picture. Its left half is the picture with the
 * work's stages as one thread, its right half the form. Styles are .tx-login in globals.css.
 */
export async function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const [name, version, t] = await Promise.all([companyName(), loginImageVersion(), getT()]);
  const stages = [t('stageReceived'), t('stageChecking'), t('stageProduction'), t('stageValueAdd'), t('stageDelivered')];
  // Sign in is titled with the business's name, which the picture side already shows.
  const signingIn = title === name;
  return (
    <main className="tx-login" style={{ '--login-photo': `url(/api/login-image?v=${version})` } as React.CSSProperties}>
      <div className="tx-login-window">
        <section className="tx-login-art">
          <b className="break-words">{name}</b>
          <div>
            <h2>
              {t('loginHeadline')} <span>{t('loginHeadlineAccent')}</span>
            </h2>
            <p>{t('loginAbout')}</p>
            <ol className="tx-thread" aria-hidden>
              {stages.map((stage) => (
                <li key={stage}><i />{stage}</li>
              ))}
            </ol>
          </div>
        </section>
        <section className="tx-login-panel">
          <p className="mb-4 break-words text-center text-lg font-bold lg:hidden">{name}</p>
          <h1 className="break-words text-2xl font-bold uppercase tracking-tight">{signingIn ? t('welcomeBack') : title}</h1>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">{signingIn ? t('welcomeBackSub') : subtitle}</p>
          {children}
        </section>
      </div>
    </main>
  );
}
