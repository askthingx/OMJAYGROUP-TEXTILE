/** The first folder of new uploads: an outlet id of the old app, or one the super admin typed. */
export const FOLDER = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Reads a stored key as `shape` (anchored, the key without a folder) or `<folder>/shape`, and nothing else.
 * Whether the folder is one of ours is for the server to check.
 */
export function matchKey(key: string, shape: RegExp): { folder: string | null; match: RegExpExecArray } | null {
  const plain = shape.exec(key);
  if (plain) return { folder: null, match: plain };
  const slash = key.indexOf('/');
  const folder = key.slice(0, slash);
  if (slash < 1 || !FOLDER.test(folder)) return null;
  const match = shape.exec(key.slice(slash + 1));
  return match ? { folder, match } : null;
}
