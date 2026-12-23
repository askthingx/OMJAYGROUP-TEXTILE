import { buttonVariants } from './button';

export const card = 'tx-card t-shadow-sm rounded-[14px] p-4';
export const input = 'h-9 w-full min-w-0 rounded-xl border border-input bg-transparent px-3 text-xs shadow-xs outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm';
export const button = buttonVariants({ size: 'sm', className: 'h-9' });
export const ghost = buttonVariants({ variant: 'outline', size: 'sm', className: 'h-9' });
export const fieldLabel = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground';
export const iconButton = 'grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:bg-muted hover:text-foreground';
