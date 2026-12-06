/**
 * The Rules tab shows one master document (`Game Rules.md`) plus smaller
 * documents. The smaller ones are cut out of the master at read time so they
 * can never drift from it: same words, same tables, same formatting.
 */
export type SliceId = 'core' | 's10' | 's10b';

export const SLICES: Record<SliceId, { from?: RegExp; to?: RegExp }> = {
  core: { to: /^##\s+10\\?\./ },
  s10: { from: /^###\s+10\\?\.1(?!\d)/, to: /^###\s+10\\?\.2(?!\d)/ },
  s10b: { from: /^###\s+10\\?\.2(?!\d)/ },
};

/** The lines of `md` from the first `from` match up to (not including) `to`. */
export function sliceDoc(md: string, from?: RegExp, to?: RegExp): string {
  const lines = md.split('\n');
  let a = 0;
  if (from) {
    const i = lines.findIndex((l) => from.test(l.trim()));
    if (i < 0) return '';
    a = i;
  }
  let b = lines.length;
  if (to) {
    for (let i = a + 1; i < lines.length; i++)
      if (to.test(lines[i].trim())) {
        b = i;
        break;
      }
  }
  return lines.slice(a, b).join('\n').replace(/\s+$/, '');
}
