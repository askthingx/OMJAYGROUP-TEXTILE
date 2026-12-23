/** Which field a PostgreSQL unique violation is about, or null for any other error. */
export function duplicateField(error: unknown): 'email' | 'mobile' | null {
  const found = [error, (error as { cause?: unknown })?.cause]
    .map((e) => e as { code?: string; constraint?: string } | undefined)
    .find((e) => e?.code === '23505');
  if (!found) return null;
  return found.constraint?.includes('mobile') ? 'mobile' : 'email';
}
