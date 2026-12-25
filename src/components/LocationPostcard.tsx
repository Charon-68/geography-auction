import { useEffect, useState, type ReactNode } from 'react';
import { CountryFlag } from './CountryFlag';
import { fetchLocationPhoto, formatCoords, type LocationPhotoData, type PhotoKind } from '../utils/locationPhoto';

interface LocationPostcardProps {
  name: string;
  country: string;
  region?: string;
  isoCode?: string;
  kind?: PhotoKind;
  aspectClass?: string;
  showCaption?: boolean;
  /** Overlay primary title & region directly onto the dimmed flag/photo plate to avoid redundant labels below. */
  overlayTitle?: boolean;
  /** For a card that shares its row with others: a smaller name. */
  isSmall?: boolean;
  /** Optional status line rendered cleanly above the overlaid location title (e.g. "1 — Going once!"). */
  overlayEyebrow?: ReactNode;
  /** Optional slot for stamp/step overlays anchored over the card. */
  children?: ReactNode;
  className?: string;
}

/**
 * Displays authentic real-world Wikimedia Commons photography when available,
 * or falls back seamlessly to the country's real flag softly dimmed in the background.
 * When `overlayTitle` is true, renders the location name and continent/country directly
 * onto the plate so zero redundant text repeats below the tile.
 */
export function LocationPostcard({
  name,
  country,
  region,
  isoCode,
  kind = 'city',
  aspectClass = 'aspect-[16/10]',
  showCaption = true,
  overlayTitle = false,
  isSmall = false,
  overlayEyebrow,
  children,
  className = '',
}: LocationPostcardProps) {
  const [photo, setPhoto] = useState<LocationPhotoData | null>(null);
  /** The flag stays until the whole photo is here, so there is never an empty frame. */
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoaded(false);
    setPhoto(null);

    fetchLocationPhoto(name, country, kind, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setPhoto(data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPhoto(null);
        }
      });

    return () => controller.abort();
  }, [name, country, kind]);

  const coordsText = formatCoords(photo?.lat, photo?.lon);
  const hasUsablePhoto = isLoaded && photo !== null;
  /** People are photographed upright: they stand in front of their flag, with the name beside them instead of across the face. */
  const isPortrait = kind === 'footballer';
  const subLabel = kind === 'country' ? region || '' : [country, region].filter(Boolean).join(' · ');

  return (
    <figure className={`atlas-postcard-frame rounded-md p-2 sm:p-2.5 ${className}`}>
      <div
        className={`relative w-full overflow-hidden rounded-[3px] border border-[#383226]/45 dark:border-[#2E3B4A] bg-[#2A332C] dark:bg-[#0D1926] ${aspectClass}`}
      >
        {/* Country Flag softly dimmed in the background */}
        <div className="absolute inset-0 overflow-hidden bg-[#1F2922] dark:bg-[#0E141B]">
          <CountryFlag
            country={country}
            isoCode={isoCode}
            className="h-full w-full scale-105 opacity-72"
            isBackdrop
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#1F2922]/36 dark:bg-[#0E141B]/42" />
        </div>
        {photo?.url && (
          <div key={photo.url} className={`absolute inset-0 transition-opacity duration-300 ${isLoaded ? '' : 'opacity-0'}`}>
            <img
              src={photo.url}
              alt={`${name}${kind === 'city' ? `, ${country}` : ''}`}
              referrerPolicy="no-referrer"
              onLoad={() => setIsLoaded(true)}
              onError={() => setPhoto(null)}
              className={isPortrait ? 'atlas-portrait atlas-photo-print' : 'h-full w-full object-cover atlas-photo-print'}
            />
            {!isPortrait && <div aria-hidden="true" className="pointer-events-none absolute inset-0 atlas-photo-grain" />}
          </div>
        )}

        {/* Measured contrast scrim so overlaid typography is always razor-sharp */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${
            overlayTitle
              ? hasUsablePhoto
                ? 'bg-gradient-to-t from-[#161D18]/88 via-[#161D18]/32 to-[#161D18]/18'
                : 'bg-gradient-to-t from-[#161D18]/82 via-[#161D18]/42 to-[#161D18]/28'
              : 'bg-gradient-to-t from-[#161D18]/35 via-transparent to-transparent'
          }`}
        />

        {/* Small corner flag postage stamp ONLY when real photo is showing (avoids duplicating full-bleed flag) */}
        {hasUsablePhoto && !isPortrait && (
          <div
            className="absolute right-2.5 top-2.5 rounded-[2px] border border-[#FAF4E6] bg-[#FAF4E6] p-[2px] shadow-[1px_2px_0_rgba(31,41,34,0.35)]"
            title={country}
          >
            <CountryFlag
              country={country}
              isoCode={isoCode}
              className="block h-5 w-7"
            />
          </div>
        )}

        {/* Overlaid Title & Continent / Region */}
        {overlayTitle && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-6 text-[#FAF4E6]">
            {overlayEyebrow && <div className="mb-1.5">{overlayEyebrow}</div>}
            <h2
              className="font-display-soft font-bold tracking-tight text-[#FAF4E6] leading-[1.04] drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)]"
              style={{ fontSize: isSmall ? '1.55rem' : 'clamp(1.85rem, 3.6vw, 3.15rem)', textWrap: 'balance' }}
            >
              {name}
            </h2>
            {subLabel && (
              <p className={`mt-1 text-sm ${isSmall ? '' : 'sm:text-base'} font-medium text-[#EFE6D2] drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)]`}>
                {subLabel}
              </p>
            )}
          </div>
        )}

        {/* Optional overlay slot for stamps / countdown indicators */}
        {children}
      </div>

      {showCaption && (hasUsablePhoto || coordsText) && (
        <figcaption className="mt-2 flex items-center justify-between gap-3 px-0.5 text-[11px] text-[#66614F] dark:text-[#8A96A3]">
          <span className="truncate">{hasUsablePhoto ? photo?.attribution : ''}</span>
          {coordsText && (
            <span className="font-mono-tabular shrink-0 text-[#434B3E] dark:text-[#B8B09E]">{coordsText}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
