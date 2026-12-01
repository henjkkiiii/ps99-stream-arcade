import React, { useEffect, useRef, useState } from 'react';
import { Gem, PackageOpen, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant, PetRecord, PetVariant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { FALLBACK_PET, pickRandomVariant } from '../utils/petHelpers';
import { sound } from '../utils/sound';

interface CaseDrop {
  pet: PetRecord;
  variant: PetVariant;
  tier: 'normal' | 'huge' | 'titanic';
  gemValue: number;
}

interface CaseLane {
  participant: Participant;
  strip: CaseDrop[];
  drop: CaseDrop | null;
  offsetPx: number;
  settled: boolean;
  inTiebreaker: boolean;
}

const TILE_STEP = 112; // 104px tile + 8px gap
const TOTAL_TILES = 52;
const WIN_IDX = 40;

const VARIANT_MULT: Record<PetVariant, number> = {
  Normal: 1,
  Golden: 1.5,
  Shiny: 2.2,
  Rainbow: 3.0,
};

function formatGems(val: number): string {
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(Math.round(val));
}

function easeSuspense(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.06) {
    const u = t / 0.06;
    return 0.08 * u * u;
  }
  const u = (t - 0.06) / 0.94;
  return 0.08 + 0.92 * (1 - Math.pow(1 - u, 4.3));
}

