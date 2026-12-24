import Link from 'next/link';
import { button } from '@/components/ui/styles';
import { getT } from '@/lib/language';

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="mb-4 text-xl font-bold">{t('notFound')}</h1>
        <Link href="/" className={button}>{t('overview')}</Link>
      </div>
    </main>
  );
}
