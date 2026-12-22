/**
 * Every screen is a page in the browser's history, on top of one spare entry that catches the last Back before the site
 * is left. The app says which pages lead to the current one (its trail); this keeps the history in step with it.
 *
 * Pages are only added while the player clicks or types: browsers skip entries that were added on their own.
 */
type HistoryLike = Pick<History, 'state' | 'go' | 'pushState' | 'replaceState'>;

/** `stay` keeps the page (a question is open), `moved` means the app is changing it, `leave` stops on the spare entry. */
export type BackAnswer = 'stay' | 'moved' | 'leave';

export function createPages(history: HistoryLike) {
  let trail = ['/'];
  /** A step through the history that we asked for and that has not arrived yet. */
  let isStepping = false;
  let isAskingToLeave = false;
  /** 0 is the spare entry. */
  const depth = () => (history.state as { page?: number } | null)?.page ?? 0;
  let isArmed = depth() > 0;

  const step = (by: number) => {
    isStepping = true;
    history.go(by);
  };

  const sync = () => {
    if (isStepping || isAskingToLeave) return;
    const at = depth();
    const last = trail[trail.length - 1];
    if (!isArmed) history.replaceState(null, '', last);
    else if (at > trail.length) step(trail.length - at);
    else if (at === trail.length) history.replaceState({ page: at }, '', last);
    else {
      if (at === 0) history.replaceState(null, '', trail[0]);
      for (let i = at; i < trail.length; i++) history.pushState({ page: i + 1 }, '', trail[i]);
    }
  };

  return {
    show(next: string[]) {
      trail = next;
      sync();
    },
    /** On every click and key press. */
    touch() {
      isArmed = true;
      if (depth() === 0) sync();
    },
    onPop(onBack: () => BackAnswer, onForward: () => boolean) {
      if (isStepping) {
        isStepping = false;
        sync(); // the page may have changed meanwhile
        return;
      }
      const by = trail.length - depth();
      if (!isArmed || by === 0) return;
      if (by < 0) {
        if (!onForward()) step(by);
        return;
      }
      const answer = onBack();
      if (answer === 'stay') step(by);
      isAskingToLeave = answer === 'leave';
    },
    stay() {
      isAskingToLeave = false;
      if (depth() === 0) step(trail.length);
    },
    leave() {
      isAskingToLeave = false;
      history.go(-1 - depth());
    },
  };
}
