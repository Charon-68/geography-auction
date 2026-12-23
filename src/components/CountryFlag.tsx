import { useSyncExternalStore } from 'react';
import { getCountryIsoCode } from '../data/countryCodes';

interface CountryFlagProps {
  country: string;
  isoCode?: string;
  /** The box to fit the flag into. Flags have different shapes, so give the box no border of its own. */
  className?: string;
  /** Fills the whole box and crops the flag, for a background. */
  isBackdrop?: boolean;
  /** What a screen reader says. The default names the country, which a quiz must not. */
  label?: string;
}

let flags: Record<string, string> | null = null;
let loading = false;
const listeners = new Set<() => void>();

/** The flags weigh as much as the rest of the game, so they follow the first screen, which has none. */
export function loadFlags(): void {
  if (flags || loading) return;
  loading = true;
  import('../data/flagImages').then(
    (module) => {
      flags = module.FLAG_IMAGES;
      listeners.forEach((notify) => notify());
    },
    () => {
      loading = false; // tried again by the next flag to appear
    }
  );
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  loadFlags();
  return () => listeners.delete(notify);
}

/** A country's real flag in its real shape: Switzerland is square, Qatar is long, Nepal is two triangles. */
export function CountryFlag({ country, isoCode, className = 'w-6 h-4', isBackdrop = false, label = `${country} flag` }: CountryFlagProps) {
  const code = (isoCode || getCountryIsoCode(country) || '').toUpperCase();
  const images = useSyncExternalStore(subscribe, () => flags);
  const src = code ? images?.[code] : undefined;

  if (!src) {
    // Holds the place until the flags arrive, so nothing jumps
    return images ? null : <span aria-hidden="true" className={`inline-block ${className}`} />;
  }
  return <img src={src} alt={label} draggable={false} className={`${isBackdrop ? 'object-cover' : 'atlas-flag object-contain'} ${className}`} />;
}
