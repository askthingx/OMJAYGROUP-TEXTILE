'use client';

import { useRouter } from 'next/navigation';
import { ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function AccessDenied({ backHref = '/', backLabel = 'Go to Dashboard' }: {
  backHref?: string;
  backLabel?: string;
}) {
  const router = useRouter();
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
      <div className="rounded-full bg-muted p-4">
        <ShieldOff className="h-8 w-8 text-muted-foreground" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Access Denied</h2>
        <p className="text-sm text-muted-foreground max-w-sm">
          You don&apos;t have permission to open this screen. Contact your administrator.
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => router.push(backHref)}>
        {backLabel}
      </Button>
    </div>
  );
}
