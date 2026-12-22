/**
 * Keyboard shortcuts live on the controls themselves: `aria-keyshortcuts="Enter B"` on a button tells screen readers
 * about the key and is also what makes it work (`runShortcut`).
 */
const NAMES: Record<string, string> = { ' ': 'Space', '=': '+' };
const TEXT_FIELD = 'textarea, select, input:not([type=range]):not([type=checkbox]), [contenteditable=true]';
/** Reached with Tab, so Enter and Space belong to it. After a mouse click they still belong to the game. */
const PRESSABLE = 'input, summary, button:focus-visible, a:focus-visible, [role=button]:focus-visible';
const STORAGE_KEY = 'meridian_single_keys';

/** WCAG 2.1.4: single-character shortcuts need an off switch, for speech input and unsteady hands. */
export function singleKeysOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSingleKeys(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

export const isTextField = (el: Element | null) => Boolean(el?.matches(TEXT_FIELD));

/** The shortcut a key press stands for, or null where the key belongs to the browser or the focused control. */
export function shortcutOf(e: KeyboardEvent, focused: Element | null, singleKeys = singleKeysOn()): string | null {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.repeat && !e.key.startsWith('Arrow')) return null; // a held key must not bid twice
  if (isTextField(focused)) return null;
  const key = NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  if (key.length === 1 && !singleKeys) return null;
  if ((key === 'Enter' || key === 'Space') && focused?.matches(PRESSABLE)) return null;
  return key;
}

/** The dialog in front, if any, not counting one that is fading out. Nothing behind it may react to keys. */
export function openDialog(): HTMLDialogElement | null {
  return [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-closing])')].at(-1) ?? null;
}

/** Presses the control that carries this key; a text field gets the focus instead. */
export function runShortcut(e: KeyboardEvent): void {
  const key = shortcutOf(e, document.activeElement);
  if (!key || !/^[\w?+-]+$/.test(key)) return;
  const control = (openDialog() ?? document).querySelector<HTMLElement>(
    `[aria-keyshortcuts~="${key}"]:not(:disabled):not([aria-disabled=true])`
  );
  if (!control) return;
  e.preventDefault();
  if (control instanceof HTMLInputElement) {
    control.focus();
    control.select();
  } else {
    control.click();
  }
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Arrow keys, Home and End for a row of tabs or radio buttons. */
export function moveChoice(e: React.KeyboardEvent<HTMLElement>): void {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab], [role=radio]')].filter((el) => !el.matches(':disabled'));
  const from = items.indexOf(document.activeElement as HTMLElement);
  const step = STEPS[e.key];
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step ? (from + step + items.length) % items.length : -1;
  if (from < 0 || to < 0) return;
  e.preventDefault();
  items[to].focus();
  items[to].click();
}
