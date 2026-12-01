import React, { useEffect, useRef, useState } from 'react';
import { Mountain, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface Climber {
  participant: Participant;
  alt: number; // 0.04 to 1.0
  laneX: number; // 0.08 to 0.92
  tag: string;
  tagColor: string;
  tagUntil: number;
  stumbleUntil: number;
}

interface MountainSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

export const PetMountain: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'climbing' | 'finished'>('idle');
  const [leaders, setLeaders] = useState<Array<{ id: string; name: string }>>([]);
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 1.8 : settings.gameSpeed === 'fast' ? 1.35 : 1;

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
    climbers: Climber[];
    sparks: MountainSpark[];
    climbing: boolean;
  }>({
    climbers: [],
    sparks: [],
    climbing: false,
  });

  const makeClimbers = (list: Participant[]): Climber[] =>
    list.map((p, i) => ({
      participant: p,
      alt: 0.06,
      laneX: 0.1 + ((i + 0.5) / Math.max(1, list.length)) * 0.8,
      tag: '',
      tagColor: '#38d9ff',
      tagUntil: 0,
      stumbleUntil: 0,
    }));

  useEffect(() => {
    if (status === 'idle') {
      stateRef.current = {
        climbers: makeClimbers(participants),
        sparks: [],
        climbing: false,
      };
      setLeaders([]);
      setAnnouncement('');
    }
  }, [participants, status]);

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

      if (st.climbing) {
        let summitWinner: Participant | null = null;

        for (const c of st.climbers) {
          if (now < c.stumbleUntil) continue;

          let delta = (0.06 + Math.random() * 0.09) * speedMult * dt;
          const ev = Math.random();
          if (ev < 0.014 && c.alt > 0.2 && c.alt < 0.9) {
            delta = -(0.05 + Math.random() * 0.05);
            c.tag = 'SLIP!';
            c.tagColor = '#ff4757';
            c.tagUntil = now + 700;
            c.stumbleUntil = now + 520;
            sound.playEliminate();
            setAnnouncement(`${c.participant.displayName} hit a falling boulder!`);
            for (let s = 0; s < 6; s++) {
              st.sparks.push({
                x: c.laneX,
                y: 1 - c.alt,
                vx: (Math.random() - 0.5) * 0.25,
                vy: (Math.random() - 0.5) * 0.25,
                color: '#ff4757',
                life: 1,
              });
            }
          } else if (ev > 0.98) {
            delta += 0.075;
            c.tag = 'BOOST!';
            c.tagColor = '#22d37a';
            c.tagUntil = now + 700;
            sound.playBounce();
            for (let s = 0; s < 6; s++) {
              st.sparks.push({
                x: c.laneX,
                y: 1 - c.alt,
                vx: (Math.random() - 0.5) * 0.2,
                vy: 0.12 + Math.random() * 0.15,
                color: '#22d37a',
                life: 1,
              });
            }
          }

          c.alt = Math.max(0.05, Math.min(0.95, c.alt + delta));
          if (c.alt >= 0.95 && !summitWinner) {
            summitWinner = c.participant;
          }
        }

        const top3 = [...st.climbers]
          .sort((a, b) => b.alt - a.alt)
          .slice(0, 3)
          .map((c) => ({ id: c.participant.id, name: c.participant.displayName }));
        setLeaders(top3);

        if (summitWinner) {
          st.climbing = false;
          setWinner(summitWinner);
          setStatus('finished');
          onGameEnd?.({
            game: 'pet-mountain',
            winnerUsername: summitWinner.displayName,
            winnerPetName: summitWinner.pet.name,
            winnerVariant: summitWinner.variant,
            prize: settings.winnerPrize,
            participantCount: participants.length,
            details: 'First pet to reach the 1,000m Summit!',
          });
        }
      }

      st.sparks = st.sparks
        .map((s) => ({
          ...s,
          x: s.x + s.vx * dt,
          y: s.y + s.vy * dt,
          life: s.life - dt * 2.1,
        }))
        .filter((s) => s.life > 0);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Altitude milestone lines
      const milestones = [
        { alt: 0.95, label: 'SUMMIT 1000m', color: '#ffc531' },
        { alt: 0.72, label: '750m', color: 'rgba(56, 217, 255, 0.28)' },
        { alt: 0.50, label: '500m', color: 'rgba(56, 217, 255, 0.28)' },
        { alt: 0.28, label: '250m', color: 'rgba(56, 217, 255, 0.28)' },
      ];

      for (const m of milestones) {
        const y = (1 - m.alt) * h;
        ctx.strokeStyle = m.color;
        ctx.lineWidth = m.alt === 0.95 ? 3 : 1;
        ctx.setLineDash(m.alt === 0.95 ? [] : [6, 6]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '700 11px JetBrains Mono, monospace';
        ctx.fillStyle = m.alt === 0.95 ? '#ffc531' : '#7c84a8';
        ctx.textAlign = 'left';
        ctx.fillText(m.label, 12, y - 5);
      }

      // Moving neon platforms
      const shift = Math.sin(now * 0.002) * 0.14;
      const platforms = [
        { x: 0.26 + shift, y: 0.68 },
        { x: 0.64 - shift, y: 0.42 },
      ];
      for (const pf of platforms) {
        ctx.fillStyle = '#4f6bff';
        ctx.fillRect(pf.x * w - 55, pf.y * h, 110, 8);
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

      // Climbers
      for (const c of st.climbers) {
        const px = c.laneX * w;
        const py = (1 - c.alt) * h;

        // Vertical climb beam
        ctx.strokeStyle = 'rgba(79, 107, 255, 0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px, h);
        ctx.lineTo(px, py);
        ctx.stroke();

        const img = imgCacheRef.current.get(c.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 21, py - 21, 42, 42);
        } else {
          ctx.fillStyle = '#38d9ff';
          ctx.beginPath();
          ctx.arc(px, py, 16, 0, Math.PI * 2);
          ctx.fill();
        }

        // Username tag
        const label = c.participant.displayName;
        ctx.font = '700 11px Inter, sans-serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(11, 13, 20, 0.88)';
        ctx.fillRect(px - tw / 2, py - 37, tw, 16);
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(label, px, py - 25);

        if (now < c.tagUntil && c.tag) {
          ctx.font = '800 12px Poppins, sans-serif';
          ctx.fillStyle = c.tagColor;
          ctx.fillText(c.tag, px, py + 32);
        }
      }

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [participants, speedMult, settings.winnerPrize]);

  const startClimb = () => {
    if (participants.length < 2) return;
    sound.playStart();
    setWinner(null);
    setStatus('climbing');
    setAnnouncement('Race to the 1,000m Summit!');
    stateRef.current = {
      climbers: makeClimbers(participants),
      sparks: [],
      climbing: true,
    };
  };

  const resetClimb = () => {
    setStatus('idle');
    setWinner(null);
    setAnnouncement('');
    stateRef.current.climbing = false;
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startClimb();
    if (command.type === 'RESET_GAME') resetClimb();
  }, [command]);

  return (
    <div className="env-mountain game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Mountain size={20} />
          <span>PET MOUNTAIN</span>
        </div>

        <div className="race-leaders">
          {leaders.map((c, i) => (
            <div key={c.id} className="leader-chip">
              <span className="leader-rank">#{i + 1}</span>
              <span>{c.name}</span>
            </div>
          ))}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'climbing'}
              onClick={startClimb}
            >
              <Play size={16} />
              Start Climb
            </button>
            <button className="btn-chunky btn-slate" onClick={resetClimb}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to climb Pet Mountain!
        </div>
      ) : (
        <div className="mountain-slope">
          <canvas ref={canvasRef} className="arena-canvas" />
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Reached the Mountain Summit First!"
          onPlayAgain={resetClimb}
          isStage={isStage}
        />
      )}
    </div>
  );
};
