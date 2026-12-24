'use client';

import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export interface RowMenuItem {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

/**
 * The phone card's "⋯" button: Edit / Delete (and the like) sit behind it so a small card does not
 * carry a column of icons. Renders nothing when there is no action to offer.
 */
export function RowMenu({ items, label, className }: { items: RowMenuItem[]; label: string; className?: string }) {
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={label} title={label} className={cn('h-8 w-8 shrink-0 text-muted-foreground', className)} onClick={(e) => e.stopPropagation()}>
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {items.map((it) => (
          <DropdownMenuItem key={it.key} disabled={it.disabled} variant={it.destructive ? 'destructive' : 'default'} onSelect={it.onSelect}>
            <it.icon className="h-4 w-4" />{it.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
