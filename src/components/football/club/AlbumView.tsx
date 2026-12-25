import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { formatPoints } from '../../../engine/auction';
import { footballer, SETS, type CardSet } from '../../../engine/club';
import { FOOTBALLERS, POSITION_NAMES, POSITIONS } from '../../../data/footballers';
import { FOOTBALL_FACTORS, type City } from '../../../types/game';
import { useClub } from '../../../utils/clubStore';
import { audio } from '../../../utils/sound';
import { AtlasButton, AtlasSegmented } from '../../AtlasControls';
import { CountryFlag } from '../../CountryFlag';
import { BODY, formatDay, HEADING, MUTED } from '../../DailyView';
import { LocationPostcard } from '../../LocationPostcard';
import { Modal } from '../../Modal';
import { DoneMark, Meter, PAGE, PageHead, STRONG } from './parts';

type Tab = 'sets' | (typeof POSITIONS)[number];

/** Everybody the club has ever signed, and the gaps. */
export function AlbumView() {
  const club = useClub();
  const [tab, setTab] = useState<Tab>('sets');
  const [open, setOpen] = useState<City | null>(null);
  const have = Object.keys(club.cards).length;
  return (
    <div className={PAGE}>
      <PageHead title="Album">
        <p className={`font-mono-tabular text-lg font-bold ${STRONG}`}>{have} / {FOOTBALLERS.length}</p>
      </PageHead>
      <Meter share={have / FOOTBALLERS.length} className="mt-3" />
      <p className={`mt-3 text-sm ${BODY}`}>Whoever you sign in an auction, a season or a daily stays here, with their rating.</p>
      <AtlasSegmented<Tab>
        value={tab}
        onChange={setTab}
        options={[{ value: 'sets', label: 'Sets' }, ...POSITIONS.map((p) => ({ value: p, label: { GK: 'Goal', DEF: 'Defence', MID: 'Midfield', FWD: 'Attack' }[p] }))]}
        className="mt-4 max-w-full overflow-x-auto"
      />
      {tab === 'sets' ? (
        <ul className="mt-4 grid items-start gap-2.5 sm:grid-cols-2">
          {SETS.map((set) => <SetRow key={`${set.kind}-${set.name}`} set={set} onOpen={setOpen} />)}
        </ul>
      ) : (
        <Grid cards={FOOTBALLERS.filter((f) => f.position === tab)} onOpen={setOpen} />
      )}
      <CardDialog card={open} since={open ? club.cards[open.id] : undefined} onClose={() => setOpen(null)} />
    </div>
  );
}

