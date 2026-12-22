import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { audio } from '../utils/sound';

export type AtlasButtonVariant =
  | 'forest'
  | 'ocean'
  | 'mustard'
  | 'terracotta'
  | 'paper'
  | 'ghost';

interface AtlasButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AtlasButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  silent?: boolean;
  children: ReactNode;
}

/** Tactile offset-shadow press button crafted like a wooden board-game token / ink stamp. */
export function AtlasButton({
  variant = 'forest',
  size = 'md',
  silent = false,
  className = '',
  onClick,
  children,
  disabled,
  type = 'button',
  ...rest
}: AtlasButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'h-9 px-3.5 text-xs'
      : size === 'lg'
        ? 'h-12 px-6 text-sm'
        : 'h-10 px-4 text-sm';

  const variantClass =
    variant === 'forest'
      ? 'atlas-btn-forest'
      : variant === 'ocean'
        ? 'atlas-btn-ocean'
        : variant === 'mustard'
          ? 'atlas-btn-mustard'
          : variant === 'terracotta'
            ? 'atlas-btn-terracotta'
            : variant === 'paper'
              ? 'atlas-btn-paper'
              : 'atlas-btn-ghost';

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={(e) => {
        if (!silent && !disabled) {
          audio.playClick();
        }
        onClick?.(e);
      }}
      className={`atlas-btn ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: string;
}

interface AtlasSegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  accent?: 'forest' | 'ocean' | 'mustard';
  className?: string;
}

/** Crisp tactile tab rail for switching modes (Cities / Countries) or results views. */
export function AtlasSegmented<T extends string>({
  value,
  onChange,
  options,
  accent = 'forest',
  className = '',
}: AtlasSegmentedProps<T>) {
  const activeBg =
    accent === 'ocean'
      ? 'bg-[#1E4D6B] dark:bg-[#2B6E96] text-[#FAF4E6]'
      : accent === 'mustard'
        ? 'bg-[#D9A438] text-[#161F29]'
        : 'bg-[#2E5A3E] dark:bg-[#3E7C58] text-[#FAF4E6]';

  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-1 rounded-xl border-[1.5px] border-[#1F2922] dark:border-[#324152] bg-[#E8DCC2] dark:bg-[#0B1117] p-1 shadow-[2px_2px_0_rgba(31,41,34,0.18)] dark:shadow-[2px_2px_0_rgba(0,0,0,0.45)] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onKeyDown={(e) => {
              const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!step) return;
              e.preventDefault();
              const at = (options.indexOf(opt) + step + options.length) % options.length;
              onChange(options[at].value);
              (e.currentTarget.parentElement?.children[at] as HTMLElement | undefined)?.focus();
            }}
            onClick={() => {
              if (!active) {
                audio.playToggle(true);
                onChange(opt.value);
              }
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              active
                ? `${activeBg} border border-[#1F2922]/40 dark:border-white/15`
                : 'text-[#434B3E] dark:text-[#9CA8B5] hover:text-[#1F2922] dark:hover:text-[#EAE3D2] hover:bg-[#FAF4E6]/60 dark:hover:bg-[#1C2733]/80'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count && (
              <span
                className={`font-mono-tabular text-xs font-medium ${
                  active ? '' : 'text-[#66614F] dark:text-[#788593]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Custom illustrated cartographic compass rose (used selectively as an atlas detail). */
export function CompassRoseIcon({
  size = 48,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="40" cy="40" r="32" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.45" />
      <circle cx="40" cy="40" r="26" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.3" strokeDasharray="2 3" />
      {/* Intercardinal needles */}
      <path d="M40 40L24 24L35 37L40 40Z" fill="currentColor" fillOpacity="0.35" />
      <path d="M40 40L56 24L43 35L40 40Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M40 40L56 56L45 43L40 40Z" fill="currentColor" fillOpacity="0.35" />
      <path d="M40 40L24 56L37 45L40 40Z" fill="currentColor" fillOpacity="0.22" />
      {/* Cardinal 4-point star */}
      <path d="M40 9L45 35L40 40V9Z" fill="#B84A35" />
      <path d="M40 9L35 35L40 40V9Z" fill="#1F2922" />
      <path d="M40 71L45 45L40 40V71Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1" />
      <path d="M40 71L35 45L40 40V71Z" fill="currentColor" fillOpacity="0.7" />
      <path d="M71 40L45 35L40 40H71Z" fill="currentColor" fillOpacity="0.7" />
      <path d="M71 40L45 45L40 40H71Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1" />
      <path d="M9 40L35 35L40 40H9Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1" />
      <path d="M9 40L35 45L40 40H9Z" fill="currentColor" fillOpacity="0.7" />
      <circle cx="40" cy="40" r="3" fill="#FAF4E6" stroke="#1F2922" strokeWidth="1.2" />
      <text x="40" y="6.5" textAnchor="middle" fill="#B84A35" fontSize="6.5" fontWeight="700" fontFamily="Fraunces, serif">
        N
      </text>
    </svg>
  );
}

/** Hand-crafted gavel illustration for auction headers & call controls. */
export function BrassGavelIcon({
  size = 18,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11.5 4.5L15.5 8.5L10.5 13.5L6.5 9.5L11.5 4.5Z"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M13 11L20 18" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M3 19.5H13.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
