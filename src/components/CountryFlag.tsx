import { useSyncExternalStore, type ComponentType, type SVGProps } from 'react';
import { getCountryIsoCode } from '../data/countryCodes';

interface CountryFlagProps {
  country: string;
  isoCode?: string;
  className?: string;
  preserveAspectRatio?: string;
  /** What a screen reader says. The default names the country, which a quiz must not. */
  label?: string;
}

type FlagMap = Record<string, ComponentType<SVGProps<SVGSVGElement>>>;

let flags: FlagMap | null = null;
let loading = false;
const listeners = new Set<() => void>();

/** The drawings of all flags weigh as much as the rest of the game, so they follow the first screen, which has none. */
export function loadFlags(): void {
  if (flags || loading) return;
  loading = true;
  import('country-flag-icons/react/3x2').then(
    (icons) => {
      flags = icons as unknown as FlagMap;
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

/**
 * Renders a crisp inline SVG flag straight from bundled country-flag-icons
 * with zero external network dependency.
 */
export function CountryFlag({
  country,
  isoCode,
  className = 'w-6 h-4 rounded-[2px]',
  preserveAspectRatio = 'xMidYMid slice',
  label = `${country} flag`,
}: CountryFlagProps) {
  const code = (isoCode || getCountryIsoCode(country) || '').toUpperCase();
  const icons = useSyncExternalStore(subscribe, () => flags);
  const FlagComponent = code ? icons?.[code] : undefined;

  if (!FlagComponent) {
    // Holds the place until the flags arrive, so nothing jumps
    return icons ? null : <span aria-hidden="true" className={`inline-block ${className}`} />;
  }

  return (
    <FlagComponent
      className={className}
      preserveAspectRatio={preserveAspectRatio}
      aria-label={label}
    />
  );
}
