import { cn } from '@/lib/utils';

/**
 * How many times a locked period has been reopened.
 *
 * The number sits next to the lock control it belongs to, the way Expenses
 * shows it on a locked day: a small filled circle, nothing when the count is
 * zero. It is an audit signal, not a stat — someone scanning a list should be
 * able to spot "this one was reopened twice" without reading a history dialog.
 */
export function UnlockCountBadge({
  count,
  className,
  title = 'Times reopened after locking',
}: {
  count?: number | null;
  className?: string;
  title?: string;
}) {
  if (!count || count <= 0) return null;

  return (
    <span
      title={title}
      aria-label={`Reopened ${count} time${count === 1 ? '' : 's'}`}
      className={cn(
        'bg-foreground text-background text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center shrink-0',
        className,
      )}
    >
      {count}
    </span>
  );
}
