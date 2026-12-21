import { type ButtonHTMLAttributes, type ReactNode, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { audio } from '../utils/sound';

/**
 * Hidden SVG filter definitions creating subtle curved glass edge displacement
 * inspired by iOS 26 Liquid Glass / Snell's Law lens optics.
 */
export function LiquidGlassDefs() {
  return (
    <svg className="pointer-events-none fixed h-0 w-0 opacity-0" aria-hidden="true">
      <defs>
        <filter id="liquid-glass-refract" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.018"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="softNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="softNoise"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  accent?: 'gold' | 'cyan' | 'neutral';
  interactive?: boolean;
}

/**
 * Refractive Liquid Glass container with cursor-reactive specular caustics
 * and curved multi-layer inner rim highlights. Uses crisp rgba optics so it stays
 * buttery smooth over the pitch-black Three.js starfield.
 */
export function GlassPanel({
  children,
  className = '',
  accent = 'neutral',
  interactive = true,
}: GlassPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ x: 50, y: 20, active: false });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setCoords({
      x: ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100,
      y: ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100,
      active: true,
    });
  };

  const accentGlow =
    accent === 'cyan'
      ? 'rgba(90, 200, 250, 0.22)'
      : accent === 'gold'
        ? 'rgba(212, 175, 55, 0.22)'
        : 'rgba(255, 255, 255, 0.14)';

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={() => setCoords((c) => ({ ...c, active: false }))}
      className={`liquid-glass-panel relative overflow-hidden rounded-2xl ${className}`}
      style={{
        ['--gx' as string]: `${coords.x}%`,
        ['--gy' as string]: `${coords.y}%`,
        ['--glow-color' as string]: accentGlow,
      }}
    >
      {/* Moving specular refraction sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: coords.active ? 1 : 0.35,
          background: `radial-gradient(420px circle at ${coords.x}% ${coords.y}%, ${accentGlow}, transparent 58%)`,
        }}
      />
      {/* Curved top-edge liquid meniscus highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

interface JellyButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'primary' | 'glass' | 'danger' | 'ghost' | 'cyan';
  size?: 'sm' | 'md' | 'lg';
  silent?: boolean;
}

/**
 * Squishy, spring-physics jelly button inspired by iOS 26 Liquid Glass:
 * asymmetrical squash-and-bulge on press while typography stays razor-sharp.
 */
export function JellyButton({
  children,
  variant = 'glass',
  size = 'md',
  className = '',
  disabled,
  silent = false,
  onClick,
  onMouseEnter,
  type = 'button',
  ...rest
}: JellyButtonProps) {
  const [pressed, setPressed] = useState(false);

  const sizeClass =
    size === 'sm'
      ? 'h-9 px-3.5 text-xs'
      : size === 'lg'
        ? 'h-12 px-6 text-sm'
        : 'h-11 px-4.5 text-sm';

  const variantClass =
    variant === 'primary'
      ? 'jelly-btn-gold text-[#07090F] font-semibold'
      : variant === 'cyan'
        ? 'jelly-btn-cyan text-[#040912] font-semibold'
        : variant === 'danger'
          ? 'jelly-btn-danger text-[#FFD8D6] font-medium'
          : variant === 'ghost'
            ? 'jelly-btn-ghost text-[#C7CDD8] hover:text-[#FFFFFF] font-medium'
            : 'jelly-btn-glass text-[#F5F2EB] font-medium';

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={
        disabled
          ? undefined
          : {
              scale: 1.03,
              y: -1,
              transition: { type: 'spring', stiffness: 460, damping: 18 },
            }
      }
      whileTap={
        disabled
          ? undefined
          : {
              scaleX: 1.065,
              scaleY: 0.90,
              y: 1,
              transition: { type: 'spring', stiffness: 700, damping: 16 },
            }
      }
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onMouseEnter={(e) => {
        if (!disabled && !silent) audio.playHover();
        onMouseEnter?.(e);
      }}
      onClick={(e) => {
        if (!disabled && !silent) audio.playClick();
        onClick?.(e);
      }}
      className={`relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl whitespace-nowrap shrink-0 select-none transition-[box-shadow,filter] disabled:opacity-40 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {/* Inner liquid specular dome sheen */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-1.5 top-[1px] h-[44%] rounded-t-[10px] bg-gradient-to-b from-white/30 to-transparent transition-opacity duration-150 ${
          pressed ? 'opacity-20' : 'opacity-80'
        }`}
      />
      {/* Crisp non-warping label layer */}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </motion.button>
  );
}

interface GlassSegmentedProps<T extends string> {
  options: { value: T; label: string; badge?: string }[];
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  accent?: 'gold' | 'cyan';
  className?: string;
}

/**
 * Spring-animated Liquid Glass segmented switch with sliding translucent thumb.
 */
export function GlassSegmented<T extends string>({
  options,
  value,
  onChange,
  layoutId = 'glass-seg-thumb',
  accent = 'gold',
  className = '',
}: GlassSegmentedProps<T>) {
  return (
    <div
      className={`inline-flex items-center gap-1 rounded-2xl bg-white/[0.06] p-1 border border-white/[0.12] shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => {
              if (!active) {
                audio.playToggle(opt.value === options[1]?.value);
                onChange(opt.value);
              }
            }}
            className={`relative flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              active
                ? accent === 'cyan'
                  ? 'text-[#04101A]'
                  : 'text-[#090C11]'
                : 'text-[#B4BECB] hover:text-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                className={`absolute inset-0 rounded-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_4px_14px_rgba(0,0,0,0.4)] ${
                  accent === 'cyan'
                    ? 'bg-gradient-to-b from-[#8CE0FF] to-[#46B8F2]'
                    : 'bg-gradient-to-b from-[#F2D574] to-[#C89D28]'
                }`}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
            {opt.badge && (
              <span
                className={`relative z-10 font-mono-tabular text-[11px] ${
                  active ? 'opacity-75' : 'text-[#7F8A9C]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
