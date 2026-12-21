import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { FACTORS } from '../types/game';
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2922]/55 p-4"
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
                <h2 className="font-display-soft text-2xl font-bold text-[#1F2922]">
                  Atlas Field Guide & Rules
                </h2>
                <p className="mt-1 text-sm text-[#434B3E]">
                  Play either {CITY_STATS.total} world cities or {COUNTRY_STATS.total} sovereign countries around one laptop.
                </p>
              </div>
              <AtlasButton
                variant="ghost"
                size="sm"
                onClick={onClose}
                aria-label="Close rules"
                className="h-9 w-9 px-0 shrink-0"
              >
                <X className="h-4 w-4" />
              </AtlasButton>
            </div>

            <div className="mt-6 space-y-6 text-sm text-[#434B3E] leading-relaxed">
              <section>
                <h3 className="font-display text-base font-bold text-[#1F2922] mb-2.5">
                  How the Auction Plays
                </h3>
                <ul className="space-y-2 list-disc pl-5 marker:text-[#B84A35]">
                  <li>
                    Toggle between <strong className="text-[#2E5A3E]">Cities</strong> ({CITY_STATS.total} world cities) and{' '}
                    <strong className="text-[#1E4D6B]">Countries</strong> ({COUNTRY_STATS.total} nations) before opening the floor.
                  </li>
                  <li>
                    Every player starts with <strong className="font-mono-tabular text-[#1F2922]">$1,000</strong> and must claim exactly{' '}
                    <strong className="font-mono-tabular text-[#1F2922]">6</strong> locations. Unspent cash holds zero final score value.
                  </li>
                  <li>
                    Opening bids start at <strong className="font-mono-tabular text-[#1F2922]">$10</strong> with{' '}
                    <strong className="font-mono-tabular text-[#1F2922]">$10</strong> minimum raises. Press the gavel button to run the live{' '}
                    <em>“1, 2, 3 — Sold!”</em> countdown.
                  </li>
                  <li>
                    If everyone passes on a lot, it is stamped unsold and a replacement postcard is drawn.
                  </li>
                  <li>
                    When only one eligible player remains, their final slots auto-pick one by one for{' '}
                    <strong className="font-mono-tabular text-[#2E5A3E]">$0</strong>.
                  </li>
                  <li>
                    During the reveal ceremony, each location lights up on the world map with its pre-calculated expected fair bid in brackets{' '}
                    <strong className="font-mono-tabular text-[#B84A35]">($est.)</strong> right beside the actual amount paid.
                  </li>
                </ul>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] mb-3">
                  10 Equal Factors (50 pts each · 500 max / lot · 3,000 max / team)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5">
                  {FACTORS.map((f, i) => (
                    <div key={f.key} className="flex items-center justify-between py-1.5 atlas-rule-b text-xs sm:text-sm">
                      <span>{i + 1}. {f.label}</span>
                      <span className="font-mono-tabular text-xs font-semibold text-[#1E4D6B]">/ 50</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="pt-5 atlas-rule-t">
                <h3 className="font-display text-base font-bold text-[#1F2922] mb-3">
                  Keyboard Shortcuts
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#2E5A3E]">Enter / B</span>
                    <p className="text-[#66614F] mt-0.5">Place bid</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#B84A35]">P</span>
                    <p className="text-[#66614F] mt-0.5">Pass lot</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#1E4D6B]">1–4</span>
                    <p className="text-[#66614F] mt-0.5">+$10 / +$20 / +$50 / +$100</p>
                  </div>
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#1F2922]">Z</span>
                    <p className="text-[#66614F] mt-0.5">Undo last call</p>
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
