import { useEffect, useState } from 'react';
import { CountryFlag } from './CountryFlag';
import { CompassRoseIcon } from './AtlasControls';
import { fetchLocationPhoto, formatCoords, type LocationPhotoData } from '../utils/locationPhoto';

interface LocationPostcardProps {
  name: string;
  country: string;
  isoCode?: string;
  kind?: 'city' | 'country';
  aspectClass?: string;
  showCaption?: boolean;
  className?: string;
}

/**
 * Vintage postcard photographic plate that displays authentic real-world Wikimedia Commons
 * photography with a subtle film print grain, flag postage stamp, and geographic coordinates.
 * Falls back gracefully to an illustrated cartographic plate if offline or unavailable.
 */
export function LocationPostcard({
  name,
  country,
  isoCode,
  kind = 'city',
  aspectClass = 'aspect-[16/10]',
  showCaption = true,
  className = '',
}: LocationPostcardProps) {
  const [photo, setPhoto] = useState<LocationPhotoData | null>(null);
  const [loading, setLoading] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setImgFailed(false);
    setPhoto(null);

    fetchLocationPhoto(name, country, kind, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setPhoto(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPhoto(null);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [name, country, kind]);

  const coordsText = formatCoords(photo?.lat, photo?.lon);
  const hasUsablePhoto = Boolean(photo?.url && !imgFailed);

  return (
    <figure className={`atlas-postcard-frame rounded-md p-2 sm:p-2.5 ${className}`}>
      <div className={`relative w-full overflow-hidden rounded-[3px] border border-[#383226]/40 bg-[#DCE5D5] ${aspectClass}`}>
        {hasUsablePhoto && photo ? (
          <>
            <img
              src={photo.url}
              alt={`${name}${kind === 'city' ? `, ${country}` : ''}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover atlas-photo-print transition-opacity duration-500"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 atlas-photo-grain" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1F2922]/45 via-transparent to-transparent"
            />
          </>
        ) : (
          /* Illustrated Cartographic Plate Fallback — zero broken images ever */
          <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#D7E0C4] via-[#E9DFC6] to-[#C8D8DC] p-4 text-center">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-25 text-[#2E5A3E]"
              viewBox="0 0 400 250"
              preserveAspectRatio="none"
            >
              <path
                d="M-20,180 C80,140 160,210 260,150 C330,110 380,135 420,115"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M-20,150 C70,110 155,175 245,120 C320,75 375,100 420,80"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <path
                d="M-20,120 C85,80 165,140 255,90 C325,50 375,70 420,55"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.9"
              />
              <path
                d="M-20,210 C95,175 170,235 280,180 C340,150 385,165 420,150"
                fill="none"
                stroke="#1E4D6B"
                strokeWidth="1.1"
              />
            </svg>
            <CompassRoseIcon size={58} className="relative text-[#1E4D6B]/65" />
            <p className="relative mt-2 font-display text-lg font-semibold text-[#1F2922]">
              {name}
            </p>
            <p className="relative text-xs text-[#434B3E]">
              {loading ? 'Loading field photograph…' : 'Illustrated Atlas Plate'}
            </p>
          </div>
        )}

        {/* Postage-Stamp Country Flag pinned in top-right corner */}
        <div
          className="absolute right-2.5 top-2.5 rounded-[2px] border border-[#FAF4E6] bg-[#FAF4E6] p-[2px] shadow-[1px_2px_0_rgba(31,41,34,0.35)]"
          title={country}
        >
          <CountryFlag
            country={country}
            isoCode={isoCode}
            className="block h-5 w-7 rounded-[1px]"
          />
        </div>
      </div>

      {showCaption && (
        <figcaption className="mt-2 flex items-center justify-between gap-3 px-0.5 text-[11px] text-[#66614F]">
          <span className="truncate">
            {hasUsablePhoto
              ? photo?.isFallbackCountry
                ? `${country} · ${photo.attribution}`
                : photo?.attribution
              : kind === 'country'
                ? 'Sovereign Atlas Plate'
                : `${country} · Atlas Plate`}
          </span>
          {coordsText && (
            <span className="font-mono-tabular shrink-0 text-[#434B3E]">{coordsText}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
