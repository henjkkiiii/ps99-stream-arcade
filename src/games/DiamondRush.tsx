import React, { useEffect, useRef, useState } from 'react';
import { Gem, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface RushPet {
  participant: Participant;
  x: number;
  y: number;
  vx: number;
  vy: number;
  diamonds: number;
  alive: boolean;
}

interface DiamondNode {
  id: number;
  x: number;
  y: number;
  value: number;
}

export const DiamondRush: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const [petsState, setPetsState] = useState<RushPet[]>([]);
  const [diamonds, setDiamonds] = useState<DiamondNode[]>([]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);

  const rafRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;
  const roundSecs = Math.max(4, Math.round((settings.roundDurationSec || 7) * speedMult));

  const initPets = (list: Participant[]): RushPet[] =>
    list.map((p, i) => ({
      participant: p,
      x: 15 + ((i * 19) % 70),
      y: 20 + ((i * 23) % 60),
      vx: (Math.random() - 0.5) * 26,
      vy: (Math.random() - 0.5) * 26,
      diamonds: 0,
      alive: true,
    }));

  const spawnDiamonds = (count: number, startId = 1): DiamondNode[] =>
    Array.from({ length: count }, (_, i) => ({
      id: startId + i,
      x: 10 + Math.random() * 80,
      y: 12 + Math.random() * 76,
      value: Math.random() < 0.2 ? 3 : 1,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setPetsState(initPets(participants));
      setDiamonds(spawnDiamonds(14));
      setRoundNum(0);
      setTimeLeft(0);
      setAnnouncement('');
    }
  }, [participants, status]);

  const stopLoop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  };

  const startGame = () => {
    if (participants.length < 2) return;
    stopLoop();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('');

    let currentPets = initPets(participants);
    let currentDiamonds = spawnDiamonds(16, 1);
    let nextDiamondId = 100;
    let round = 1;
    let roundEndAt = performance.now() + roundSecs * 1000;
    let lastTime = performance.now();

    setRoundNum(round);

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const remainingSec = Math.max(0, Math.ceil((roundEndAt - now) / 1000));
      setTimeLeft(remainingSec);

      // Move alive pets toward nearest diamond
      currentPets = currentPets.map((p) => {
        if (!p.alive) return p;

        let target: DiamondNode | null = null;
        let bestDist = Infinity;
        for (const d of currentDiamonds) {
          const dist = Math.hypot(d.x - p.x, d.y - p.y);
          if (dist < bestDist) {
            bestDist = dist;
            target = d;
          }
        }

        let nvx = p.vx;
        let nvy = p.vy;
        if (target) {
          const dx = target.x - p.x;
          const dy = target.y - p.y;
          const len = Math.max(0.1, Math.hypot(dx, dy));
          nvx = (dx / len) * 28 + (Math.random() - 0.5) * 14;
          nvy = (dy / len) * 28 + (Math.random() - 0.5) * 14;
        }

        let nx = Math.max(6, Math.min(94, p.x + nvx * dt));
        let ny = Math.max(10, Math.min(90, p.y + nvy * dt));
        let earned = 0;

        // Collect diamonds within radius
        const remainingDiamonds: DiamondNode[] = [];
        for (const d of currentDiamonds) {
          if (Math.hypot(d.x - nx, d.y - ny) < 5.5) {
            earned += d.value;
          } else {
            remainingDiamonds.push(d);
          }
        }
        if (earned > 0) {
          sound.playTick(180);
          currentDiamonds = remainingDiamonds;
        }

        return { ...p, x: nx, y: ny, vx: nvx, vy: nvy, diamonds: p.diamonds + earned };
      });

      while (currentDiamonds.length < 14) {
        currentDiamonds.push(...spawnDiamonds(1, nextDiamondId++));
      }

      setPetsState(currentPets);
      setDiamonds(currentDiamonds);

      if (now >= roundEndAt) {
        // End of round: eliminate 1 pet with the fewest diamonds
        const aliveList = currentPets.filter((p) => p.alive);
        if (aliveList.length > 1) {
          const minScore = Math.min(...aliveList.map((p) => p.diamonds));
          const lowest = aliveList.filter((p) => p.diamonds === minScore);
          const victim = lowest[Math.floor(Math.random() * lowest.length)];

          currentPets = currentPets.map((p) =>
            p.participant.id === victim.participant.id ? { ...p, alive: false } : { ...p, diamonds: 0 }
          );
          sound.playEliminate();
          setAnnouncement(
            `${victim.participant.displayName} collected the fewest (${victim.diamonds}) and was eliminated!`
          );
        }

        const survivors = currentPets.filter((p) => p.alive);
        if (survivors.length <= 1) {
          const champ = survivors[0]?.participant || participants[0];
          setPetsState(currentPets);
          setWinner(champ);
          setStatus('finished');
          onGameEnd?.({
            game: 'diamond-rush',
            winnerUsername: champ.displayName,
            winnerPetName: champ.pet.name,
            winnerVariant: champ.variant,
            prize: settings.winnerPrize,
            participantCount: participants.length,
            details: `Won Diamond Rush after ${round} rounds!`,
          });
          return;
        }

        round += 1;
        setRoundNum(round);
        roundEndAt = now + roundSecs * 1000;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const resetGame = () => {
    stopLoop();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setTimeLeft(0);
    setAnnouncement('');
    setPetsState(initPets(participants));
    setDiamonds(spawnDiamonds(14));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => stopLoop, []);

  const aliveCount = petsState.filter((p) => p.alive).length;

  return (
    <div className="env-diamonds game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Gem size={20} />
          <span>DIAMOND RUSH</span>
        </div>

        <div className="royale-counter">
          ROUND {roundNum} ({timeLeft}s) • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-blue"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={16} />
              Start Rush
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
          Add at least 2 participants to start Diamond Rush!
        </div>
      ) : (
        <div className="diamond-arena">
          {diamonds.map((d) => (
            <div
              key={d.id}
              className={`diamond-gem ${d.value > 1 ? 'gem-giant' : ''}`}
              style={{ left: `${d.x}%`, top: `${d.y}%` }}
            >
              <Gem size={d.value > 1 ? 24 : 16} />
            </div>
          ))}

          {petsState.map((p) => (
            <div
              key={p.participant.id}
              className={`rush-pet ${p.alive ? 'alive' : 'eliminated'}`}
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            >
              <span className="pet-username-tag">
                {p.participant.displayName} ({p.diamonds})
              </span>
              <PetSprite
                pet={p.participant.pet}
                variant={p.participant.variant}
                size={46}
                animateBounce={p.alive && status === 'playing'}
              />
            </div>
          ))}
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Richest Pet in the Diamond Vault!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
