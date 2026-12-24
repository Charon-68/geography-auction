/** Characters nobody sees, or that turn the text around them. The joiners of some scripts and emoji stay. */
const HIDDEN = /(?![\s\u200C\u200D\u{E0020}-\u{E007F}])[\p{Cc}\p{Cf}]/gu;
const VISIBLE = /[^\p{Default_Ignorable_Code_Point}\p{Z}\p{C}\p{M}\u2800]/u;

/** A name on one line that others can read, or '' if there is nothing to see in it. */
export function cleanName(raw: unknown, max: number): string {
  const name = typeof raw === 'string' ? raw.replace(HIDDEN, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return VISIBLE.test(name) ? name : '';
}
