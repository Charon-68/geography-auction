import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const EMBLEM_SRC = '/src/assets/images/meridian_retro_emblem_1797864445457.jpg';

interface MeridianMarkProps {
  size?: number;
  accent?: string;
  className?: string;
}

/**
 * Vintage photographic medallion emblem featuring an antique globe and brass compass.
 */
export function MeridianMark({
  size = 32,
  accent = '#1F2922',
  className = '',
}: MeridianMarkProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden rounded-full border-[1.5px] bg-[#E8DCC2] dark:bg-[#1C2733] shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: accent,
        boxShadow: size >= 64 ? '4px 5px 0 rgba(0, 0, 0, 0.25)' : '1px 1.5px 0 rgba(0, 0, 0, 0.28)',
      }}
    >
      {!failed ? (
        <img
          src={EMBLEM_SRC}
          alt="Meridian vintage globe and compass"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover scale-105 atlas-photo-print"
        />
      ) : (
        <span aria-hidden="true" style={{ fontSize: size * 0.52, lineHeight: 1 }}>
          🧭
        </span>
      )}
    </span>
  );
}

interface LogoSplashProps {
  onDone: () => void;
}

export function LogoSplash({ onDone }: LogoSplashProps) {
  const [visible, setVisible] = useState(true);
  const handleDismiss = () => setVisible(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 1250);
    window.addEventListener('keydown', handleDismiss);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleDismiss);
    };
  }, []);

  return (
    <AnimatePresence onExitComplete={onDone}>
      {visible && (
        <motion.div
          key="meridian-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          onClick={handleDismiss}
          role="button"
          tabIndex={0}
          aria-label="Enter Meridian"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F2E9D5] dark:bg-[#0E141B] p-6 cursor-pointer select-none"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-8 border-[1.5px] border-[#383226]/50 dark:border-[#D9A744]/35 outline outline-1 outline-[#383226]/25 dark:outline-[#D9A744]/15 outline-offset-[-8px]"
          />

          <motion.div
            initial={{ scale: 0.84, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 230, damping: 20 }}
            className="rounded-full border-2 border-[#FAF4E6] dark:border-[#2E3B4A] p-1.5 bg-[#FAF4E6] dark:bg-[#161F29] shadow-[0_12px_30px_rgba(31,41,34,0.16)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
          >
            <MeridianMark size={168} accent="#1F2922" />
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
            className="font-display-soft mt-7 text-5xl sm:text-6xl font-bold tracking-tight text-[#1F2922] dark:text-[#EAE3D2]"
          >
            Meridian
          </motion.h1>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
