import React, { useEffect, useRef, useState } from 'react';
import { Disc, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const SLICE_PALETTE = [
  '#4f6bff',
  '#8b5cf6',
  '#ec4899',
  '#0ea5e9',
  '#14b8a6',
  '#f59e0b',
  '#ef4444',
  '#22c55e',
];

export const PetWheel: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'spinning' | 'finished'>('idle');
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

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

  const wheelRef = useRef({
    angle: 0,
    spinning: false,
    startAngle: 0,
    targetDelta: 0,
    startTime: 0,
    duration: 5000,
    lastSlice: -1,
  });

  useEffect(() => {
    let alive = true;
    const render = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(render);

      const st = wheelRef.current;
      const count = participants.length;

      if (st.spinning && count >= 2) {
        const t = Math.min(1, (now - st.startTime) / st.duration);
        const eased = 1 - Math.pow(1 - t, 4.5);
        st.angle = st.startAngle + st.targetDelta * eased;

        const sliceRad = (Math.PI * 2) / count;
        // Pointer is at top (-PI/2)
        const norm = (((-Math.PI / 2 - st.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const curSlice = Math.floor(norm / sliceRad) % count;
        if (curSlice !== st.lastSlice) {
          st.lastSlice = curSlice;
          sound.playTick(t < 0.7 ? 100 : 0);
        }

        if (t >= 1) {
          st.spinning = false;
          const winP = participants[curSlice];
          setWinner(winP);
          setStatus('finished');
          onGameEnd?.({
            game: 'pet-wheel',
            winnerUsername: winP.displayName,
            winnerPetName: winP.pet.name,
            winnerVariant: winP.variant,
            prize: settings.winnerPrize,
            participantCount: count,
            details: `Selected by the Neon Pet Wheel (${count} entries)!`,
          });
        }
      }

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

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 + 8;
      const radius = Math.min(w, h) * 0.41;

      if (count >= 2 && radius > 20) {
        const sliceRad = (Math.PI * 2) / count;

        // Outer neon ring
        ctx.save();
        ctx.shadowColor = 'rgba(56, 217, 255, 0.45)';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#38d9ff';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();

        // Draw wedges
        for (let i = 0; i < count; i++) {
          const a0 = st.angle + i * sliceRad;
          const a1 = a0 + sliceRad;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, a0, a1);
          ctx.closePath();
          ctx.fillStyle = SLICE_PALETTE[i % SLICE_PALETTE.length];
          ctx.fill();
          ctx.strokeStyle = '#0b0d14';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Pet & Name along wedge
          const mid = a0 + sliceRad / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(mid);

          const img = imgCacheRef.current.get(participants[i].id);
          const imgDist = radius * 0.72;
          const imgSize = count > 14 ? 22 : 30;
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, imgDist - imgSize / 2, -imgSize / 2, imgSize, imgSize);
          }

          ctx.font = `700 ${count > 14 ? 10 : 12}px Inter, sans-serif`;
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'right';
          ctx.fillText(
            participants[i].displayName.slice(0, 12),
            radius * 0.56,
            4
          );
          ctx.restore();
        }

        // Center hub
        ctx.beginPath();
        ctx.arc(cx, cy, 28, 0, Math.PI * 2);
        ctx.fillStyle = '#12151f';
        ctx.fill();
        ctx.strokeStyle = '#ffc531';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.font = '800 12px Poppins, sans-serif';
        ctx.fillStyle = '#ffc531';
        ctx.textAlign = 'center';
        ctx.fillText('PS99', cx, cy + 4);

        // Top Gold Pointer
        ctx.beginPath();
        ctx.moveTo(cx, cy - radius + 12);
        ctx.lineTo(cx - 13, cy - radius - 14);
        ctx.lineTo(cx + 13, cy - radius - 14);
        ctx.closePath();
        ctx.fillStyle = '#ffc531';
        ctx.fill();
        ctx.strokeStyle = '#0b0d14';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(render);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [participants, settings.winnerPrize]);

  const spinWheel = () => {
    if (participants.length < 2 || wheelRef.current.spinning) return;
    sound.playStart();
    setWinner(null);
    setStatus('spinning');

    const st = wheelRef.current;
    st.spinning = true;
    st.startAngle = st.angle;
    st.targetDelta = (6 + Math.random() * 4) * Math.PI * 2;
    st.startTime = performance.now();
    st.duration = 5400 * speedMult;
    st.lastSlice = -1;
  };

  const resetWheel = () => {
    wheelRef.current.spinning = false;
    setStatus('idle');
    setWinner(null);
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') spinWheel();
    if (command.type === 'RESET_GAME') resetWheel();
  }, [command]);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Disc size={18} />
          <span>PET WHEEL</span>
        </div>

        <div className="royale-counter">
          <strong>{participants.length}</strong> ENTRIES ON WHEEL
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'spinning'}
              onClick={spinWheel}
            >
              <Play size={15} />
              Spin Wheel
            </button>
            <button className="btn-chunky btn-slate" onClick={resetWheel}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to spin the Neon Pet Wheel!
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
          subtitle="Chosen by the Neon Pet Wheel!"
          onPlayAgain={resetWheel}
          isStage={isStage}
        />
      )}
    </div>
  );
};
