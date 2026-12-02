import React, { useEffect, useRef, useState } from 'react';
import { Swords, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface SumoBody {
  participant: Participant;
  x: number; // relative to center (-1..1)
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
  fallProgress: number; // 0 when alive, 0->1 when falling into void
  dashCooldown: number;
  powerUntil: number;
  lastHitBy: string | null;
}

interface SumoSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

interface SumoPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export const PetSumo: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'fighting' | 'finished'>('idle');
  const [aliveCount, setAliveCount] = useState(participants.length);
  const [announcement, setAnnouncement] = useState(
    'Pet Sumo Arena! Pets slam & knock each other off the shrinking neon platform — last pet standing wins!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedRef = useRef(1);
  const prizeRef = useRef(settings.winnerPrize);
  const totalCountRef = useRef(participants.length);
  const onGameEndRef = useRef(onGameEnd);

  speedRef.current =
    settings.gameSpeed === 'turbo' ? 1.55 : settings.gameSpeed === 'fast' ? 1.25 : 1;
  prizeRef.current = settings.winnerPrize;
  totalCountRef.current = participants.length;
  onGameEndRef.current = onGameEnd;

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

  const simRef = useRef<{
    bodies: SumoBody[];
    sparks: SumoSpark[];
    popups: SumoPopup[];
    orb: { x: number; y: number } | null;
    nextOrbAt: number;
    arenaRadius: number; // starts 0.88 -> shrinks to 0.24
    fighting: boolean;
    shakeUntil: number;
  }>({
    bodies: [],
    sparks: [],
    popups: [],
    orb: null,
    nextOrbAt: 0,
    arenaRadius: 0.88,
    fighting: false,
    shakeUntil: 0,
  });

  const makeBodies = (list: Participant[]): SumoBody[] =>
    list.map((p, i) => {
      const angle = (i / Math.max(1, list.length)) * Math.PI * 2;
      const dist = 0.45 + (i % 2) * 0.14;
      return {
        participant: p,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        alive: true,
        fallProgress: 0,
        dashCooldown: 0.6 + Math.random() * 1.4,
        powerUntil: 0,
        lastHitBy: null,
      };
    });

  useEffect(() => {
    if (status === 'idle') {
      simRef.current = {
        bodies: makeBodies(participants),
        sparks: [],
        popups: [],
        orb: null,
        nextOrbAt: 0,
        arenaRadius: 0.88,
        fighting: false,
        shakeUntil: 0,
      };
      setAliveCount(participants.length);
    }
  }, [participants, status]);

  // Persistent 60fps Sumo Physics & Render Loop
  useEffect(() => {
    let alive = true;
    let lastTime = performance.now();
    let hitSoundCooldown = 0;

    const loop = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(loop);

      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;
      hitSoundCooldown = Math.max(0, hitSoundCooldown - dt);

      const st = simRef.current;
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

      const scale = Math.min(w, h) * 0.48;
      const cx = w / 2;
      const cy = h / 2;

      if (st.fighting) {
        // Gradually shrink arena over ~75 seconds for guaranteed exciting finale
        st.arenaRadius = Math.max(0.22, st.arenaRadius - 0.0085 * speedRef.current * dt);

        const aliveBodies = st.bodies.filter((b) => b.alive);

        // Spawn Golden Power-Up Orb every ~7s
        if (!st.orb && now > st.nextOrbAt) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * st.arenaRadius * 0.5;
          st.orb = { x: Math.cos(a) * r, y: Math.sin(a) * r };
        }

        // Check orb pickup
        if (st.orb) {
          for (const b of aliveBodies) {
            if (Math.hypot(b.x - st.orb.x, b.y - st.orb.y) < 0.14) {
              b.powerUntil = now + 5500;
              st.orb = null;
              st.nextOrbAt = now + 7500;
              sound.playHatch();
              st.popups.push({ x: b.x, y: b.y, text: 'SUPER SLAM 2x!', color: '#ffc531', life: 1.2 });
              setAnnouncement(`POWER-UP! ${b.participant.displayName} grabbed SUPER SLAM (2x Knockback)!`);
              break;
            }
          }
        }

        // AI steering & dashes
        for (const b of aliveBodies) {
          b.dashCooldown -= dt * speedRef.current;

          // Pull slightly back toward center if near edge
          const distFromCenter = Math.hypot(b.x, b.y);
          if (distFromCenter > st.arenaRadius * 0.72) {
            const pull = 0.75 * dt;
            b.vx -= (b.x / Math.max(0.01, distFromCenter)) * pull;
            b.vy -= (b.y / Math.max(0.01, distFromCenter)) * pull;
          }

          // Dash toward nearest rival!
          if (b.dashCooldown <= 0 && aliveBodies.length > 1) {
            b.dashCooldown = 1.1 + Math.random() * 1.4;
            let nearest: SumoBody | null = null;
            let bestD = Infinity;
            for (const other of aliveBodies) {
              if (other.participant.id === b.participant.id) continue;
              const d = Math.hypot(other.x - b.x, other.y - b.y);
              if (d < bestD) {
                bestD = d;
                nearest = other;
              }
            }
            if (nearest) {
              const dx = nearest.x - b.x;
              const dy = nearest.y - b.y;
              const len = Math.max(0.01, Math.hypot(dx, dy));
              const impulse = 0.65 + Math.random() * 0.35;
              b.vx += (dx / len) * impulse;
              b.vy += (dy / len) * impulse;
            }
          }

          // Friction & integration
          b.vx *= Math.pow(0.45, dt);
          b.vy *= Math.pow(0.45, dt);
          b.x += b.vx * speedRef.current * dt;
          b.y += b.vy * speedRef.current * dt;
        }

        // Elastic Bumper-Car Collisions!
        const hitRadius = 0.135;
        for (let i = 0; i < aliveBodies.length; i++) {
          for (let j = i + 1; j < aliveBodies.length; j++) {
            const a = aliveBodies[i];
            const b = aliveBodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist < hitRadius && dist > 0.001) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (hitRadius - dist) / 2;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const knockA = (0.72 + Math.random() * 0.38) * (now < b.powerUntil ? 1.85 : 1);
              const knockB = (0.72 + Math.random() * 0.38) * (now < a.powerUntil ? 1.85 : 1);
              a.vx -= nx * knockA;
              a.vy -= ny * knockA;
              b.vx += nx * knockB;
              b.vy += ny * knockB;

              a.lastHitBy = b.participant.displayName;
              b.lastHitBy = a.participant.displayName;

              const midX = (a.x + b.x) / 2;
              const midY = (a.y + b.y) / 2;
              for (let s = 0; s < 6; s++) {
                st.sparks.push({
                  x: midX,
                  y: midY,
                  vx: (Math.random() - 0.5) * 1.4,
                  vy: (Math.random() - 0.5) * 1.4,
                  color: s % 2 === 0 ? '#ffc531' : '#38d9ff',
                  life: 1,
                });
              }

              if (hitSoundCooldown <= 0) {
                sound.playPeg();
                hitSoundCooldown = 0.12;
                st.popups.push({
                  x: midX,
                  y: midY,
                  text: Math.random() < 0.5 ? 'BONK!' : 'SLAM!',
                  color: '#ffc531',
                  life: 1,
                });
              }
            }
          }
        }

        // Ring-out check!
        for (const b of aliveBodies) {
          if (Math.hypot(b.x, b.y) > st.arenaRadius + 0.04) {
            b.alive = false;
            b.fallProgress = 0.01;
            st.shakeUntil = now + 350;
            sound.playEliminate();

            const remaining = st.bodies.filter((x) => x.alive);
            setAliveCount(remaining.length);
            const koText = b.lastHitBy
              ? `RING OUT! ${b.lastHitBy} launched ${b.participant.displayName} off the arena!`
              : `RING OUT! ${b.participant.displayName} fell off the arena!`;
            setAnnouncement(koText);

            if (remaining.length <= 1) {
              st.fighting = false;
              const champ = remaining[0]?.participant || b.participant;
              setWinner(champ);
              setStatus('finished');
              onGameEndRef.current?.({
                game: 'pet-sumo',
                winnerUsername: champ.displayName,
                winnerPetName: champ.pet.name,
                winnerVariant: champ.variant,
                prize: prizeRef.current,
                participantCount: totalCountRef.current,
                details: `Last pet standing in Pet Sumo (${totalCountRef.current} fighters)!`,
              });
              break;
            }
          }
        }
      }

      // Update falling bodies, sparks, popups
      for (const b of st.bodies) {
        if (!b.alive && b.fallProgress > 0 && b.fallProgress < 1) {
          b.fallProgress = Math.min(1, b.fallProgress + dt * 1.6);
          b.x += b.vx * dt * 0.4;
          b.y += b.vy * dt * 0.4;
        }
      }
      st.sparks = st.sparks
        .map((s) => ({ ...s, x: s.x + s.vx * dt, y: s.y + s.vy * dt, life: s.life - dt * 2.4 }))
        .filter((s) => s.life > 0);
      st.popups = st.popups
        .map((p) => ({ ...p, y: p.y - 0.18 * dt, life: p.life - dt * 1.5 }))
        .filter((p) => p.life > 0);

      // Render Canvas
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (now < st.shakeUntil) {
        ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
      }

      ctx.clearRect(0, 0, w, h);

      // Outer danger void ring
      const rPx = st.arenaRadius * scale;
      ctx.save();
      ctx.shadowColor = 'rgba(255, 71, 87, 0.45)';
      ctx.shadowBlur = 26;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.fillStyle = '#12151f';
      ctx.fill();
      ctx.strokeStyle = '#ff4757';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // Inner safe ring markings
      ctx.beginPath();
      ctx.arc(cx, cy, rPx * 0.65, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 217, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Golden Power-Up Orb
      if (st.orb && st.fighting) {
        const ox = cx + st.orb.x * scale;
        const oy = cy + st.orb.y * scale;
        ctx.save();
        ctx.shadowColor = '#ffc531';
        ctx.shadowBlur = 20;
        ctx.fillStyle = '#ffc531';
        ctx.beginPath();
        ctx.arc(ox, oy, 11 + Math.sin(now * 0.01) * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '800 10px Poppins, sans-serif';
        ctx.fillStyle = '#0b0d14';
        ctx.textAlign = 'center';
        ctx.fillText('2x', ox, oy + 3.5);
        ctx.restore();
      }

      // Sparks
      for (const s of st.sparks) {
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(cx + s.x * scale, cy + s.y * scale, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Bodies
      for (const b of st.bodies) {
        if (!b.alive && b.fallProgress >= 1) continue;
        const px = cx + b.x * scale;
        const py = cy + b.y * scale;
        const shrink = b.alive ? 1 : Math.max(0.1, 1 - b.fallProgress);
        const size = 44 * shrink;

        ctx.save();
        ctx.translate(px, py);
        if (!b.alive) {
          ctx.globalAlpha = shrink;
          ctx.rotate(b.fallProgress * 6);
        }

        const img = imgCacheRef.current.get(b.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, -size / 2, -size / 2, size, size);
        } else {
          ctx.fillStyle = '#4f6bff';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }

        if (b.alive) {
          ctx.font = '700 10.5px Inter, sans-serif';
          const label = b.participant.displayName.slice(0, 12);
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = 'rgba(8, 9, 15, 0.88)';
          ctx.fillRect(-tw / 2, -34, tw, 15);
          ctx.fillStyle = '#eef1ff';
          ctx.textAlign = 'center';
          ctx.fillText(label, 0, -23);
        }
        ctx.restore();
      }

      // Popups
      for (const p of st.popups) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.font = '800 13px Poppins, sans-serif';
        ctx.fillStyle = p.color;
        ctx.textAlign = 'center';
        ctx.fillText(p.text, cx + p.x * scale, cy + p.y * scale);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const startFight = () => {
    if (participants.length < 2) return;
    sound.playStart();
    setWinner(null);
    setStatus('fighting');
    setAliveCount(participants.length);
    setAnnouncement('SUMO BRAWL STARTED! Slam rivals off the shrinking ring!');
    simRef.current = {
      bodies: makeBodies(participants),
      sparks: [],
      popups: [],
      orb: null,
      nextOrbAt: performance.now() + 4000,
      arenaRadius: 0.88,
      fighting: true,
      shakeUntil: 0,
    };
  };

  const resetFight = () => {
    setStatus('idle');
    setWinner(null);
    setAliveCount(participants.length);
    setAnnouncement(
      'Pet Sumo Arena! Pets slam & knock each other off the shrinking neon platform — last pet standing wins!'
    );
    simRef.current.fighting = false;
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startFight();
    if (command.type === 'RESET_GAME') resetFight();
  }, [command]);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Swords size={18} />
          <span>PET SUMO</span>
        </div>

        <div className="royale-counter">
          ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'fighting'}
              onClick={() => (onRequestStart ? onRequestStart() : startFight())}
            >
              <Play size={15} />
              Start Brawl
            </button>
            <button className="btn-chunky btn-slate" onClick={resetFight}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to start the Pet Sumo Brawl!
        </div>
      ) : (
        <div className="arena-canvas-wrap">
          <canvas ref={canvasRef} className="arena-canvas" />
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="King of the Sumo Ring!"
          onPlayAgain={resetFight}
          isStage={isStage}
        />
      )}
    </div>
  );
};
