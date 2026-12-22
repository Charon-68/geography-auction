# Status and roadmap

Updated 2026-12-22.

## Working (covered by `npm test` or checked by hand)
- Pass & Play, online rooms, server-side turn clock, sealed scores
- Verified match submission, leaderboard and match history, persistence across a restart, replay rejection (against Firebase emulators)
- Firestore rules, daily streaks

## Before production is fully live
- [ ] Rebuild on Render with the `VITE_FIREBASE_*` values. The build live on 2026-12-22 has none, so Google sign-in is off.
- [ ] Add `meridian-auction.onrender.com` to Firebase Authentication → Settings → Authorized domains
- [ ] Deploy `firestore.rules` and `firestore.indexes.json`. `/api/leaderboard` returned 503 on 2026-12-22, most likely from missing indexes.
- [ ] Set Render → Settings → Auto-Deploy to "After CI Checks Pass" (`render.yaml` only applies if the service is managed by a Blueprint)
- [ ] On production: Google sign-in, a two-account match, leaderboard after a restart, match history

## Known limits
- City and country scores ship in the browser bundle, so a determined player can look them up.
- Someone with two accounts can farm the leaderboard.
- Rooms live in one server's memory: a deploy or restart ends live games. Render Free sleeps when idle, so the first visit can take up to a minute.
- The client bundle is 2 MB (611 kB gzipped).
- GitHub may not offer branch protection for a private repository on a free plan, so "no direct pushes to `main`" is a convention.

## Roadmap (all free)
1. Daily Challenge and solo vs. bots (`src/engine/daily.ts` is written, no UI yet)
2. Split the bundle so charts load only on the results screen
3. Shareable scorecard image, themed decks, spectator mode
4. Major upgrades: Express 5, lucide-react 1.x
