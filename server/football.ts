import type { Express, Request } from 'express';
import { getUtcDayKey } from '../src/engine/daily';
import { parseClub } from '../src/engine/club';
import type { DurableMatchLedger, VerifiedFirebaseUser } from './firebaseAdmin';

interface FootballDeps {
  ledger: DurableMatchLedger;
  /** The signed-in player, null for a guest, or 'invalid' for a token that does not check out. */
  whoIs: (req: Request) => Promise<VerifiedFirebaseUser | null | 'invalid'>;
}

/**
 * A player's Squadle club: takes what one device has, answers with what all of them do. A club is never compared with
 * another one, so it is only checked for its shape, and nobody but its owner gets it.
 */
export function mountFootball(app: Express, { ledger, whoIs }: FootballDeps): void {
  app.post('/api/football/club', async (req, res) => {
    const user = await whoIs(req);
    if (!user || user === 'invalid') {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in first.' });
      return;
    }
    // A day ahead for clocks that are a little fast.
    const club = parseClub(req.body?.club, getUtcDayKey(new Date(Date.now() + 86_400_000)));
    try {
      res.json({ ok: true, club: await ledger.mergeClub(user.uid, club) });
    } catch (err) {
      console.error('Club record failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save your club right now.' });
    }
  });
}
