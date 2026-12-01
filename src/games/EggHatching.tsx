import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { EggRecord, Participant, PetRecord } from '../types';
import { PetSprite, getRarityColor } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const RANK_TIERS = [
  { label: 'Basic', score: 1, color: '#22c55e' },
  { label: 'Rare', score: 2, color: '#3b82f6' },
  { label: 'Epic', score: 3, color: '#8b5cf6' },
  { label: 'Legendary', score: 4, color: '#eab308' },
  { label: 'Mythical', score: 5, color: '#f97316' },
  { label: 'Exclusive', score: 6, color: '#ec4899' },
];

interface HatchSlot {
  participant: Participant;
  alive: boolean;
  inTiebreaker: boolean;
  egg: EggRecord | null;
  state: 'waiting' | 'shaking' | 'hatched' | 'eliminated';
  hatchedPet?: PetRecord;
  rankLabel?: string;
  rankScore?: number;
  rankColor?: string;
}

export const EggHatching: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  eggs,
  command,
  isStage,
  onGameEnd,
}) => {
  const [slots, setSlots] = useState<HatchSlot[]>([]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('Ready to Hatch');
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const timersRef = useRef<number[]>([]);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const pickEgg = (): EggRecord | null =>
    eggs.length > 0 ? eggs[Math.floor(Math.random() * eggs.length)] : null;

  const initSlots = (list: Participant[]): HatchSlot[] =>
    list.map((p) => ({
      participant: p,
      alive: true,
      inTiebreaker: false,
      egg: pickEgg(),
      state: 'waiting',
    }));

  useEffect(() => {
    if (status === 'idle') {
      setSlots(initSlots(participants));
      setRoundNum(0);
      setPhaseLabel('Ready to Hatch');
      setAnnouncement('');
    }
  }, [participants, eggs, status]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const rollFairPetAndRank = () => {
    const tierRoll = Math.random();
    let tier = RANK_TIERS[0];
    if (tierRoll > 0.92) tier = RANK_TIERS[5];
    else if (tierRoll > 0.78) tier = RANK_TIERS[4];
    else if (tierRoll > 0.60) tier = RANK_TIERS[3];
    else if (tierRoll > 0.40) tier = RANK_TIERS[2];
    else if (tierRoll > 0.20) tier = RANK_TIERS[1];

    const matching = pets.filter((p) => p.rarity.toLowerCase().includes(tier.label.toLowerCase()));
    const pool = matching.length > 0 ? matching : pets;
    const pet = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : undefined;
    return { pet, tier };
  };

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimers();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('');

    let current = initSlots(participants);
    let round = 1;

    const runHatchPhase = (contenderIds: Set<string>, isTiebreaker: boolean, tieAttempt: number) => {
      const aliveCount = current.filter((s) => s.alive).length;
      if (aliveCount <= 1) {
        const champ = current.find((s) => s.alive)?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'egg-hatching',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Survived ${round} Egg Hatching rounds`,
        });
        return;
      }

      setRoundNum(round);
      setPhaseLabel(isTiebreaker ? `TIEBREAKER HATCH #${tieAttempt}` : `ROUND ${round} • HATCHING`);

      // Shaking state for contenders
      current = current.map((s) =>
        s.alive && contenderIds.has(s.participant.id)
          ? { ...s, inTiebreaker: isTiebreaker, egg: pickEgg(), state: 'shaking' }
          : { ...s, inTiebreaker: false }
      );
      setSlots(current);

      const t1 = window.setTimeout(() => {
        sound.playHatch();

        current = current.map((s) => {
          if (!s.alive || !contenderIds.has(s.participant.id)) return s;
          const { pet, tier } = rollFairPetAndRank();
          return {
            ...s,
            state: 'hatched',
            hatchedPet: pet || s.participant.pet,
            rankLabel: tier.label,
            rankScore: tier.score,
            rankColor: tier.color,
          };
        });
        setSlots(current);

        // Evaluate lowest score among contenders
        const hatchedContenders = current.filter(
          (s) => s.alive && contenderIds.has(s.participant.id)
        );
        const minScore = Math.min(...hatchedContenders.map((s) => s.rankScore ?? 1));
        const lowest = hatchedContenders.filter((s) => (s.rankScore ?? 1) === minScore);

        const t2 = window.setTimeout(() => {
          if (lowest.length > 1 && tieAttempt < 4) {
            const tiedNames = lowest.map((l) => l.participant.displayName).join(', ');
            setAnnouncement(`Tie at ${lowest[0].rankLabel}! Tiebreaker hatch for: ${tiedNames}`);
            const nextIds = new Set(lowest.map((l) => l.participant.id));
            runHatchPhase(nextIds, true, tieAttempt + 1);
            return;
          }

          // Eliminate exactly 1 viewer
          const victim = lowest[Math.floor(Math.random() * lowest.length)];
          current = current.map((s) =>
            s.participant.id === victim.participant.id
              ? { ...s, alive: false, state: 'eliminated', inTiebreaker: false }
              : { ...s, inTiebreaker: false }
          );
          setSlots(current);
          sound.playEliminate();
          setAnnouncement(
            `${victim.participant.displayName} hatched the lowest (${victim.rankLabel}) and was eliminated!`
          );

          const remaining = current.filter((s) => s.alive);
          if (remaining.length <= 1) {
            const champ = remaining[0]?.participant || participants[0];
            setWinner(champ);
            setStatus('finished');
            onGameEnd?.({
              game: 'egg-hatching',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: settings.winnerPrize,
              participantCount: participants.length,
              details: `Won Egg Hatching (${participants.length} viewers)`,
            });
            return;
          }

          round += 1;
          const t3 = window.setTimeout(() => {
            const nextAll = new Set(remaining.map((r) => r.participant.id));
            runHatchPhase(nextAll, false, 1);
          }, 1200 * speedMult);
          timersRef.current.push(t3);
        }, 1200 * speedMult);
        timersRef.current.push(t2);
      }, 1100 * speedMult);

      timersRef.current.push(t1);
    };

    runHatchPhase(new Set(participants.map((p) => p.id)), false, 1);
  };

  const resetGame = () => {
    clearTimers();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setPhaseLabel('Ready to Hatch');
    setAnnouncement('');
    setSlots(initSlots(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => clearTimers, []);

  const aliveCount = slots.filter((s) => s.alive).length;

  return (
    <div className="env-eggs game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Sparkles size={20} />
          <span>EGG HATCHING</span>
        </div>

        <div className="royale-counter">
          {phaseLabel} • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-purple"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={16} />
              Start Hatching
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
          Add at least 2 participants via !giveaway &lt;username&gt; to start Egg Hatching!
        </div>
      ) : (
        <div className="eggs-grid">
          {slots.map((slot) => (
            <div
              key={slot.participant.id}
              className={`egg-pedestal ${slot.state} ${slot.inTiebreaker ? 'egg-tiebreaker' : ''}`}
              style={
                slot.state === 'hatched' && slot.rankColor
                  ? { borderColor: slot.rankColor }
                  : undefined
              }
            >
              <div className="egg-owner">{slot.participant.displayName}</div>
              {slot.state === 'shaking' || slot.state === 'waiting' ? (
                <div className={`egg-visual ${slot.state === 'shaking' ? 'egg-wobble' : ''}`}>
                  {slot.egg?.iconId ? (
                    <img src={`/api/image/${slot.egg.iconId}`} alt={slot.egg.name} className="egg-img" />
                  ) : (
                    <div className="egg-shape-fallback" />
                  )}
                </div>
              ) : slot.state === 'eliminated' ? (
                <div className="egg-eliminated-mark">OUT</div>
              ) : (
                slot.hatchedPet && (
                  <div className="egg-hatched-reveal">
                    <PetSprite pet={slot.hatchedPet} size={68} animateBounce />
                  </div>
                )
              )}

              <div className="egg-caption">
                {slot.state === 'hatched' && slot.hatchedPet ? (
                  <>
                    <strong>{slot.hatchedPet.name}</strong>
                    <span style={{ color: slot.rankColor || getRarityColor(slot.hatchedPet), fontWeight: 800 }}>
                      {slot.rankLabel} (Rank {slot.rankScore})
                    </span>
                  </>
                ) : slot.state === 'eliminated' ? (
                  <span style={{ color: '#dc2626', fontWeight: 800 }}>Eliminated</span>
                ) : (
                  <span>{slot.inTiebreaker ? 'TIEBREAKER!' : slot.egg?.name || 'Mystery Egg'}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle={`Last survivor after ${roundNum} rounds!`}
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
