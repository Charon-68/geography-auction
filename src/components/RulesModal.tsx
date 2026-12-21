import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { FACTORS } from '../types/game';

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
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090C11]/85 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-[#11161F] p-6 sm:p-8 hairline-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-6 hairline-b">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                  Auction Rules & Scoring
                </h2>
                <p className="mt-1 text-sm text-[#98A2B3]">
                  Everything needed to run a fair, suspenseful room auction on one laptop.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close rules"
                className="flex h-9 w-9 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#F5F2EB]/8 hover:text-[#F5F2EB] transition-colors shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 space-y-7 text-sm text-[#C7CDD8] leading-relaxed">
              <section>
                <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">Auction Format</h3>
                <ul className="space-y-2 text-[#98A2B3]">
                  <li>Every player starts with <span className="font-mono-tabular text-[#F5F2EB]">$1,000</span> and must finish with exactly <span className="font-mono-tabular text-[#F5F2EB]">6</span> cities.</li>
                  <li>Cities are revealed one by one showing only their name and country — scores and tiers stay hidden until the finale.</li>
                  <li>Bidding opens at <span className="font-mono-tabular text-[#F5F2EB]">$10</span> with <span className="font-mono-tabular text-[#F5F2EB]">$10</span> minimum increments. Custom amounts up to your remaining balance are allowed.</li>
                  <li>Round 1 starts with a random player. Every subsequent round opens with the previous auction winner (passing clockwise if they already own 6 cities).</li>
                  <li>Once you pass on the active city, you sit out that lot. If everyone passes with zero bids, the city is discarded and a replacement is drawn.</li>
                  <li>When only one eligible player remains below 6 cities, they automatically receive their remaining cities for <span className="font-mono-tabular text-[#3BA682]">$0</span>.</li>
                  <li>If all remaining eligible players drop below $10, remaining cities are auto-assigned free to prevent a stalemate.</li>
                  <li>Unspent cash has <span className="text-[#F5F2EB]">no final scoring value</span>. No bidding timer.</li>
                </ul>
              </section>

              <section className="pt-5 hairline-t">
                <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">
                  10 Equal Scoring Factors (50 pts each · 500 max / city)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-[#98A2B3]">
                  {FACTORS.map((f, i) => (
                    <div key={f.key} className="flex items-center justify-between py-1 hairline-b">
                      <span>{i + 1}. {f.label}</span>
                      <span className="font-mono-tabular text-xs text-[#D4AF37]">/ 50</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-[#98A2B3]">
                  Team maximum: <span className="font-mono-tabular text-[#F5F2EB]">3,000 points</span> across 6 cities.
                </p>
              </section>

              <section className="pt-5 hairline-t">
                <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">Keyboard Shortcuts (During Bidding)</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="py-2">
                    <span className="font-mono-tabular text-[#D4AF37] font-medium">Enter / B</span>
                    <p className="text-[#98A2B3] mt-0.5">Place current bid</p>
                  </div>
                  <div className="py-2">
                    <span className="font-mono-tabular text-[#D4AF37] font-medium">P</span>
                    <p className="text-[#98A2B3] mt-0.5">Pass on city</p>
                  </div>
                  <div className="py-2">
                    <span className="font-mono-tabular text-[#D4AF37] font-medium">1–4</span>
                    <p className="text-[#98A2B3] mt-0.5">+$10 / +$20 / +$50 / +$100</p>
                  </div>
                  <div className="py-2">
                    <span className="font-mono-tabular text-[#D4AF37] font-medium">Z</span>
                    <p className="text-[#98A2B3] mt-0.5">Undo last action</p>
                  </div>
                </div>
              </section>
            </div>

            <div className="mt-8 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors"
              >
                Got It
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
