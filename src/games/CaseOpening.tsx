import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  settled: boolean;
}

const CRATES = [
  { id: 'starter', label: 'Starter', hugeChance: 0.14, titanicChance: 0.01 },
  { id: 'huge', label: 'Huge Hunter', hugeChance: 0.34, titanicChance: 0.03 },
  { id: 'titanic', label: 'Titanic Vault', hugeChance: 0.50, titanicChance: 0.12 },
] as const;

const TILE_W = 104;
const TILE_GAP = 8;
const TILE_STEP = TILE_W + TILE_GAP;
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
  return 0.08 + 0.92 * (1 - Math.pow(1 - u, 4.4));
}

export const CaseOpening: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  rap,
  command,
  isStage,
  onRequestStart,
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
  const vpRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const trackRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.72 : 1;
  const activeCrate = CRATES.find((c) => c.id === crateId) || CRATES[1];

  const cratePool = useMemo(() => {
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
    const addNearMiss = winDrop.tier === 'normal' && rares.length > 0 && Math.random() < 0.7;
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
      strip: Array.from({ length: 20 }, () => rollWeightedDrop()),
      drop: null,
      bestDrop: null,
      totalGems: 0,
      settled: false,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setLanes(initLanes(participants));
      setCurrentRound(0);
      Object.values(trackRefs.current).forEach((el) => {
        if (el) el.style.transform = 'translate3d(0px, 0, 0)';
      });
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
          settled: false,
        };
      });

      setLanes(prepared);

      // Reset tracks to 0 on next frame and animate smoothly via DOM refs (0 React re-renders!)
      rafRef.current = requestAnimationFrame(() => {
        const targets = new Map<string, number>();
        for (const p of participants) {
          const vpW = vpRefs.current[p.id]?.clientWidth || 420;
          const centerOffset = vpW / 2 - TILE_W / 2;
          const jitter = (Math.random() - 0.5) * 44;
          targets.set(p.id, Math.max(0, WIN_IDX * TILE_STEP - centerOffset + jitter));
          const track = trackRefs.current[p.id];
          if (track) track.style.transform = 'translate3d(0px, 0, 0)';
        }

        const durationMs = 5600 * speedMult;
        const startTime = performance.now();
        let lastTickStep = -1;

        const frame = (now: number) => {
          const t = Math.min(1, (now - startTime) / durationMs);
          const prog = easeSuspense(t);

          let sampleOffset = 0;
          for (const p of participants) {
            const target = targets.get(p.id) || 0;
            const cur = target * prog;
            sampleOffset = cur;
            const track = trackRefs.current[p.id];
            if (track) {
              track.style.transform = `translate3d(-${cur.toFixed(1)}px, 0, 0)`;
            }
          }

          const tickStep = Math.floor(sampleOffset / TILE_STEP);
          if (tickStep !== lastTickStep) {
            lastTickStep = tickStep;
            sound.playTick(t < 0.7 ? 95 : 0);
          }

          if (t < 1) {
            rafRef.current = requestAnimationFrame(frame);
            return;
          }

          // Snap cleanly to exact center of winning tile
          let bigPullText = '';
          for (const p of participants) {
            const vpW = vpRefs.current[p.id]?.clientWidth || 420;
            const exact = Math.max(0, WIN_IDX * TILE_STEP - (vpW / 2 - TILE_W / 2));
            const track = trackRefs.current[p.id];
            if (track) {
              track.style.transition = 'transform 0.22s ease-out';
              track.style.transform = `translate3d(-${exact.toFixed(1)}px, 0, 0)`;
              window.setTimeout(() => {
                if (track) track.style.transition = 'none';
              }, 240);
            }

            const d = roundDrops.get(p.id);
            if (!d) continue;
            totals.set(p.id, (totals.get(p.id) || 0) + d.gemValue);
            const prevBest = bestDrops.get(p.id);
            if (!prevBest || d.gemValue > prevBest.gemValue) {
              bestDrops.set(p.id, d);
            }
            if (d.tier === 'titanic') {
              bigPullText = `TITANIC PULL! ${p.displayName} unboxed ${d.pet.name} (${formatGems(d.gemValue)})!`;
            } else if (d.tier === 'huge' && !bigPullText) {
              bigPullText = `HUGE PULL! ${p.displayName} unboxed ${d.pet.name} (${formatGems(d.gemValue)})!`;
            }
          }

          sound.playHatch();
          if (bigPullText) setAnnouncement(bigPullText);

          setLanes((prev) =>
            prev.map((l) => ({
              ...l,
              settled: true,
              totalGems: totals.get(l.participant.id) || 0,
              bestDrop: bestDrops.get(l.participant.id) || l.drop,
            }))
          );

          if (roundIdx < totalRounds) {
            timerRef.current = window.setTimeout(() => runRound(roundIdx + 1), 2300 * speedMult);
          } else {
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
      });
    };

    runRound(1);
  };

  const resetCases = () => {
    stopTimers();
    setStatus('idle');
    setWinner(null);
    setCurrentRound(0);
    setAnnouncement(
      'Open PS99 cases across multiple rounds — highest total Gem Value wins the streamer prize!'
    );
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

        <div className="royale-counter">
          ROUND <strong>{currentRound}</strong>/{totalRounds}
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
              onClick={() => (onRequestStart ? onRequestStart() : startBattle())}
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
          {lanes.map((lane) => {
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
                    {lane.settled && lane.drop && (
                      <span className="round-pull-pill">
                        +{formatGems(lane.drop.gemValue)}
                      </span>
                    )}
                    {isLeader && <span className="leader-crown-badge">#1 LEADER</span>}
                    <span className="gem-value-badge">
                      <Gem size={13} />
                      {formatGems(lane.totalGems)}
                    </span>
                  </div>
                </div>

                <div
                  className="case-reel-viewport"
                  ref={(el) => {
                    vpRefs.current[lane.participant.id] = el;
                  }}
                >
                  <div className="case-center-pin" />
                  <div
                    className="case-reel-track"
                    ref={(el) => {
                      trackRefs.current[lane.participant.id] = el;
                    }}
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
          subtitle={`Highest Total Gem Value across ${totalRounds} Rounds!`}
          onPlayAgain={resetCases}
          isStage={isStage}
        />
      )}
    </div>
  );
};
