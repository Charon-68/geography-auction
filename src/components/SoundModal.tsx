import { X } from 'lucide-react';
import { audio, canVibrate, type SoundSettings } from '../utils/sound';
import { AtlasButton } from './AtlasControls';
import { Modal } from './Modal';

interface SoundModalProps {
  open: boolean;
  onClose: () => void;
  sound: SoundSettings;
  onChange: (sound: SoundSettings) => void;
}

const LABEL = 'text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]';
const ACCENT = 'accent-[#2E5A3E] dark:accent-[#D9A744]';

export function SoundModal({ open, onClose, sound, onChange }: SoundModalProps) {
  const slider = (key: 'musicVolume' | 'effects', label: string) => (
    <label className={`block ${LABEL}`}>
      <span className="flex justify-between gap-4">
        {label}
        <span className="font-mono-tabular text-[#66614F] dark:text-[#8A96A3]">{sound[key] === 0 ? 'Off' : `${Math.round(sound[key] * 100)}%`}</span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={sound[key]}
        aria-valuetext={`${Math.round(sound[key] * 100)}%`}
        onChange={(e) => {
          onChange({ ...sound, soundEnabled: true, [key]: Number(e.target.value) }); // moving a slider is asking to hear it
          if (key === 'effects') audio.playClick();
        }}
        className={`h-11 w-full ${ACCENT}`}
      />
    </label>
  );
  const toggle = (key: 'soundEnabled' | 'voiceEnabled' | 'haptics', label: string) => (
    <label className={`flex h-11 cursor-pointer items-center justify-between gap-4 ${LABEL}`}>
      {label}
      <input
        type="checkbox"
        checked={sound[key]}
        onChange={(e) => {
          onChange({ ...sound, [key]: e.target.checked });
          audio.playToggle(e.target.checked);
        }}
        className={`h-5 w-5 ${ACCENT}`}
      />
    </label>
  );

  return (
    <Modal open={open} onClose={onClose} label="Sound" className="max-w-sm p-6">
      <div className="flex items-start justify-between gap-4 pb-3">
        <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Sound</h2>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      {toggle('soundEnabled', 'All sound')}
      <div className="my-2 space-y-2 py-3 atlas-rule-t atlas-rule-b">
        {slider('musicVolume', 'Music')}
        {slider('effects', 'Effects')}
      </div>
      {toggle('voiceEnabled', 'Auctioneer voice')}
      {canVibrate() && toggle('haptics', 'Vibration')}
    </Modal>
  );
}
