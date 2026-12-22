import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { FACTORS } from '../types/game';
import { COMMISSION_IDS, COMMISSIONS } from '../engine/commissions';
import { CITY_STATS } from '../data/cities';
import { COUNTRY_STATS } from '../data/countries';
import { AtlasButton } from './AtlasControls';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2922]/55 dark:bg-black/70 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-2xl atlas-plate rounded-xl max-h-[88vh] overflow-y-auto p-6 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-5 atlas-rule-b">
              <div>
                <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  Atlas Field Guide & Rules
                </h2>
                <p className="mt-1 text-sm text-[#434B3E] dark:text-[#B8B09E]">
                  Play either {CITY_STATS.total} world cities or {COUNTRY_STATS.total} sovereign countries locally or online.
                </p>
              </div>
              <AtlasButton
                variant="ghost"
                size="sm"
                onClick={onClose}
                aria-label="Close rules"
                className="h-9 w-9 px-0! shrink-0"
              >
                <X className="h-4 w-4" />
              </AtlasButton>
            </div>

            <div className="mt-6 space-y-6 text-sm text-[#434B3E] dark:text-[#B8B09E] leading-relaxed">
              <section>
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-2.5">
                  How the Auction Plays
                </h3>
                <ul className="space-y-2 list-disc pl-5 marker:text-[#B84A35] dark:marker:text-[#D9A744]">
                  <li>
                    Toggle between <strong className="text-[#2E5A3E] dark:text-[#6EC292]">Cities</strong> ({CITY_STATS.total} world cities) and{' '}
                    <strong className="text-[#1E4D6B] dark:text-[#7BB4D6]">Countries</strong> ({COUNTRY_STATS.total} nations) before opening the floor.
                  </li>
                  <li>
                    Every player receives the same buy-in (default <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">$1,000</strong>) and collects the chosen number of lots. Unspent cash holds zero final score value.
                  </li>
                  <li>
                    Each turn has a <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">10-second</strong> clock—if time runs out, you automatically pass.
                  </li>
                  <li>
                    Opening bids start at <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">$10</strong> with{' '}
                    <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">$10</strong> minimum raises. Tapping any quick-raise price button places that bid instantly.
                  </li>
                  <li>
                    If everyone passes on a lot, it is stamped unsold and a replacement postcard is drawn.
                  </li>
                  <li>
                    When only one eligible player remains, their final slots auto-pick one by one for{' '}
                    <strong className="font-mono-tabular text-[#2E5A3E] dark:text-[#6EC292]">$0</strong>, then the Reveal Ceremony opens automatically.
                  </li>
                </ul>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-2.5">
                  Hot Potato
                </h3>
                <p>
                  The other way round: the places come from the weakest 40% of the atlas and you pay to push them away.
                  Each push must beat the last by $10. The first player to take the place, or who cannot afford the next
                  push, receives it and pays nothing. Everyone else pays their own last push. The start moves round the
                  table. The highest total still wins, leftover cash is worth nothing, and these matches stay out of the
                  leaderboard.
                </p>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-3">
                  10 Equal Factors (10 pts each · 100 max / lot)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5">
                  {FACTORS.map((f, i) => (
                    <div key={f.key} className="flex items-center justify-between py-1.5 atlas-rule-b text-xs sm:text-sm">
                      <span>{i + 1}. {f.label}</span>
                      <span className="font-mono-tabular text-xs font-semibold text-[#1E4D6B] dark:text-[#7BB4D6]">/ 10</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-2.5">
                  Commissions
                </h3>
                <p>
                  Choose who the table is bidding for. In Classic all ten factors count. Any other client counts three,
                  scaled to the same 100 per lot. Only Classic auctions enter the online leaderboard.
                </p>
                <ul className="mt-2.5 space-y-1">
                  {COMMISSION_IDS.filter((id) => id !== 'classic').map((id) => (
                    <li key={id}>
                      <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{COMMISSIONS[id].label}:</strong>{' '}
                      {COMMISSIONS[id].factors.map((f) => f.shortLabel).join(', ')}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-2.5">
                  Hidden Information (online)
                </h3>
                <p>The host can switch on either or both in the room settings.</p>
                <ul className="mt-2.5 space-y-1">
                  <li>
                    <strong className="text-[#1F2922] dark:text-[#EAE3D2]">Sealed lots:</strong> one lot in six has no
                    turns. Everyone names a secret maximum within 10 seconds. The highest wins and pays $10 more than the
                    next one, never more than its own. The first envelope in wins a tie.
                  </li>
                  <li>
                    <strong className="text-[#1F2922] dark:text-[#EAE3D2]">Field notes:</strong> each player privately
                    sees one factor score per lot. Classic commission only, because elsewhere one factor gives most of
                    the score away.
                  </li>
                </ul>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-2.5">
                  Daily Meridian
                </h3>
                <p>
                  One shared set of lots per UTC day: win three of them against three bots. Set one secret maximum per
                  lot. The highest wins and pays $10 more than the next one, never more than its own. Ties go to you.
                  Your first result of the day counts, and playing on consecutive days builds a streak.
                </p>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] mb-3">
                  Keyboard Shortcuts
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#2E5A3E] dark:text-[#6EC292]">Enter / B</span>
                    <p className="text-[#66614F] dark:text-[#8A96A3] mt-0.5">Place bid or push</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#B84A35] dark:text-[#E5836B]">P</span>
                    <p className="text-[#66614F] dark:text-[#8A96A3] mt-0.5">Pass, or take it</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#1E4D6B] dark:text-[#7BB4D6]">1–4</span>
                    <p className="text-[#66614F] dark:text-[#8A96A3] mt-0.5">Instant +$10..$100</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Z</span>
                    <p className="text-[#66614F] dark:text-[#8A96A3] mt-0.5">Undo (local only)</p>
                  </div>
                </div>
              </section>
            </div>

            <div className="mt-7 flex justify-end pt-4 atlas-rule-t">
              <AtlasButton variant="forest" onClick={onClose}>
                Back to Atlas
              </AtlasButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
