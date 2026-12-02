import React, { useEffect, useRef, useState } from 'react';
import { Bomb, Gem, Grid, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const DISCO_COLORS = [
  'rgba(56, 217, 255, 0.10)',
  'rgba(236, 72, 153, 0.10)',
  'rgba(255, 197, 49, 0.10)',
  'rgba(139, 92, 246, 0.12)',
  'rgba(34, 211, 122, 0.10)',
];

const DISCO_BORDERS = [
  'rgba(56, 217, 255, 0.35)',
  'rgba(236, 72, 153, 0.35)',
  'rgba(255, 197, 49, 0.35)',
  'rgba(139, 92, 246, 0.38)',
  'rgba(34, 211, 122, 0.35)',
];

interface TilePlayer {
  participant: Participant;
  tileIdx: number;
  alive: boolean;
}

export const LuckyTiles: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const gridDim = Math.max(4, Math.min(6, settings.tileGridSize || 5));
  const totalTiles = gridDim * gridDim;

  const [players, setPlayers] = useState<TilePlayer[]>([]);
  const [mineTiles, setMineTiles] = useState<Set<number>>(new Set());
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'detonated' | 'finished'>('idle');
  const [discoBeat, setDiscoBeat] = useState(0);
  const [roundNum, setRoundNum] = useState(0);
  const [announcement, setAnnouncement] = useState(
    'Disco Floor Mines! Lights spin across the tiles — when they stop, anyone standing on a Mine is eliminated!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const timersRef = useRef<number[]>([]);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.5 : settings.gameSpeed === 'fast' ? 0.75 : 1;

  const placePlayers = (list: Participant[]): TilePlayer[] =>
    list.map((p, i) => ({
      participant: p,
      tileIdx: (i * 3) % totalTiles,
      alive: true,
    }));

  useEffect(() => {
    if (phase === 'idle') {
      setPlayers(placePlayers(participants));
      setMineTiles(new Set());
      setRoundNum(0);
    }
  }, [participants, totalTiles, phase]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const pickRandomMines = (count: number): Set<number> => {
    const indices = Array.from({ length: totalTiles }, (_, i) => i).sort(() => Math.random() - 0.5);
    return new Set(indices.slice(0, count));
  };

  const startDiscoMines = () => {
    if (participants.length < 2) return;
    clearTimers();
    sound.playStart();
    setWinner(null);
    setRoundNum(1);

    let currentPlayers = placePlayers(participants);
    setPlayers(currentPlayers);
    let round = 1;

    const runRound = () => {
      const aliveList = currentPlayers.filter((p) => p.alive);
      if (aliveList.length <= 1) {
        const champ = aliveList[0]?.participant || participants[0];
        setWinner(champ);
        setPhase('finished');
        onGameEnd?.({
          game: 'lucky-tiles',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Survived ${round} Disco Mine rounds!`,
        });
        return;
      }

      setRoundNum(round);
      setPhase('spinning');
      setAnnouncement(`ROUND ${round} • Pets take the Disco Floor! Mines are spinning...`);

      // Pets hop to random tiles on the disco floor
      currentPlayers = currentPlayers.map((p) =>
        p.alive ? { ...p, tileIdx: Math.floor(Math.random() * totalTiles) } : p
      );
      setPlayers(currentPlayers);
      sound.playBounce();

      // Only 3 mines on 5x5 (14% of tiles) so 1-2 die per round instead of wiping half the lobby!
      const mineCount = Math.max(2, Math.min(4, Math.floor(totalTiles * 0.14)));
      const totalSteps = 18;
      let step = 0;

      const spinStep = () => {
        step += 1;
        setDiscoBeat((b) => b + 1);
        const nextMines = pickRandomMines(mineCount);
        setMineTiles(nextMines);
        sound.playTick(step < 11 ? 140 : 20);

        if (step < totalSteps) {
          // Ease out deceleration: fast -> slow suspenseful stop!
          const delay =
            step < 9
              ? 85
              : step < 12
                ? 150
                : step < 14
                  ? 250
                  : 400;
          const t = window.setTimeout(spinStep, delay * speedMult);
          timersRef.current.push(t);
          return;
        }

        // STOPPED! Detonate mines on final tiles
        // Guarantee at least 1 alive pet is hit if possible? No, keep it fair random,
        // just guarantee NOT ALL alive pets die!
        setPhase('detonated');
        sound.playScare();

        const aliveNow = currentPlayers.filter((p) => p.alive);
        const survivorsIfDetonated = aliveNow.filter((p) => !nextMines.has(p.tileIdx));

        let eliminatedNames: string[] = [];
        if (survivorsIfDetonated.length === 0) {
          // Spare 1 lucky survivor so never everyone dies at once
          const lucky = aliveNow[Math.floor(Math.random() * aliveNow.length)];
          eliminatedNames = aliveNow
            .filter((p) => p.participant.id !== lucky.participant.id)
            .map((p) => p.participant.displayName);
          currentPlayers = currentPlayers.map((p) =>
            p.participant.id === lucky.participant.id ? p : { ...p, alive: false }
          );
        } else {
          eliminatedNames = aliveNow
            .filter((p) => nextMines.has(p.tileIdx))
            .map((p) => p.participant.displayName);
          currentPlayers = currentPlayers.map((p) =>
            p.alive && nextMines.has(p.tileIdx) ? { ...p, alive: false } : p
          );
        }

        setPlayers(currentPlayers);
        const remaining = currentPlayers.filter((p) => p.alive);

        if (eliminatedNames.length > 0) {
          setAnnouncement(`BOOM! Eliminated on mines: ${eliminatedNames.join(', ')}`);
        } else {
          setAnnouncement('PHEW! Nobody got hit by the mines! Spinning again...');
        }

        if (remaining.length <= 1) {
          const champ = remaining[0]?.participant || participants[0];
          const tWin = window.setTimeout(() => {
            setWinner(champ);
            setPhase('finished');
            onGameEnd?.({
              game: 'lucky-tiles',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: settings.winnerPrize,
              participantCount: participants.length,
              details: `Survived ${round} Disco Mine rounds!`,
            });
          }, 1500 * speedMult);
          timersRef.current.push(tWin);
        } else {
          round += 1;
          const tNext = window.setTimeout(runRound, 2200 * speedMult);
          timersRef.current.push(tNext);
        }
      };

      const tStart = window.setTimeout(spinStep, 700 * speedMult);
      timersRef.current.push(tStart);
    };

    runRound();
  };

  const resetTiles = () => {
    clearTimers();
    setPhase('idle');
    setWinner(null);
    setRoundNum(0);
    setMineTiles(new Set());
    setPlayers(placePlayers(participants));
    setAnnouncement(
      'Disco Floor Mines! Lights spin across the tiles — when they stop, anyone standing on a Mine is eliminated!'
    );
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startDiscoMines();
    if (command.type === 'RESET_GAME') resetTiles();
  }, [command]);

  useEffect(() => clearTimers, []);

  const aliveCount = players.filter((p) => p.alive).length;

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Grid size={18} />
          <span>DISCO MINES</span>
        </div>

        <div className="royale-counter">
          ROUND <strong>{roundNum}</strong> • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || phase === 'spinning' || phase === 'detonated'}
              onClick={() => (onRequestStart ? onRequestStart() : startDiscoMines())}
            >
              <Play size={15} />
              Spin Disco Floor
            </button>
            <button className="btn-chunky btn-slate" onClick={resetTiles}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to play Disco Mines!
        </div>
      ) : (
        <div
          className="tiles-grid"
          style={{ gridTemplateColumns: `repeat(${gridDim}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: totalTiles }, (_, idx) => {
            const occupants = players.filter((p) => p.alive && p.tileIdx === idx);
            const isMine = mineTiles.has(idx);
            const colorIdx = (idx + discoBeat) % DISCO_COLORS.length;
            const isDetonatedMine = isMine && phase === 'detonated';
            const isSpinningMine = isMine && phase === 'spinning';

            return (
              <div
                key={idx}
                className={`mine-tile ${
                  isDetonatedMine
                    ? 'disco-boom'
                    : isSpinningMine
                      ? 'disco-mine-spin'
                      : 'disco-tile'
                }`}
                style={
                  !isMine
                    ? {
                        background: DISCO_COLORS[colorIdx],
                        borderColor: DISCO_BORDERS[colorIdx],
                      }
                    : undefined
                }
              >
                {occupants.length === 0 && !isMine && (
                  <Gem size={16} className="mine-tile-bg-icon safe-icon" />
                )}
                {isMine && (
                  <div className={`disco-mine-marker ${isDetonatedMine ? 'marker-boom' : ''}`}>
                    <Bomb size={22} />
                    <span>{isDetonatedMine ? 'BOOM!' : 'MINE'}</span>
                  </div>
                )}
                <div className="tile-occupants">
                  {occupants.map((o) => (
                    <div key={o.participant.id} className="tile-pet-wrap">
                      <span className="tile-pet-name">{o.participant.displayName}</span>
                      <PetSprite pet={o.participant.pet} variant={o.participant.variant} size={38} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {winner && phase === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle={`Last Pet Dancing after ${roundNum} Disco Rounds!`}
          onPlayAgain={resetTiles}
          isStage={isStage}
        />
      )}
    </div>
  );
};
