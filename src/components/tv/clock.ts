import { useEffect, useMemo, useState } from 'react';
import { audio } from '../../utils/sound';

/** Milliseconds until a moment on the server's clock, which this device's may be minutes off. Null without a moment. */
export function useTimeLeft(until: number | null | undefined, serverTime: number): number | null {
  const offset = useMemo(() => Date.now() - serverTime, [serverTime]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [until]);
  return until ? Math.max(0, until + offset - now) : null;
}

/** The last seconds are heard. */
export function useTicking(msLeft: number | null): void {
  const seconds = msLeft === null ? 0 : Math.ceil(msLeft / 1000);
  useEffect(() => {
    if (seconds >= 1 && seconds <= 3) audio.playClock(seconds);
  }, [seconds]);
}
