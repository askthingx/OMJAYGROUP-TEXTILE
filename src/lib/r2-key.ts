/** A stored key as the R2_* bucket knows it: inside the R2_ROOT folder when one is set. Never for LEGACY_R2_*. */
export function bucketKey(key: string) {
  const root = process.env.R2_ROOT?.replace(/^[\s/]+|[\s/]+$/g, '');
  return root ? `${root}/${key}` : key;
}
