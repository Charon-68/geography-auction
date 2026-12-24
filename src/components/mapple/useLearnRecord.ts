import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { gradeCard, mergeLearn, type LearnRecord, type Track } from '../../engine/learn';
import { syncLearn } from '../../services/mapple';
import { loadLearn, storeLearn } from '../../utils/mappleSave';
import { useDailyPlayer } from '../DailyView';

/** What the player knows, kept in this browser and, for a signed-in player, with the account. */
export function useLearnRecord() {
  const { user } = useAuth();
  const player = useDailyPlayer();
  const [record, setRecord] = useState<LearnRecord>(() => loadLearn(player));
  const latest = useRef(record);
  /** Set by answers the account does not have yet. */
  const isAhead = useRef(false);
  const uidNow = useRef(user?.uid);
  uidNow.current = user?.uid;

  const keep = (next: LearnRecord) => {
    latest.current = next;
    setRecord(next);
    storeLearn(next, player);
  };

  const sync = async () => {
    if (!user) return;
    isAhead.current = false;
    const all = await syncLearn(user, latest.current);
    if (uidNow.current !== user.uid) return; // somebody else is signed in by now
    if (all) keep(mergeLearn(latest.current, all)); // an answer given meanwhile stays
    else isAhead.current = true;
  };

  useEffect(() => {
    latest.current = loadLearn(player);
    setRecord(latest.current);
    if (!user) return;
    void sync();
    const send = () => {
      if (isAhead.current) void sync(); // this effect's own user, also when another one has just signed in
    };
    const onHide = () => document.visibilityState === 'hidden' && send();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      send(); // the page is left in the middle of a round
    };
  }, [user, player]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    record,
    sync,
    answer: (track: Track, code: string, knew: boolean) => {
      isAhead.current = true;
      keep({ ...latest.current, [track]: gradeCard(latest.current[track], code, knew, Date.now()) });
    },
  };
}