function SetRow({ set, onOpen }: { set: CardSet; onOpen: (card: City) => void }) {
  const { cards } = useClub();
  const [isOpen, setIsOpen] = useState(false);
  const have = set.ids.filter((id) => cards[id]).length;
  const Arrow = isOpen ? ChevronUp : ChevronDown;
  return (
    <li className={`atlas-plate-soft rounded-xl ${isOpen ? 'sm:col-span-2' : ''}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => {
          audio.playClick();
          setIsOpen(!isOpen);
        }}
        className="w-full px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2.5">
          <span className={`min-w-0 flex-1 truncate text-base font-semibold ${STRONG}`}>{set.name}</span>
          <span className={`font-mono-tabular text-sm font-semibold ${BODY}`}>{have}/{set.ids.length}</span>
          {have === set.ids.length ? <DoneMark label="complete" /> : <Arrow aria-hidden="true" className={`h-4 w-4 ${MUTED}`} />}
        </span>
        <Meter share={have / set.ids.length} className="mt-2" />
      </button>
      {isOpen && <div className="px-3 pb-3"><Grid cards={set.ids.flatMap((id) => footballer(id) ?? [])} onOpen={onOpen} /></div>}
    </li>
  );
}

function Grid({ cards, onOpen }: { cards: City[]; onOpen: (card: City) => void }) {
  const { cards: owned } = useClub();
  // Those who are there come first, the best of them on top. The rest goes by country, which gives nothing away.
  const sorted = useMemo(() => [...cards].sort((a, b) => Number(Boolean(owned[b.id])) - Number(Boolean(owned[a.id])) || (owned[a.id] ? b.total - a.total : a.country.localeCompare(b.country))), [cards, owned]);
  return (
    <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {sorted.map((card) =>
        owned[card.id] ? (
          <li key={card.id}>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                onOpen(card);
              }}
              className={`flex h-full w-full flex-col rounded-lg border-[1.5px] px-2.5 py-2 text-left transition-transform hover:-translate-y-0.5 ${card.total >= 420 ? 'border-[#B07A12] bg-[#FFF0C2] dark:border-[#D9A744] dark:bg-[#33290F]' : 'border-[#1F2922]/60 bg-[#FCF8EE] dark:border-[#39485A] dark:bg-[#1C2733]'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <CountryFlag country={card.country} isoCode={card.isoCode} label="" className="h-3.5 w-5" />
                <span className={`font-mono-tabular text-base font-bold ${STRONG}`}>{formatPoints(card.total)}</span>
              </span>
              <span className={`mt-1 text-sm leading-tight font-semibold ${STRONG}`}>{card.name}</span>
              <span className={`mt-0.5 text-xs ${BODY}`}>{card.position} · {card.clubs![0]}</span>
            </button>
          </li>
        ) : (
          <li key={card.id} className={`flex min-h-[4.75rem] flex-col justify-between rounded-lg border-[1.5px] border-dashed border-[#A69577] px-2.5 py-2 dark:border-[#39485A] ${BODY}`}>
            <span className="flex items-center justify-between gap-2">
              <CountryFlag country={card.country} isoCode={card.isoCode} label="" className="h-3.5 w-5 opacity-70" />
              <span className="font-mono-tabular text-base font-bold">?</span>
            </span>
            <span className="text-xs">{card.position} · {card.era === 'legends' ? 'Legend' : 'Modern'}<span className="sr-only">, {card.country}, still missing</span></span>
          </li>
        )
      )}
    </ul>
  );
}

function CardDialog({ card, since, onClose }: { card: City | null; since?: string; onClose: () => void }) {
  return (
    <Modal open={card !== null} onClose={onClose} label={card?.name ?? ''} className="max-w-md p-4 sm:p-5">
      {card && (
        <>
          <LocationPostcard name={card.name} country={card.country} region={card.region} isoCode={card.isoCode} kind="footballer" aspectClass="aspect-[16/10]" showCaption={false} overlayTitle />
          <div className="mt-4 flex items-start justify-between gap-3">
            <div>
              <p className={`text-sm ${BODY}`}>
                {[card.position, card.alsoPlays].flatMap((p) => (p ? [POSITION_NAMES[p]] : [])).join(', also ')}
              </p>
              <p className={`text-sm ${BODY}`}>{card.clubs!.join(', ')}</p>
              {since && <p className={`mt-1 text-xs ${MUTED}`}>With you since {formatDay(since)}</p>}
            </div>
            <p className={`${HEADING} font-mono-tabular text-4xl`}>{formatPoints(card.total)}</p>
          </div>
          <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {FOOTBALL_FACTORS.map((f) => (
              <li key={f.key}>
                <div className={`flex justify-between text-xs ${BODY}`}>
                  <span>{f.shortLabel}</span>
                  <span className={`font-mono-tabular font-bold ${STRONG}`}>{formatPoints(card.scores[f.index])}</span>
                </div>
                <Meter share={card.scores[f.index] / 50} className="mt-1 h-1.5!" />
              </li>
            ))}
          </ul>
          <AtlasButton variant="paper" className="mt-5 w-full" onClick={onClose}><X className="h-4 w-4" /> Close</AtlasButton>
        </>
      )}
    </Modal>
  );
}
