import { useState } from 'react';
import { X } from 'lucide-react';
import { setSingleKeys, singleKeysOn } from '../utils/shortcuts';
import { AtlasButton } from './AtlasControls';
import { Modal } from './Modal';

const GROUPS: { title: string; keys: [keys: string, action: string][] }[] = [
  {
    title: 'Everywhere',
    keys: [
      ['Esc', 'Close, or go back'],
      ['Enter', 'Press the main button'],
      ['← →', 'Switch tabs and options'],
      ['R', 'Rules (H works too)'],
      ['L', 'Leaderboard and account'],
      ['M', 'Sound on or off'],
      ['V', 'Music, voice and vibration'],
      ['T', 'Light or dark'],
      ['N', 'Play again'],
      ['?', 'This list'],
    ],
  },
  {
    title: 'Reveal',
    keys: [
      ['Space', 'Next score'],
      ['A', 'Play on its own, or pause'],
    ],
  },
  {
    title: 'Auctionle, Hot Potato and Daily',
    keys: [
      ['1 – 4', 'Quick amounts'],
      ['C', 'Type your own amount'],
      ['+ −', 'Daily: $10 more or less'],
      ['Enter', 'Bid or push'],
      ['P', 'Pass, or take it'],
      ['Z', 'Undo (Pass & Play)'],
    ],
  },
  {
    title: 'Squadle club',
    keys: [
      ['1 – 3', 'Sign somebody, or choose a plan'],
      ['Space', 'Skip ahead to the next decision'],
      ['↑ ↓', 'Higher, or lower'],
    ],
  },
  {
    title: 'TV mode',
    keys: [['F', 'Full screen']],
  },
  {
    title: 'Crew',
    keys: [
      ['1 – 3', 'Open today\u2019s games'],
      ['P', 'Paste my result'],
    ],
  },
  {
    title: 'Hangout and tier list',
    keys: [
      ['P', 'Paste my result'],
      ['W', 'Spin for a game'],
      ['Z', 'Tier list: undo'],
      ['← → ↑ ↓', 'Tier list: move the chosen game'],
    ],
  },
  {
    title: 'Mapple',
    keys: [
      ['A – Z', 'Just type the country'],
      ['1 – 4', 'Pick an answer'],
      ['1 – 6', 'Order it: choose a gap'],
      ['← ↑ ↓ →', 'Move the pointer on the map'],
      ['Enter', 'Choose, or next question'],
      ['S', 'Skip (Tab, then Enter, while typing)'],
      ['+ − 0', 'Zoom in, out, whole map'],
    ],
  },
  {
    title: 'Mapple: Learn',
    keys: [
      ['F', 'Find a country'],
      ['P', 'Practise places'],
      ['G', 'Practise flags'],
      ['Space', 'Show the answer, or pause the tour'],
      ['1  2', 'Not yet, I knew it'],
      ['S', 'Say the name'],
      ['← →', 'Tour: back and next'],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [isOn, setIsOn] = useState(singleKeysOn);
  return (
    <Modal open={open} onClose={onClose} label="Keyboard shortcuts">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Keyboard shortcuts</h2>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      <div className="mt-5 gap-x-10 sm:columns-2">
        {GROUPS.map(({ title, keys }) => (
          <section key={title} className="mb-6 break-inside-avoid">
            <h3 className="font-display text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">{title}</h3>
            <dl className="mt-2">
              {keys.map(([key, action]) => (
                <div key={key} className="flex items-center justify-between gap-4 py-1.5 text-sm text-[#434B3E] dark:text-[#B8B09E]">
                  <dt className="order-2 shrink-0">
                    <kbd className="rounded-md border-[1.5px] border-[#1F2922]/55 bg-[#FCF8EE] px-2 py-0.5 font-mono-tabular text-xs font-bold whitespace-nowrap text-[#1F2922] shadow-[0_2px_0_rgba(31,41,34,0.35)] dark:border-[#39485A] dark:bg-[#1C2733] dark:text-[#EAE3D2] dark:shadow-[0_2px_0_rgba(0,0,0,0.6)]">
                      {key}
                    </kbd>
                  </dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-3 pt-5 text-sm font-semibold text-[#1F2922] atlas-rule-t dark:text-[#EAE3D2]">
        <input
          type="checkbox"
          checked={isOn}
          onChange={(e) => {
            setIsOn(e.target.checked);
            setSingleKeys(e.target.checked);
          }}
          className="h-5 w-5 accent-[#2E5A3E] dark:accent-[#D9A744]"
        />
        Use letter, number and symbol keys
      </label>
    </Modal>
  );
}
