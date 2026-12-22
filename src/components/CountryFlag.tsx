import * as FlagIcons from 'country-flag-icons/react/3x2';
import type { ComponentType, SVGProps } from 'react';
import { getCountryIsoCode } from '../data/countryCodes';

interface CountryFlagProps {
  country: string;
  isoCode?: string;
  className?: string;
  preserveAspectRatio?: string;
  /** What a screen reader says. The default names the country, which a quiz must not. */
  label?: string;
}

const FLAG_MAP = FlagIcons as unknown as Record<string, ComponentType<SVGProps<SVGSVGElement>>>;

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
  const FlagComponent = code ? FLAG_MAP[code] : undefined;

  if (!FlagComponent) {
    return null;
  }

  return (
    <FlagComponent
      className={className}
      preserveAspectRatio={preserveAspectRatio}
      aria-label={label}
    />
  );
}
