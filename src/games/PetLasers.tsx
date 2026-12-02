import React, { useEffect, useRef, useState } from 'react';
import { Zap, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface LaserPet {
  participant: Participant;
  x: number; // 0.08..0.92
  y: number; // 0.12..0.88
  vx: number;
  vy: number;
  alive: boolean;
}

interface LaserBeam {
  axis: 'h' | 'v';
  pos: number; // 0.14..0.86
  state: 'warning' | 'firing';
}

interface LaserSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

export const PetLasers: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [waveNum, setWaveNum] = useState(0);
  const [aliveCount, setAliveCount] = useState(participants.length);
  const [announcement, setAnnouncement] = useState(
    'Dodge giant neon laser beams across the arena! Survive every laser wave to win the prize!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const lastCmdRef = useRef<number>(0);

  const speedRef = useRef(1);
  const prizeRef = useRef(settings.winnerPrize);
  const totalCountRef = useRef(participants.length);
  const onGameEndRef = useRef(onGameEnd);

  speedRef.current =
    settings.gameSpeed === 'turbo' ? 0.55 : settings.gameSpeed === 'fast' ? 0.78 : 1;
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
    pets: LaserPet[];
    beams: LaserBeam[];
    sparks: LaserSpark[];
    playing: boolean;
    shakeUntil: number;
  }>({
    pets: [],
    beams: [],
    sparks: [],
    playing: false,
    shakeUntil: 0,
  });

  const makePets = (list: Participant[]): LaserPet[] =>
    list.map((p, i) => ({
      participant: p,
      x: 0.14 + ((i * 0.19) % 0.72),
      y: 0.18 + ((i * 0.23) % 0.64),
      vx: (Math.random() - 0.5) * 0.24,
      vy: (Math.random() - 0.5) * 0.24,
      alive: true,
    }));

  useEffect(() => {
    if (status === 'idle') {
      simRef.current = {
        pets: makePets(participants),
        beams: [],
        sparks: [],
        playing: false,
        shakeUntil: 0,
      };
      setAliveCount(participants.length);
      setWaveNum(0);
    }
  }, [participants, status]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  // Persistent 60fps Canvas Loop
  useEffect(() => {
    let alive = true;
    let lastTime = performance.now();

    const loop = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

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

      if (st.playing) {
        for (const p of st.pets) {
          if (!p.alive) continue;
          p.vx += (Math.random() - 0.5) * 0.45 * dt;
          p.vy += (Math.random() - 0.5) * 0.45 * dt;

          // Subtle dodge away from warning beams
          for (const b of st.beams) {
            if (b.state !== 'warning') continue;
            if (b.axis === 'h' && Math.abs(p.y - b.pos) < 0.1) {
              p.vy += (p.y < b.pos ? -0.35 : 0.35) * dt;
            }
            if (b.axis === 'v' && Math.abs(p.x - b.pos) < 0.1) {
              p.vx += (p.x < b.pos ? -0.35 : 0.35) * dt;
            }
          }

          const spd = Math.hypot(p.vx, p.vy);
          if (spd > 0.28) {
            p.vx = (p.vx / spd) * 0.28;
            p.vy = (p.vy / spd) * 0.28;
          }

          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < 0.07) { p.x = 0.07; p.vx = Math.abs(p.vx); }
          if (p.x > 0.93) { p.x = 0.93; p.vx = -Math.abs(p.vx); }
          if (p.y < 0.12) { p.y = 0.12; p.vy = Math.abs(p.vy); }
          if (p.y > 0.88) { p.y = 0.88; p.vy = -Math.abs(p.vy); }
        }
      }

      st.sparks = st.sparks
        .map((s) => ({ ...s, x: s.x + s.vx * dt, y: s.y + s.vy * dt, life: s.life - dt * 2.2 }))
        .filter((s) => s.life > 0);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (now < st.shakeUntil) {
        ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      }
      ctx.clearRect(0, 0, w, h);

      // Cyber grid
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.07)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 44) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 44) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }

      // Draw Laser Beams
      for (const b of st.beams) {
        ctx.save();
        if (b.state === 'warning') {
          const pulse = 0.4 + Math.sin(now * 0.025) * 0.35;
          ctx.strokeStyle = `rgba(255, 197, 49, ${pulse})`;
          ctx.lineWidth = 4;
          ctx.setLineDash([12, 8]);
          ctx.beginPath();
          if (b.axis === 'h') {
            ctx.moveTo(0, b.pos * h);
            ctx.lineTo(w, b.pos * h);
          } else {
            ctx.moveTo(b.pos * w, 0);
            ctx.lineTo(b.pos * w, h);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // FIRING LASER!
          ctx.shadowColor = '#ff4757';
          ctx.shadowBlur = 24;
          ctx.strokeStyle = 'rgba(255, 71, 87, 0.85)';
          ctx.lineWidth = 30;
          ctx.beginPath();
          if (b.axis === 'h') {
            ctx.moveTo(0, b.pos * h);
            ctx.lineTo(w, b.pos * h);
          } else {
            ctx.moveTo(b.pos * w, 0);
            ctx.lineTo(b.pos * w, h);
          }
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 9;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Sparks
      for (const s of st.sparks) {
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Pets
      for (const p of st.pets) {
        if (!p.alive) continue;
        const px = p.x * w;
        const py = p.y * h;
        const img = imgCacheRef.current.get(p.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 21, py - 21, 42, 42);
        } else {
          ctx.fillStyle = '#38d9ff';
          ctx.beginPath();
          ctx.arc(px, py, 16, 0, Math.PI * 2);
          ctx.fill();
        }

        const label = p.participant.displayName.slice(0, 12);
        ctx.font = '700 10.5px Inter, sans-serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(8, 9, 15, 0.88)';
        ctx.fillRect(px - tw / 2, py - 36, tw, 15);
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(label, px, py - 25);
      }

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      clearTimers();
    };
  }, []);

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimers();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAliveCount(participants.length);

    simRef.current = {
      pets: makePets(participants),
      beams: [],
      sparks: [],
      playing: true,
      shakeUntil: 0,
    };

    let wave = 1;

    const runWave = () => {
      const st = simRef.current;
      const alivePets = st.pets.filter((p) => p.alive);
      if (alivePets.length <= 1) {
        st.playing = false;
        const champ = alivePets[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEndRef.current?.({
          game: 'pet-lasers',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: prizeRef.current,
          participantCount: totalCountRef.current,
          details: `Survived ${wave} Laser Waves!`,
        });
        return;
      }

      setWaveNum(wave);
      const beamCount = Math.min(3, 1 + Math.floor(wave / 2));
      const newBeams: LaserBeam[] = Array.from({ length: beamCount }, (_, i) => ({
        axis: i % 2 === 0 ? 'h' : 'v',
        pos: 0.16 + Math.random() * 0.68,
        state: 'warning',
      }));
      st.beams = newBeams;
      setAnnouncement(`WAVE ${wave} • WARNING! ${beamCount} Laser${beamCount > 1 ? 's' : ''} locking on!`);
      sound.playTick();

      const tFire = window.setTimeout(() => {
        st.beams = newBeams.map((b) => ({ ...b, state: 'firing' }));
        st.shakeUntil = performance.now() + 450;
        sound.playScare();

        // Check zapped pets
        const isHit = (p: LaserPet) =>
          newBeams.some((b) =>
            b.axis === 'h' ? Math.abs(p.y - b.pos) < 0.085 : Math.abs(p.x - b.pos) < 0.075
          );

        const survivorsIfZapped = alivePets.filter((p) => !isHit(p));
        const zappedNames: string[] = [];

        if (survivorsIfZapped.length === 0) {
          // Spare 1 lucky survivor
          const lucky = alivePets[Math.floor(Math.random() * alivePets.length)];
          for (const p of alivePets) {
            if (p.participant.id !== lucky.participant.id) {
              p.alive = false;
              zappedNames.push(p.participant.displayName);
            }
          }
        } else {
          for (const p of alivePets) {
            if (isHit(p)) {
              p.alive = false;
              zappedNames.push(p.participant.displayName);
              for (let s = 0; s < 8; s++) {
                st.sparks.push({
                  x: p.x,
                  y: p.y,
                  vx: (Math.random() - 0.5) * 0.4,
                  vy: (Math.random() - 0.5) * 0.4,
                  color: '#ff4757',
                  life: 1,
                });
              }
            }
          }
        }

        const remaining = st.pets.filter((p) => p.alive);
        setAliveCount(remaining.length);
        if (zappedNames.length > 0) {
          setAnnouncement(`ZAPPED! Eliminated: ${zappedNames.join(', ')} (${remaining.length} left)`);
        } else {
          setAnnouncement(`EVERYONE DODGED WAVE ${wave}! Next wave incoming...`);
        }

        const tClear = window.setTimeout(() => {
          st.beams = [];
          if (remaining.length <= 1) {
            st.playing = false;
            const champ = remaining[0]?.participant || participants[0];
            setWinner(champ);
            setStatus('finished');
            onGameEndRef.current?.({
              game: 'pet-lasers',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: prizeRef.current,
              participantCount: totalCountRef.current,
              details: `Survived ${wave} Laser Waves!`,
            });
          } else {
            wave += 1;
            const tNext = window.setTimeout(runWave, 1500 * speedRef.current);
            timersRef.current.push(tNext);
          }
        }, 700 * speedRef.current);
        timersRef.current.push(tClear);
      }, 1700 * speedRef.current);

      timersRef.current.push(tFire);
    };

    const t0 = window.setTimeout(runWave, 900 * speedRef.current);
    timersRef.current.push(t0);
  };

  const resetGame = () => {
    clearTimers();
    setStatus('idle');
    setWinner(null);
    setWaveNum(0);
    setAnnouncement(
      'Dodge giant neon laser beams across the arena! Survive every laser wave to win the prize!'
    );
    simRef.current.playing = false;
    simRef.current.beams = [];
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Zap size={18} />
          <span>LASER DODGE</span>
        </div>

        <div className="royale-counter">
          WAVE <strong>{waveNum}</strong> • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={() => (onRequestStart ? onRequestStart() : startGame())}
            >
              <Play size={15} />
              Fire Lasers
            </button>
            <button className="btn-chunky btn-slate" onClick={resetGame}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to start Pet Laser Dodge!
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
          subtitle={`Survived ${waveNum} Laser Waves!`}
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
