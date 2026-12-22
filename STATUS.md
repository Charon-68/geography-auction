# Status and roadmap

Updated 2026-12-22.

## Working (covered by `npm test` or checked by hand)
- Pass & Play, online rooms, server-side turn clock, sealed scores
- Verified match submission, leaderboard and match history, persistence across a restart, replay rejection (against Firebase emulators)
- Firestore rules, daily streaks
- Gameplay plan phase 1: private bid limits ("Bid for me up to", "Pass this lot"), stamps, QR invite, share result, cash per open slot, steadier fair value, one-line score insight
- Gameplay plan phase 2: commissions (Heritage, Escape, Refuge; Classic is the default), and a reveal that saves each player's best lot for last. Commission matches are saved but not ranked.

## Before production is fully live
- [x] `VITE_FIREBASE_*` variables are in the live build; Google sign-in is offered (checked 2026-12-22)
- [x] Google provider enabled and `meridian-auction.onrender.com` authorized
- [x] `firestore.rules` and `firestore.indexes.json` deployed to `meridian-production-12b4a` on 2026-12-22. Indexes are built; `/api/leaderboard` answers 200.
- [ ] Set Render → Settings → Auto-Deploy to "After CI Checks Pass" (`render.yaml` only applies if the service is managed by a Blueprint)
- [ ] On production: Google sign-in, a two-account match, leaderboard after a restart, match history

## Known limits
- City and country scores ship in the browser bundle, so a determined player can look them up.
- Someone with two accounts can farm the leaderboard.
- Rooms live in one server's memory: a deploy or restart ends live games. Render Free sleeps when idle, so the first visit can take up to a minute.
- The client bundle is 2 MB (611 kB gzipped).
- GitHub may not offer branch protection for a private repository on a free plan, so "no direct pushes to `main`" is a convention.

- Pass & Play matches saved to an account do not say which commission was played: `firestore.rules` would have to allow the field first.

## Roadmap (all free)
See [the gameplay plan](docs/plans/2026-12-22-gameplay-plan.md). In order:
1. Done: faster, livelier matches
2. Done: commissions, optional three-factor scoring
3. Daily Meridian and practice against bots
4. Hidden information, only after real playtests

Maintenance: load charts only on the results screen; Express 5 and lucide-react 1.x.
