import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}

/** A native dialog: the browser keeps the focus inside, closes it on Esc and gives the focus back afterwards. */
export function Modal({ open, ...rest }: ModalProps) {
  return <AnimatePresence>{open && <Dialog {...rest} />}</AnimatePresence>;
}

function Dialog({ onClose, label, className = 'max-w-2xl p-6 sm:p-8', children }: Omit<ModalProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const isPresent = useIsPresent();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus(); // or the browser picks the first button, which is Close
    return () => dialog.close();
  }, []);
  return (
    <motion.dialog
      ref={ref}
      aria-label={label}
      data-closing={isPresent ? undefined : ''}
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.14 } }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onCancel={(e) => {
        e.preventDefault(); // so the exit animation can play
        onClose();
      }}
      onClose={() => ref.current && !ref.current.open && onClose()} // closed by the browser itself
      className={`atlas-plate m-auto max-h-[88dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded-xl text-left whitespace-normal backdrop:bg-[#1F2922]/55 dark:backdrop:bg-black/70 ${className}`}
    >
      {children}
    </motion.dialog>
  );
}
