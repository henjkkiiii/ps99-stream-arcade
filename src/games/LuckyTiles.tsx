import React, { useEffect, useRef, useState } from 'react';
import { Bomb, Gem, Grid, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const TILE_COLORS = ['#fef08a', '#bae6fd', '#fbcfe8', '#bbf7d0', '#ddd6fe', '#fed7aa'];

interface TilePlayer {
  participant: Participant;
  tileIdx: number;
  alive: boolean;
}

type TileStatus = 'safe' | 'warning' | 'gone';

export const LuckyTiles: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const gridDim = Math.max(4, Math.min(7, settings.tileGridSize || 5));
  const totalTiles = gridDim * gridDim;

  const [tiles, setTiles] = useState<TileStatus[]>(() => Array(totalTiles).fill('safe'));
  const [players, setPlayers] = useState<TilePlayer[]>([]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [announcement, setAnnouncement] = useState(
    'Pets hop across tiles — glowing warning tiles disappear and eliminate anyone standing on them!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const placePlayers = (list: Participant[]): TilePlayer[] =>
    list.map((p, i) => ({
      participant: p,
      tileIdx: (i * 3) % totalTiles,
      alive: true,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setTiles(Array(totalTiles).fill('safe'));
      setPlayers(placePlayers(participants));
      setRoundNum(0);
      setAnnouncement('');
    }
  }, [participants, totalTiles, status]);

  const clearTimer = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const startSurvival = () => {
    if (participants.length < 2) return;
    clearTimer();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setRoundNum(1);
    setAnnouncement('');

    let currentTiles: TileStatus[] = Array(totalTiles).fill('safe');
    let currentPlayers = placePlayers(participants);
    setTiles(currentTiles);
    setPlayers(currentPlayers);

    let round = 1;

    const runRound = () => {
      const safeIndices = currentTiles
        .map((t, idx) => (t === 'safe' ? idx : -1))
        .filter((idx) => idx !== -1);

      const alivePlayers = currentPlayers.filter((p) => p.alive);
      if (alivePlayers.length <= 1 || safeIndices.length <= 1) {
        const champ = alivePlayers[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'lucky-tiles',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Survived ${round} Lucky Tile collapses!`,
        });
        return;
      }

      // Pets hop to random safe tiles
      currentPlayers = currentPlayers.map((p) => {
        if (!p.alive) return p;
        const nextTile = safeIndices[Math.floor(Math.random() * safeIndices.length)];
        return { ...p, tileIdx: nextTile };
      });
      setPlayers(currentPlayers);
      sound.playBounce();

      const dropCount = Math.max(1, Math.min(safeIndices.length - 1, Math.ceil(safeIndices.length * 0.28)));
      const shuffledSafe = [...safeIndices].sort(() => Math.random() - 0.5);
      const warningSet = new Set(shuffledSafe.slice(0, dropCount));

      currentTiles = currentTiles.map((t, i) => (warningSet.has(i) ? 'warning' : t));
      setTiles(currentTiles);

      timerRef.current = window.setTimeout(() => {
        currentTiles = currentTiles.map((t, i) => (warningSet.has(i) ? 'gone' : t));
        setTiles(currentTiles);

        const nextAliveCandidates = currentPlayers.filter(
          (p) => p.alive && !warningSet.has(p.tileIdx)
        );

        let eliminatedNames: string[] = [];

        if (nextAliveCandidates.length === 0) {
          // Rescue 1 lucky survivor so never everyone is eliminated
          const aliveBefore = currentPlayers.filter((p) => p.alive);
          const lucky = aliveBefore[Math.floor(Math.random() * aliveBefore.length)];
          const remainingSafe = currentTiles.findIndex((t) => t === 'safe');
          eliminatedNames = aliveBefore
            .filter((p) => p.participant.id !== lucky.participant.id)
            .map((p) => p.participant.displayName);

          currentPlayers = currentPlayers.map((p) =>
            p.participant.id === lucky.participant.id
              ? { ...p, tileIdx: remainingSafe >= 0 ? remainingSafe : p.tileIdx, alive: true }
              : { ...p, alive: false }
          );
          sound.playEliminate();
        } else {
          eliminatedNames = currentPlayers
            .filter((p) => p.alive && warningSet.has(p.tileIdx))
            .map((p) => p.participant.displayName);
          if (eliminatedNames.length > 0) sound.playEliminate();
          currentPlayers = currentPlayers.map((p) =>
            p.alive && warningSet.has(p.tileIdx) ? { ...p, alive: false } : p
          );
        }

        if (eliminatedNames.length > 0) {
          setAnnouncement(`Fell through tiles: ${eliminatedNames.join(', ')}`);
        } else {
          setAnnouncement('Everyone stayed on safe tiles!');
        }

        setPlayers(currentPlayers);
        const survivors = currentPlayers.filter((p) => p.alive);

        if (survivors.length <= 1) {
          const champ = survivors[0]?.participant || participants[0];
          setWinner(champ);
          setStatus('finished');
          onGameEnd?.({
            game: 'lucky-tiles',
            winnerUsername: champ.displayName,
            winnerPetName: champ.pet.name,
            winnerVariant: champ.variant,
            prize: settings.winnerPrize,
            participantCount: participants.length,
            details: `Survived ${round} Lucky Tile collapses!`,
          });
          return;
        }

        round += 1;
        setRoundNum(round);
        timerRef.current = window.setTimeout(runRound, 1800 * speedMult);
      }, 2100 * speedMult);
    };

    timerRef.current = window.setTimeout(runRound, 1000 * speedMult);
  };

  const resetTiles = () => {
    clearTimer();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setAnnouncement('');
    setTiles(Array(totalTiles).fill('safe'));
    setPlayers(placePlayers(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startSurvival();
    if (command.type === 'RESET_GAME') resetTiles();
  }, [command]);

  useEffect(() => clearTimer, []);

  const aliveCount = players.filter((p) => p.alive).length;

  return (
    <div className="env-tiles game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Grid size={20} />
          <span>LUCKY TILES</span>
        </div>

        <div className="royale-counter">
          ROUND {roundNum} • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-teal"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startSurvival}
            >
              <Play size={16} />
              Start Game
            </button>
            <button className="btn-chunky btn-slate" onClick={resetTiles}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to play Lucky Tiles!
        </div>
      ) : (
        <div
          className="tiles-grid"
          style={{ gridTemplateColumns: `repeat(${gridDim}, minmax(0, 1fr))` }}
        >
          {tiles.map((tileState, idx) => {
            const occupants = players.filter((p) => p.alive && p.tileIdx === idx);
            return (
              <div
                key={idx}
                className={`mine-tile tile-${tileState}`}
              >
                {occupants.length === 0 && tileState === 'safe' && (
                  <Gem size={18} className="mine-tile-bg-icon safe-icon" />
                )}
                {tileState === 'warning' && (
                  <Bomb size={18} className="mine-tile-bg-icon warn-icon" />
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

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle={`Last pet standing after ${roundNum} rounds!`}
          onPlayAgain={resetTiles}
          isStage={isStage}
        />
      )}
    </div>
  );
};
