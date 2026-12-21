import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { FACTORS } from '../types/game';
import { GlassPanel, JellyButton } from './LiquidGlass';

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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <GlassPanel className="max-h-[88vh] overflow-y-auto p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4 pb-6 hairline-b">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                    Meridian Rules & Scoring
                  </h2>
                  <p className="mt-1 text-sm text-[#98A2B3]">
                    Play either 778 World Cities or 195 Sovereign Countries on one laptop.
                  </p>
                </div>
                <JellyButton
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                  aria-label="Close rules"
                  className="h-9 w-9 px-0 shrink-0"
                >
                  <X className="h-4 w-4" />
                </JellyButton>
              </div>

              <div className="mt-6 space-y-6 text-sm text-[#C7CDD8] leading-relaxed">
                <section>
                  <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">Auction Format</h3>
                  <ul className="space-y-2 text-[#98A2B3]">
                    <li>Toggle between <span className="text-[#D4AF37] font-medium">Cities</span> (778 cities) and <span className="text-[#5AC8FA] font-medium">Countries</span> (195 sovereign nations) before starting.</li>
                    <li>Every player starts with <span className="font-mono-tabular text-white">$1,000</span> and acquires exactly <span className="font-mono-tabular text-white">6</span> lots.</li>
                    <li>Bidding opens at <span className="font-mono-tabular text-white">$10</span> with <span className="font-mono-tabular text-white">$10</span> minimum increments. Hit <span className="text-[#D4AF37]">Call Hammer</span> or let everyone pass to run the dramatic <em>“1, 2, 3 — Sold!”</em> gavel countdown.</li>
                    <li>Passing all bids discards the lot and draws a replacement. Only the name and flag show until the reveal ceremony.</li>
                    <li>When only one eligible player remains, their remaining slots auto-pick dramatically one by one for <span className="font-mono-tabular text-[#3BA682]">$0</span>.</li>
                    <li>During the reveal ceremony, each revealed score shows its pre-calculated expected fair bid in brackets <span className="font-mono-tabular text-[#D4AF37]">($XXX)</span> next to what you actually paid.</li>
                  </ul>
                </section>

                <section className="pt-5 hairline-t">
                  <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">
                    10 Equal Factors (50 pts each · 500 max / lot · 3,000 max / team)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-[#98A2B3]">
                    {FACTORS.map((f, i) => (
                      <div key={f.key} className="flex items-center justify-between py-1 hairline-b">
                        <span>{i + 1}. {f.label}</span>
                        <span className="font-mono-tabular text-xs text-[#D4AF37]">/ 50</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="pt-5 hairline-t">
                  <h3 className="text-sm font-semibold text-[#F5F2EB] mb-3">Keyboard Shortcuts</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="font-mono-tabular text-[#D4AF37] font-medium">Enter / B</span>
                      <p className="text-[#98A2B3] mt-0.5">Place current bid</p>
                    </div>
                    <div>
                      <span className="font-mono-tabular text-[#D4AF37] font-medium">P</span>
                      <p className="text-[#98A2B3] mt-0.5">Pass on lot</p>
                    </div>
                    <div>
                      <span className="font-mono-tabular text-[#D4AF37] font-medium">1–4</span>
                      <p className="text-[#98A2B3] mt-0.5">+$10 / +$20 / +$50 / +$100</p>
                    </div>
                    <div>
                      <span className="font-mono-tabular text-[#D4AF37] font-medium">Z</span>
                      <p className="text-[#98A2B3] mt-0.5">Undo last action</p>
                    </div>
                  </div>
                </section>
              </div>

              <div className="mt-8 flex justify-end">
                <JellyButton variant="primary" onClick={onClose}>
                  Got It
                </JellyButton>
              </div>
            </GlassPanel>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
