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
  bestDrop: CaseDrop | null;
  totalGems: number;
  offsetPx: number;
  settled: boolean;
}

const CRATES = [
  { id: 'starter', label: 'Starter', hugeChance: 0.14, titanicChance: 0.01 },
  { id: 'huge', label: 'Huge Hunter', hugeChance: 0.34, titanicChance: 0.03 },
  { id: 'titanic', label: 'Titanic Vault', hugeChance: 0.50, titanicChance: 0.12 },
] as const;

const TILE_STEP = 112;
const TOTAL_TILES = 54;
const WIN_IDX = 42;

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
  const [totalRounds, setTotalRounds] = useState<3 | 5 | 8 | 10>(5);
  const [crateId, setCrateId] = useState<(typeof CRATES)[number]['id']>('huge');
  const [currentRound, setCurrentRound] = useState(0);
  const [lanes, setLanes] = useState<CaseLane[]>([]);
  const [status, setStatus] = useState<'idle' | 'spinning' | 'finished'>('idle');
  const [announcement, setAnnouncement] = useState(
    'Open PS99 cases across multiple rounds — highest total Gem Value wins the streamer prize!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);
  const vpRef = useRef<HTMLDivElement | null>(null);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;
  const activeCrate = CRATES.find((c) => c.id === crateId) || CRATES[1];

  // Curated 24-pet pool per crate so images cache & load 100% reliably (no rate-limit initials!)
  const cratePool = React.useMemo(() => {
    const normals = pets.filter((p) => !p.huge && !p.titanic && p.thumbnailId).slice(0, 14);
    const huges = pets.filter((p) => p.huge && p.thumbnailId).slice(0, 8);
    const titanics = pets.filter((p) => p.titanic && p.thumbnailId).slice(0, 4);
    return { normals, huges, titanics };
  }, [pets]);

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

    if (roll < activeCrate.titanicChance) {
      pool = cratePool.titanics;
      tier = 'titanic';
    } else if (roll < activeCrate.titanicChance + activeCrate.hugeChance) {
      pool = cratePool.huges;
      tier = 'huge';
    } else {
      pool = cratePool.normals;
      tier = 'normal';
    }

    const activePool =
      pool.length > 0
        ? pool
        : cratePool.normals.length > 0
          ? cratePool.normals
          : pets.length > 0
            ? pets.slice(0, 20)
            : [FALLBACK_PET];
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
    const rares = [...cratePool.huges, ...cratePool.titanics];
    const addNearMiss = winDrop.tier === 'normal' && rares.length > 0 && Math.random() < 0.68;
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
    list.map((p) => ({
      participant: p,
      strip: Array.from({ length: 22 }, () => rollWeightedDrop()),
      drop: null,
      bestDrop: null,
      totalGems: 0,
      offsetPx: 0,
      settled: false,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setLanes(initLanes(participants));
      setCurrentRound(0);
      setAnnouncement('');
    }
  }, [participants, pets, crateId, status]);

  const stopTimers = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const startBattle = () => {
    if (participants.length < 2) return;
    stopTimers();
    sound.playStart();
    setWinner(null);
    setStatus('spinning');

    const totals = new Map<string, number>();
    const bestDrops = new Map<string, CaseDrop>();
    participants.forEach((p) => totals.set(p.id, 0));

    const runRound = (roundIdx: number) => {
      setCurrentRound(roundIdx);
      setAnnouncement(
        `ROUND ${roundIdx} / ${totalRounds} • ${activeCrate.label.toUpperCase()} CASE`
      );

      const roundDrops = new Map<string, CaseDrop>();
      const prepared: CaseLane[] = participants.map((p) => {
        const drop = rollWeightedDrop();
        roundDrops.set(p.id, drop);
        return {
          participant: p,
          strip: buildStrip(drop),
          drop,
          bestDrop: bestDrops.get(p.id) || null,
          totalGems: totals.get(p.id) || 0,
          offsetPx: 0,
          settled: false,
        };
      });

      setLanes(prepared);

      const durationMs = 6000 * speedMult;
      const startTime = performance.now();
      const vpWidth = vpRef.current?.clientWidth || 720;
      const centerOffset = vpWidth / 2 - 52;
      const targetOffset = Math.max(0, WIN_IDX * TILE_STEP - centerOffset);
      let lastTickStep = -1;

      const frame = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const prog = easeSuspense(t);
        const currentOffset = targetOffset * prog;

        const tickStep = Math.floor(currentOffset / TILE_STEP);
        if (tickStep !== lastTickStep) {
          lastTickStep = tickStep;
          sound.playTick(t < 0.7 ? 95 : 0);
        }

        if (t < 1) {
          setLanes((prev) => prev.map((l) => ({ ...l, offsetPx: currentOffset })));
          rafRef.current = requestAnimationFrame(frame);
          return;
        }

        // Round landed! Accumulate totals
        sound.playHatch();
        for (const p of participants) {
          const d = roundDrops.get(p.id);
          if (!d) continue;
          totals.set(p.id, (totals.get(p.id) || 0) + d.gemValue);
          const prevBest = bestDrops.get(p.id);
          if (!prevBest || d.gemValue > prevBest.gemValue) {
            bestDrops.set(p.id, d);
          }
        }

        setLanes((prev) =>
          prev.map((l) => ({
            ...l,
            offsetPx: targetOffset,
            settled: true,
            totalGems: totals.get(l.participant.id) || 0,
            bestDrop: bestDrops.get(l.participant.id) || l.drop,
          }))
        );

        if (roundIdx < totalRounds) {
          timerRef.current = window.setTimeout(() => runRound(roundIdx + 1), 2400 * speedMult);
        } else {
          // Battle complete! Highest total gem value wins
          const ranked = [...participants].sort(
            (a, b) => (totals.get(b.id) || 0) - (totals.get(a.id) || 0)
          );
          const champ = ranked[0];
          const champTotal = totals.get(champ.id) || 0;
          const best = bestDrops.get(champ.id);
          const winP: Participant = {
            ...champ,
            pet: best?.pet || champ.pet,
            variant: best?.variant || champ.variant,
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
            details: `Won ${totalRounds}-round ${activeCrate.label} Case Battle (${formatGems(champTotal)} RAP)!`,
          });
        }
      };

      rafRef.current = requestAnimationFrame(frame);
    };

    runRound(1);
  };

  const resetCases = () => {
    stopTimers();
    setStatus('idle');
    setWinner(null);
    setCurrentRound(0);
    setAnnouncement('');
    setLanes(initLanes(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startBattle();
    if (command.type === 'RESET_GAME') resetCases();
  }, [command]);

  useEffect(() => stopTimers, []);

  const maxTotal = Math.max(0, ...lanes.map((l) => l.totalGems));

  return (
    <div className="env-cases game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <PackageOpen size={18} />
          <span>CASE BATTLES</span>
        </div>

        {!isStage && (
          <div className="stage-actions">
            <div className="seg-group" title="Select Crate Tier">
              {CRATES.map((c) => (
                <button
                  key={c.id}
                  className={`seg-btn ${crateId === c.id ? 'active' : ''}`}
                  disabled={status === 'spinning'}
                  onClick={() => setCrateId(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="seg-group" title="Number of Rounds">
              {([3, 5, 8, 10] as const).map((r) => (
                <button
                  key={r}
                  className={`seg-btn ${totalRounds === r ? 'active' : ''}`}
                  disabled={status === 'spinning'}
                  onClick={() => setTotalRounds(r)}
                >
                  {r}R
                </button>
              ))}
            </div>

            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'spinning'}
              onClick={startBattle}
            >
              <Play size={15} />
              Start Battle
            </button>
            <button className="btn-chunky btn-slate" onClick={resetCases}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants via !giveaway &lt;username&gt; to start a Case Battle!
        </div>
      ) : (
        <div className="cases-battle-list">
          {lanes.map((lane, laneIdx) => {
            const isLeader = maxTotal > 0 && lane.totalGems === maxTotal;
            return (
              <div
                key={lane.participant.id}
                className={`case-lane ${isLeader ? 'lane-leader' : ''} ${
                  lane.settled && lane.drop ? `tier-${lane.drop.tier}` : ''
                }`}
              >
                <div className="case-lane-header">
                  <span className="pet-username-tag">{lane.participant.displayName}</span>
                  <div className="lane-meta-right">
                    {isLeader && <span className="leader-crown-badge">#1 LEADER</span>}
                    <span className="gem-value-badge">
                      <Gem size={13} />
                      {formatGems(lane.totalGems)} Total
                    </span>
                  </div>
                </div>

                <div className="case-reel-viewport" ref={laneIdx === 0 ? vpRef : undefined}>
                  <div className="case-center-pin" />
                  <div
                    className="case-reel-track"
                    style={{ transform: `translate3d(-${lane.offsetPx}px, 0, 0)` }}
                  >
                    {lane.strip.map((item, idx) => (
                      <div
                        key={idx}
                        className={`case-tile tier-border-${item.tier} ${
                          lane.settled && idx === WIN_IDX ? 'case-tile-winner' : ''
                        }`}
                      >
                        <PetSprite pet={item.pet} variant={item.variant} size={50} />
                        <span className="case-tile-name">{item.pet.name}</span>
                        <span className="case-tile-gem">{formatGems(item.gemValue)}</span>
                      </div>
                    ))}
                  </div>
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
          subtitle={`Highest Total Gem Value across ${totalRounds} Round${totalRounds > 1 ? 's' : ''}!`}
          onPlayAgain={resetCases}
          isStage={isStage}
        />
      )}
    </div>
  );
};