export const CaseOpening: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  rap,
  command,
  isStage,
  onGameEnd,
}) => {
  const [lanes, setLanes] = useState<CaseLane[]>([]);
  const [status, setStatus] = useState<'idle' | 'spinning' | 'finished'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);
  const vpRef = useRef<HTMLDivElement | null>(null);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const getPetGemValue = (pet: PetRecord, variant: PetVariant): number => {
    const baseRap = rap[pet.name.toLowerCase()];
    let base = baseRap;
    if (!base || base <= 0) {
      if (pet.titanic) base = 15_000_000_000;
      else if (pet.huge) base = 55_000_000;
      else {
        const r = pet.rarity.toLowerCase();
        if (r.includes('exclusive')) base = 12_000_000;
        else if (r.includes('mythical')) base = 2_500_000;
        else if (r.includes('legendary')) base = 850_000;
        else if (r.includes('epic')) base = 250_000;
        else if (r.includes('rare')) base = 85_000;
        else base = 25_000;
      }
    }
    return Math.round(base * VARIANT_MULT[variant]);
  };

  const rollWeightedDrop = (): CaseDrop => {
    const roll = Math.random();
    let pool: PetRecord[] = [];
    let tier: CaseDrop['tier'] = 'normal';

    if (roll < 0.025) {
      pool = pets.filter((p) => p.titanic);
      tier = 'titanic';
    } else if (roll < 0.22) {
      pool = pets.filter((p) => p.huge);
      tier = 'huge';
    } else {
      pool = pets.filter((p) => !p.huge && !p.titanic);
      tier = 'normal';
    }

    const activePool = pool.length > 0 ? pool : pets.length > 0 ? pets : [FALLBACK_PET];
    const pet = activePool[Math.floor(Math.random() * activePool.length)];
    const variant = pickRandomVariant();
    return {
      pet,
      variant,
      tier: pet.titanic ? 'titanic' : pet.huge ? 'huge' : tier,
      gemValue: getPetGemValue(pet, variant),
    };
  };

  const buildStrip = (winDrop: CaseDrop): CaseDrop[] => {
    const rares = pets.filter((p) => p.huge || p.titanic);
    const addNearMiss = winDrop.tier === 'normal' && rares.length > 0 && Math.random() < 0.65;
    const nearIdx = Math.random() < 0.5 ? WIN_IDX - 1 : WIN_IDX + 1;

    return Array.from({ length: TOTAL_TILES }, (_, i) => {
      if (i === WIN_IDX) return winDrop;
      if (addNearMiss && i === nearIdx) {
        const rPet = rares[Math.floor(Math.random() * rares.length)];
        return {
          pet: rPet,
          variant: 'Normal',
          tier: rPet.titanic ? 'titanic' : 'huge',
          gemValue: getPetGemValue(rPet, 'Normal'),
        };
      }
      return rollWeightedDrop();
    });
  };

  const initLanes = (list: Participant[]): CaseLane[] =>
    list.map((p) => {
      const placeholder = Array.from({ length: 20 }, () => rollWeightedDrop());
      return {
        participant: p,
        strip: placeholder,
        drop: null,
        offsetPx: 0,
        settled: false,
        inTiebreaker: false,
      };
    });

  useEffect(() => {
    if (status === 'idle') {
      setLanes(initLanes(participants));
      setAnnouncement('');
    }
  }, [participants, pets, status]);

  const stopTimers = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const spinCases = (contenderIds?: Set<string>, tieAttempt = 1) => {
    if (participants.length < 2) return;
    stopTimers();
    sound.playStart();
    setWinner(null);
    setStatus('spinning');
    if (!contenderIds) setAnnouncement('Spinning PS99 Cases — Highest Gem Value Wins!');

    const activeIds = contenderIds || new Set(participants.map((p) => p.id));

    const prepared: CaseLane[] = participants.map((p) => {
      if (!activeIds.has(p.id)) {
        return {
          participant: p,
          strip: [],
          drop: null,
          offsetPx: 0,
          settled: true,
          inTiebreaker: false,
        };
      }
      const winDrop = rollWeightedDrop();
      return {
        participant: p,
        strip: buildStrip(winDrop),
        drop: winDrop,
        offsetPx: 0,
        settled: false,
        inTiebreaker: Boolean(contenderIds),
      };
    });

    setLanes(prepared);

    const durationMs = 4600 * speedMult;
    const startTime = performance.now();
    const vpWidth = vpRef.current?.clientWidth || 720;
    const centerOffset = vpWidth / 2 - 52; // 52 = half of 104px tile
    const targetOffset = Math.max(0, WIN_IDX * TILE_STEP - centerOffset);
    let lastTickStep = -1;

    const frame = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const prog = easeSuspense(t);
      const currentOffset = targetOffset * prog;

      const tickStep = Math.floor(currentOffset / TILE_STEP);
      if (tickStep !== lastTickStep) {
        lastTickStep = tickStep;
        sound.playTick(t < 0.7 ? 90 : 0);
      }

      setLanes((prev) =>
        prev.map((lane) =>
          activeIds.has(lane.participant.id)
            ? { ...lane, offsetPx: currentOffset, settled: t >= 1 }
            : lane
        )
      );

      if (t < 1) {
        rafRef.current = requestAnimationFrame(frame);
        return;
      }

      // Spin complete! Find highest gem value among contenders
      sound.playHatch();
      const contenders = prepared.filter((l) => activeIds.has(l.participant.id) && l.drop);
      const maxVal = Math.max(...contenders.map((l) => l.drop!.gemValue));
      const top = contenders.filter((l) => l.drop!.gemValue === maxVal);

      if (top.length > 1 && tieAttempt < 3) {
        setAnnouncement(`TIE at ${formatGems(maxVal)} Gems! Spinning Tiebreaker!`);
        timerRef.current = window.setTimeout(() => {
          spinCases(new Set(top.map((tLane) => tLane.participant.id)), tieAttempt + 1);
        }, 1200);
        return;
      }

      const bestLane = top[Math.floor(Math.random() * top.length)];
      const winP: Participant = {
        ...bestLane.participant,
        pet: bestLane.drop!.pet,
        variant: bestLane.drop!.variant,
      };
      setWinner(winP);
      setStatus('finished');
      onGameEnd?.({
        game: 'cases',
        winnerUsername: winP.displayName,
        winnerPetName: winP.pet.name,
        winnerVariant: winP.variant,
        prize: settings.winnerPrize,
        participantCount: participants.length,
        details: `Unboxed ${winP.variant} ${winP.pet.name} (${formatGems(bestLane.drop!.gemValue)} RAP)!`,
      });
    };

    rafRef.current = requestAnimationFrame(frame);
  };

  const resetCases = () => {
    stopTimers();
    setStatus('idle');
    setWinner(null);
    setAnnouncement('');
    setLanes(initLanes(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') spinCases();
    if (command.type === 'RESET_GAME') resetCases();
  }, [command]);

  useEffect(() => stopTimers, []);

  return (
    <div className="env-cases game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <PackageOpen size={20} />
          <span>CASE OPENING</span>
        </div>

        <div className="royale-counter">
          HIGHEST GEM VALUE WINS PRIZE • <strong>{participants.length}</strong> PLAYERS
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'spinning'}
              onClick={() => spinCases()}
            >
              <Play size={16} />
              Open Cases
            </button>
            <button className="btn-chunky btn-slate" onClick={resetCases}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants via !giveaway &lt;username&gt; to start Case Opening!
        </div>
      ) : (
        <div className="cases-battle-list">
          {lanes.map((lane, laneIdx) => (
            <div
              key={lane.participant.id}
              className={`case-lane ${lane.settled && lane.drop ? `tier-${lane.drop.tier}` : ''} ${
                lane.inTiebreaker ? 'lane-tiebreaker' : ''
              }`}
            >
              <div className="case-lane-header">
                <span className="pet-username-tag">{lane.participant.displayName}</span>
                {lane.settled && lane.drop && (
                  <span className="gem-value-badge">
                    <Gem size={13} />
                    {formatGems(lane.drop.gemValue)}
                  </span>
                )}
              </div>

              <div className="case-reel-viewport" ref={laneIdx === 0 ? vpRef : undefined}>
                <div className="case-center-pin" />
                <div
                  className="case-reel-track"
                  style={{ transform: `translate3d(-${lane.offsetPx}px, 0, 0)` }}
                >
                  {lane.strip.map((item, idx) => (
                    <div key={idx} className={`case-tile tier-border-${item.tier}`}>
                      <PetSprite pet={item.pet} variant={item.variant} size={52} />
                      <span className="case-tile-name">{item.pet.name}</span>
                      <span className="case-tile-gem">{formatGems(item.gemValue)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Highest Gem Value Unboxed!"
          onPlayAgain={resetCases}
          isStage={isStage}
        />
      )}
    </div>
  );
};
