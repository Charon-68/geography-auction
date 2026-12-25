import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { quizTotal, raceQuiz, titleOf } from '../../engine/mapple';
import type { RoomSnapshot } from '../../types/multiplayer';
import { WORDS } from '../../utils/words';
import { BODY, HEADING, MUTED } from '../DailyView';
import { PlayerArt } from '../Tabletop';

const PLACES = 8;

/** What is played here, in one line. */
function gameLine({ settings }: RoomSnapshot): string {
  if (settings.quiz) return `${titleOf(settings.quiz)} · ${quizTotal(raceQuiz(settings.quiz, ''))} questions`;
  return `${settings.hotPotato ? 'Hot Potato' : WORDS[settings.mode].game} · ${settings.citiesPerPlayer} ${WORDS[settings.mode].many} each · $${settings.startingBudget.toLocaleString()}`;
}

/** The code to scan, and everybody who did as a figure on the table. */
export function TvLobby({ snapshot, night }: { snapshot: RoomSnapshot; night: boolean }) {
  const { roomCode, members } = snapshot;
  const host = members.find((m) => m.isHost);
  return (
    <section className="atlas-slab m-auto grid w-full max-w-[68rem] items-center gap-10 rounded-2xl p-8 lg:grid-cols-[19rem_1fr]">
      <div className="text-center">
        {/* Dark on light in both themes: many phone cameras cannot read an inverted code */}
        <QRCodeSVG
          value={`${window.location.origin}/?room=${roomCode}`}
          level="M"
          marginSize={3}
          bgColor="#FCF8EE"
          fgColor="#1F2922"
          title={`QR code to join room ${roomCode}`}
          className="h-auto w-full rounded-xl border-[1.5px] border-[#1F2922] dark:border-[#39485A]"
        />
        <p className="font-mono-tabular mt-5 text-7xl leading-none font-bold tracking-[0.12em] text-[#1F2922] dark:text-[#EAE3D2]">{roomCode}</p>
        <p className={`mt-3 text-lg break-words ${BODY}`}>{window.location.host}</p>
      </div>
      <div>
        <h1 className={`${HEADING} text-5xl leading-tight`}>Scan to join</h1>
        <p className={`mt-2 text-xl ${BODY}`}>{gameLine(snapshot)}</p>
        <ul className="mt-7 grid grid-cols-4 gap-x-3 gap-y-5">
          {Array.from({ length: PLACES }, (_, i) => {
            const member = members[i];
            return (
              <li key={member?.id ?? i} className="flex flex-col items-center">
                {member ? (
                  <motion.div initial={{ y: -36, opacity: 0 }} animate={{ y: 0, opacity: member.connected ? 1 : 0.45 }} transition={{ type: 'spring', stiffness: 380, damping: 20 }}>
                    <PlayerArt players={[{ place: 1, color: member.color }]} night={night} className="h-28 w-26" />
                  </motion.div>
                ) : (
                  <span aria-hidden="true" className="flex h-28 items-end pb-1.5">
                    <span className="h-5 w-14 rounded-[50%] bg-[#1F2922]/10 dark:bg-white/8" />
                  </span>
                )}
                <span className="block h-7 max-w-full truncate text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{member?.name}</span>
              </li>
            );
          })}
        </ul>
        <p role="status" className={`mt-5 text-xl font-semibold ${MUTED}`}>
          {members.length < 2 ? 'Two phones are enough to start.' : `${host?.name ?? members[0].name} starts the game.`}
        </p>
      </div>
    </section>
  );
}
