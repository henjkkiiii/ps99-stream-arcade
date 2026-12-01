import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { FALLBACK_PET } from '../utils/petHelpers';
import { sound } from '../utils/sound';

const HIDING_SPOTS = [
  { id: 0, label: 'Giant Tree', x: 14, y: 24, color: '#16a34a' },
  { id: 1, label: 'Toy Crate', x: 38, y: 20, color: '#d97706' },
  { id: 2, label: 'Crystal Bush', x: 64, y: 22, color: '#0284c7' },
  { id: 3, label: 'Gem Boulder', x: 86, y: 26, color: '#64748b' },
  { id: 4, label: 'Coin Pile', x: 18, y: 70, color: '#eab308' },
  { id: 5, label: 'Mushroom Cap', x: 42, y: 74, color: '#ef4444' },
  { id: 6, label: 'Gift Box', x: 66, y: 72, color: '#ec4899' },
  { id: 7, label: 'Star Bush', x: 86, y: 68, color: '#8b5cf6' },
];

interface Hider {
  participant: Participant;
  spotId: number;
  alive: boolean;
}

export const HugeHideAndSeek: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  command,
  isStage,
  onGameEnd,
}) => {
  const [hiders, setHiders] = useState<Hider[]>([]);
  const [seekerPos, setSeekerPos] = useState({ x: 50, y: 48 });
  const [checkedSpot, setCheckedSpot] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const hugeSeeker = useMemo(() => {
    const huges = pets.filter((p) => p.huge);
    if (huges.length > 0) return huges[0];
    return FALLBACK_PET;
  }, [pets]);

  const assignHiders = (list: Participant[]): Hider[] =>
    list.map((p, i) => ({
      participant: p,
      spotId: (i + Math.floor(Math.random() * HIDING_SPOTS.length)) % HIDING_SPOTS.length,
      alive: true,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setHiders(assignHiders(participants));
      setSeekerPos({ x: 50, y: 48 });
      setCheckedSpot(null);
      setAnnouncement('');
    }
  }, [participants, status]);

  const clearTimer = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimer();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('Pets are hiding...');

    let current = assignHiders(participants);
    setHiders(current);

    const searchStep = () => {
      const aliveList = current.filter((h) => h.alive);
      if (aliveList.length <= 1) {
        const champ = aliveList[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'hide-and-seek',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: 'Outlasted the Huge Seeker!',
        });
        return;
      }

      // Pick a spot that currently has at least 1 alive hider (or random)
      const occupiedSpots = Array.from(new Set(aliveList.map((h) => h.spotId)));
      const targetSpotId =
        Math.random() < 0.8 && occupiedSpots.length > 0
          ? occupiedSpots[Math.floor(Math.random() * occupiedSpots.length)]
          : Math.floor(Math.random() * HIDING_SPOTS.length);

      const spot = HIDING_SPOTS[targetSpotId];
      setSeekerPos({ x: spot.x, y: spot.y });
      setCheckedSpot(targetSpotId);
      sound.playTick(140);

      timerRef.current = window.setTimeout(() => {
        const foundHere = current.filter((h) => h.alive && h.spotId === targetSpotId);
        if (foundHere.length > 0) {
          // Eliminate 1 pet from that spot so never everyone is eliminated at once
          const victim = foundHere[Math.floor(Math.random() * foundHere.length)];
          current = current.map((h) =>
            h.participant.id === victim.participant.id ? { ...h, alive: false } : h
          );
          sound.playEliminate();
          setAnnouncement(`Huge Seeker found ${victim.participant.displayName} behind ${spot.label}!`);
        } else {
          setAnnouncement(`Checked ${spot.label} — nobody there!`);
        }

        // Remaining alive pets scatter to new spots
        current = current.map((h) =>
          h.alive ? { ...h, spotId: Math.floor(Math.random() * HIDING_SPOTS.length) } : h
        );
        setHiders(current);

        const remaining = current.filter((h) => h.alive);
        if (remaining.length <= 1) {
          const champ = remaining[0]?.participant || participants[0];
          setWinner(champ);
          setStatus('finished');
          onGameEnd?.({
            game: 'hide-and-seek',
            winnerUsername: champ.displayName,
            winnerPetName: champ.pet.name,
            winnerVariant: champ.variant,
            prize: settings.winnerPrize,
            participantCount: participants.length,
            details: 'Outlasted the Huge Seeker!',
          });
          return;
        }

        timerRef.current = window.setTimeout(searchStep, 1000 * speedMult);
      }, 950 * speedMult);
    };

    timerRef.current = window.setTimeout(searchStep, 800 * speedMult);
  };

  const resetGame = () => {
    clearTimer();
    setStatus('idle');
    setWinner(null);
    setCheckedSpot(null);
    setAnnouncement('');
    setSeekerPos({ x: 50, y: 48 });
    setHiders(assignHiders(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => clearTimer, []);

  const aliveCount = hiders.filter((h) => h.alive).length;

  return (
    <div className="env-hide-seek game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Eye size={20} />
          <span>HUGE HIDE &amp; SEEK</span>
        </div>

        <div className="royale-counter">
          HIDDEN: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-purple"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={16} />
              Start Seek
            </button>
            <button className="btn-chunky btn-slate" onClick={resetGame}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to play Huge Hide &amp; Seek!
        </div>
      ) : (
        <div className="hide-map">
          {HIDING_SPOTS.map((spot) => {
            const occupants = hiders.filter((h) => h.alive && h.spotId === spot.id);
            return (
              <div
                key={spot.id}
                className={`hiding-spot ${checkedSpot === spot.id ? 'spot-checked' : ''}`}
                style={{ left: `${spot.x}%`, top: `${spot.y}%`, borderColor: spot.color }}
              >
                <div className="spot-prop" style={{ background: spot.color }}>
                  {spot.label}
                </div>
                <div className="spot-hiders">
                  {occupants.map((o) => (
                    <div key={o.participant.id} className="spot-hider-item">
                      <span className="pet-username-tag">{o.participant.displayName}</span>
                      <PetSprite pet={o.participant.pet} variant={o.participant.variant} size={34} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div
            className="huge-seeker-token"
            style={{ left: `${seekerPos.x}%`, top: `${seekerPos.y}%` }}
          >
            <span className="seeker-tag">HUGE SEEKER</span>
            <PetSprite pet={hugeSeeker} size={74} animateBounce={status === 'playing'} />
          </div>
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Never Caught by the Huge Seeker!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
