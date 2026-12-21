import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface MeridianMarkProps {
  size?: number;
  accent?: string;
  className?: string;
}

/**
 * Bespoke geometric Meridian emblem: precision meridian globe rings
 * bisected by a crystalline compass diamond.
 */
export function MeridianMark({
  size = 32,
  accent = '#D4AF37',
  className = '',
}: MeridianMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="meridianRingGrad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="0.55" stopColor={accent} />
          <stop offset="1" stopColor={accent} stopOpacity="0.35" />
        </linearGradient>
      </defs>
      {/* Outer planetary ring */}
      <circle cx="32" cy="32" r="24" stroke="url(#meridianRingGrad)" strokeWidth="2" />
      {/* Tilted elliptical orbit */}
      <ellipse
        cx="32"
        cy="32"
        rx="29"
        ry="10.5"
        transform="rotate(-24 32 32)"
        stroke={accent}
        strokeOpacity="0.72"
        strokeWidth="1.5"
      />
      {/* Longitude meridian arc */}
      <ellipse
        cx="32"
        cy="32"
        rx="10"
        ry="24"
        stroke="rgba(245,242,235,0.45)"
        strokeWidth="1.25"
      />
      {/* Center compass diamond */}
      <path
        d="M32 16L37.5 32L32 48L26.5 32L32 16Z"
        fill="url(#meridianRingGrad)"
      />
      <circle cx="32" cy="32" r="2.6" fill="#05070B" />
    </svg>
  );
}

interface LogoSplashProps {
  onDone: () => void;
}

export function LogoSplash({ onDone }: LogoSplashProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 1550);
    return () => window.clearTimeout(timer);
  }, []);

  const handleDismiss = () => setVisible(false);

  return (
    <AnimatePresence onExitComplete={onDone}>
      {visible && (
        <motion.div
          key="meridian-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
          onClick={handleDismiss}
          role="button"
          tabIndex={0}
          onKeyDown={handleDismiss}
          aria-label="Enter Meridian"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black cursor-pointer select-none"
        >
          <motion.div
            initial={{ scale: 0.68, opacity: 0, rotate: -18 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 18 }}
            className="relative"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 14, ease: 'linear', repeat: Infinity }}
              className="absolute -inset-6 rounded-full border border-[#D4AF37]/20"
            />
            <MeridianMark size={92} accent="#D4AF37" />
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18, letterSpacing: '0.32em' }}
            animate={{ opacity: 1, y: 0, letterSpacing: '0.18em' }}
            transition={{ delay: 0.25, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="font-display mt-8 text-4xl sm:text-5xl font-semibold text-[#F5F2EB] uppercase"
          >
            Meridian
          </motion.h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.7 }}
            transition={{ delay: 0.65, duration: 0.45 }}
            className="mt-3 text-xs tracking-[0.26em] text-[#98A2B3] uppercase"
          >
            World Auction Arena
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
