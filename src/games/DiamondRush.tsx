import React, { useEffect, useRef, useState } from 'react';
import { Gem, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface RushPet {
  participant: Participant;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  vx: number;
  vy: number;
  diamonds: number;
  alive: boolean;
  trail: Array<{ x: number; y: number }>;
}

interface DiamondNode {
  id: number;
  x: number;
  y: number;
  value: number;
  phase: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number; // 1 -> 0
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

export const DiamondRush: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [aliveCount, setAliveCount] = useState(participants.length);
  const [announcement, setAnnouncement] = useState(
    'Pets race to collect glowing diamonds — the lowest collector each round (red ring) is eliminated!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastSecRef = useRef<number>(-1);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;
  const roundSecs = Math.max(4, Math.round((settings.roundDurationSec || 7) * speedMult));

  // Preload pet images for canvas rendering
  useEffect(() => {
    for (const p of participants) {
      const url = getPetImageUrl(p.pet, p.variant);
      if (url && !imgCacheRef.current.has(p.id)) {
        const img = new Image();
        img.src = url;
        imgCacheRef.current.set(p.id, img);
      }
    }
  }, [participants]);

  const stateRef = useRef<{
    pets: RushPet[];
    diamonds: DiamondNode[];
    popups: FloatingPopup[];
    sparks: SparkParticle[];
    round: number;
    roundEndAt: number;
    playing: boolean;
    nextGemId: number;
  }>({
    pets: [],
    diamonds: [],
    popups: [],
    sparks: [],
    round: 0,
    roundEndAt: 0,
    playing: false,
    nextGemId: 100,
  });

  const makeDiamonds = (count: number, startId = 1): DiamondNode[] =>
    Array.from({ length: count }, (_, i) => {
      const roll = Math.random();
      const value = roll < 0.08 ? 5 : roll < 0.28 ? 3 : 1;
      return {
        id: startId + i,
        x: 0.08 + Math.random() * 0.84,
        y: 0.12 + Math.random() * 0.76,
        value,
        phase: Math.random() * Math.PI * 2,
      };
    });

  const makePets = (list: Participant[]): RushPet[] =>
    list.map((p, i) => ({
      participant: p,
      x: 0.12 + ((i * 0.17) % 0.76),
      y: 0.18 + ((i * 0.23) % 0.64),
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      diamonds: 0,
      alive: true,
      trail: [],
    }));

  useEffect(() => {
    if (status === 'idle') {
      stateRef.current = {
        pets: makePets(participants),
        diamonds: makeDiamonds(16, 1),
        popups: [],
        sparks: [],
        round: 0,
        roundEndAt: 0,
        playing: false,
        nextGemId: 100,
      };
      setAliveCount(participants.length);
      setRoundNum(0);
      setTimeLeft(0);
      setAnnouncement('');
    }
  }, [participants, status]);

  // 60fps Canvas Render + Simulation Loop
  useEffect(() => {
    let alive = true;
    let lastTime = performance.now();

    const loop = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(loop);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const st = stateRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;

      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      // Simulation update when playing
      if (st.playing) {
        const nextSec = Math.max(0, Math.ceil((st.roundEndAt - now) / 1000));
        if (nextSec !== lastSecRef.current) {
          lastSecRef.current = nextSec;
          setTimeLeft(nextSec);
        }

        for (const pet of st.pets) {
          if (!pet.alive) continue;

          // Steer toward nearest diamond
          let target: DiamondNode | null = null;
          let bestDist = Infinity;
          for (const d of st.diamonds) {
            const dist = Math.hypot(d.x - pet.x, d.y - pet.y);
            if (dist < bestDist) {
              bestDist = dist;
              target = d;
            }
          }

          if (target) {
            const dx = target.x - pet.x;
            const dy = target.y - pet.y;
            const len = Math.max(0.01, Math.hypot(dx, dy));
            const speed = 0.28 / speedMult;
            pet.vx = pet.vx * 0.86 + (dx / len) * speed * 0.14 + (Math.random() - 0.5) * 0.04;
            pet.vy = pet.vy * 0.86 + (dy / len) * speed * 0.14 + (Math.random() - 0.5) * 0.04;
          }

          pet.trail.push({ x: pet.x, y: pet.y });
          if (pet.trail.length > 8) pet.trail.shift();

          pet.x = Math.max(0.05, Math.min(0.95, pet.x + pet.vx * dt));
          pet.y = Math.max(0.1, Math.min(0.9, pet.y + pet.vy * dt));

          // Pickup check
          for (let i = st.diamonds.length - 1; i >= 0; i--) {
            const d = st.diamonds[i];
            if (Math.hypot((d.x - pet.x) * w, (d.y - pet.y) * h) < 28) {
              pet.diamonds += d.value;
              sound.playTick(d.value > 1 ? 260 : 120);
              st.popups.push({
                x: d.x,
                y: d.y,
                text: `+${d.value}`,
                color: d.value > 1 ? '#ffc531' : '#38d9ff',
                life: 1,
              });
              for (let s = 0; s < 6; s++) {
                st.sparks.push({
                  x: d.x,
                  y: d.y,
                  vx: (Math.random() - 0.5) * 0.22,
                  vy: (Math.random() - 0.5) * 0.22,
                  color: d.value > 1 ? '#ec4899' : '#38d9ff',
                  life: 1,
                });
              }
              st.diamonds.splice(i, 1);
            }
          }
        }

        while (st.diamonds.length < 16) {
          st.diamonds.push(...makeDiamonds(1, st.nextGemId++));
        }

        // End of round check
        if (now >= st.roundEndAt) {
          const aliveList = st.pets.filter((p) => p.alive);
          if (aliveList.length > 1) {
            const minScore = Math.min(...aliveList.map((p) => p.diamonds));
            const lowest = aliveList.filter((p) => p.diamonds === minScore);
            const victim = lowest[Math.floor(Math.random() * lowest.length)];
            victim.alive = false;
            sound.playEliminate();
            setAnnouncement(
              `${victim.participant.displayName} had the fewest (${victim.diamonds}) and was eliminated!`
            );
            for (const p of st.pets) {
              if (p.alive) p.diamonds = 0;
            }
          }

          const survivors = st.pets.filter((p) => p.alive);
          setAliveCount(survivors.length);

          if (survivors.length <= 1) {
            st.playing = false;
            const champ = survivors[0]?.participant || participants[0];
            setWinner(champ);
            setStatus('finished');
            onGameEnd?.({
              game: 'diamond-rush',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: settings.winnerPrize,
              participantCount: participants.length,
              details: `Won Diamond Rush after ${st.round} rounds!`,
            });
          } else {
            st.round += 1;
            setRoundNum(st.round);
            st.roundEndAt = now + roundSecs * 1000;
          }
        }
      }

      // Update particles & popups
      st.popups = st.popups
        .map((p) => ({ ...p, y: p.y - 0.08 * dt, life: p.life - dt * 1.4 }))
        .filter((p) => p.life > 0);
      st.sparks = st.sparks
        .map((s) => ({
          ...s,
          x: s.x + s.vx * dt,
          y: s.y + s.vy * dt,
          life: s.life - dt * 2.2,
        }))
        .filter((s) => s.life > 0);

      // Render Canvas
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle arena grid
      ctx.strokeStyle = 'rgba(56, 217, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Draw Diamonds
      for (const d of st.diamonds) {
        const px = d.x * w;
        const py = d.y * h + Math.sin(now * 0.005 + d.phase) * 3;
        const r = d.value >= 5 ? 14 : d.value > 1 ? 10.5 : 7;
        const col = d.value >= 5 ? '#ffc531' : d.value > 1 ? '#ec4899' : '#38d9ff';
        ctx.save();
        ctx.translate(px, py);
        ctx.shadowColor = col;
        ctx.shadowBlur = d.value >= 5 ? 18 : 12;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.85, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Draw Sparks
      for (const s of st.sparks) {
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Determine lowest alive score for danger ring
      const alivePets = st.pets.filter((p) => p.alive);
      const minAliveDiamonds =
        alivePets.length > 1 ? Math.min(...alivePets.map((p) => p.diamonds)) : -1;

      // Draw Pets
      for (const p of st.pets) {
        if (!p.alive) continue;
        const px = p.x * w;
        const py = p.y * h;

        // Motion trail
        if (st.playing && p.trail.length > 1) {
          ctx.beginPath();
          p.trail.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
            else ctx.lineTo(pt.x * w, pt.y * h);
          });
          ctx.strokeStyle = 'rgba(56, 217, 255, 0.25)';
          ctx.lineWidth = 4;
          ctx.stroke();
        }

        // Danger ring if currently lowest
        if (st.playing && p.diamonds === minAliveDiamonds) {
          ctx.strokeStyle = 'rgba(255, 71, 87, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(px, py, 26 + Math.sin(now * 0.01) * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        const img = imgCacheRef.current.get(p.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 22, py - 22, 44, 44);
        } else {
          ctx.fillStyle = '#4f6bff';
          ctx.beginPath();
          ctx.arc(px, py, 18, 0, Math.PI * 2);
          ctx.fill();
        }

        // Username & diamond count tag
        const label = `${p.participant.displayName} • ${p.diamonds}`;
        ctx.font = '700 11px Inter, sans-serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(11, 13, 20, 0.88)';
        ctx.fillRect(px - tw / 2, py - 38, tw, 16);
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(label, px, py - 26);
      }

      // Draw Floating Popups
      for (const pop of st.popups) {
        ctx.globalAlpha = Math.max(0, pop.life);
        ctx.font = '800 14px Poppins, sans-serif';
        ctx.fillStyle = pop.color;
        ctx.textAlign = 'center';
        ctx.fillText(pop.text, pop.x * w, pop.y * h);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [participants, roundSecs, speedMult, settings.winnerPrize]);

  const startGame = () => {
    if (participants.length < 2) return;
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('Collect Diamonds! Lowest count each round is eliminated!');
    setAliveCount(participants.length);
    setRoundNum(1);

    stateRef.current = {
      pets: makePets(participants),
      diamonds: makeDiamonds(18, 1),
      popups: [],
      sparks: [],
      round: 1,
      roundEndAt: performance.now() + roundSecs * 1000,
      playing: true,
      nextGemId: 100,
    };
  };

  const resetGame = () => {
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setTimeLeft(0);
    setAnnouncement('');
    stateRef.current.playing = false;
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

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
              onClick={() => (onRequestStart ? onRequestStart() : startGame())}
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
          <canvas ref={canvasRef} className="arena-canvas" />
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
