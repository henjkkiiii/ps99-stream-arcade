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
  onRequestStart,
  onGameEnd,
}) => {
  const [mode, setMode] = useState<'elim' | 'instant'>('elim');
  const [activeList, setActiveList] = useState<Participant[]>(participants);
  const [status, setStatus] = useState<'idle' | 'spinning' | 'finished'>('idle');
  const [announcement, setAnnouncement] = useState(
    'Spin the wheel — whoever the gold pointer lands on is eliminated until 1 winner remains!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const nextSpinTimerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const activeListRef = useRef<Participant[]>(participants);
  const modeRef = useRef<'elim' | 'instant'>(mode);
  const speedRef = useRef(1);
  const prizeRef = useRef(settings.winnerPrize);
  const totalCountRef = useRef(participants.length);
  const onGameEndRef = useRef(onGameEnd);

  modeRef.current = mode;
  speedRef.current =
    settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.72 : 1;
  prizeRef.current = settings.winnerPrize;
  totalCountRef.current = participants.length;
  onGameEndRef.current = onGameEnd;

  useEffect(() => {
    if (status === 'idle') {
      activeListRef.current = participants;
      setActiveList(participants);
    }
  }, [participants, status]);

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
    duration: 6800,
    lastSlice: -1,
    highlightId: null as string | null,
    highlightText: '',
  });

  const triggerSingleSpin = () => {
    const st = wheelRef.current;
    st.highlightId = null;
    st.highlightText = '';
    st.spinning = true;
    st.startAngle = st.angle;
    st.targetDelta = (7 + Math.random() * 4) * Math.PI * 2;
    st.startTime = performance.now();
    st.duration = 6800 * speedRef.current;
    st.lastSlice = -1;
  };

  // Single persistent 60fps canvas loop (never tears down on elimination!)
  useEffect(() => {
    let alive = true;
    const render = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(render);

      const st = wheelRef.current;
      const list = activeListRef.current;
      const count = list.length;

      if (st.spinning && count >= 2) {
        const t = Math.min(1, (now - st.startTime) / st.duration);
        const eased = 1 - Math.pow(1 - t, 4.5);
        st.angle = st.startAngle + st.targetDelta * eased;

        const sliceRad = (Math.PI * 2) / count;
        const norm = (((-Math.PI / 2 - st.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const curSlice = Math.floor(norm / sliceRad) % count;
        if (curSlice !== st.lastSlice) {
          st.lastSlice = curSlice;
          sound.playTick(t < 0.7 ? 100 : 0);
        }

        if (t >= 1) {
          st.spinning = false;
          const picked = list[curSlice];

          if (modeRef.current === 'instant') {
            setWinner(picked);
            setStatus('finished');
            onGameEndRef.current?.({
              game: 'pet-wheel',
              winnerUsername: picked.displayName,
              winnerPetName: picked.pet.name,
              winnerVariant: picked.variant,
              prize: prizeRef.current,
              participantCount: totalCountRef.current,
              details: `Selected by the Neon Pet Wheel (${totalCountRef.current} entries)!`,
            });
          } else {
            // Pause & highlight the landed slice clearly for 2.3s BEFORE removing it!
            sound.playEliminate();
            st.highlightId = picked.id;
            st.highlightText = `ELIMINATED: ${picked.displayName}`;
            const remaining = list.filter((p) => p.id !== picked.id);

            if (remaining.length <= 1) {
              const champ = remaining[0] || picked;
              setAnnouncement(`ELIMINATED: ${picked.displayName} — ${champ.displayName} WINS!`);
              nextSpinTimerRef.current = window.setTimeout(() => {
                activeListRef.current = remaining;
                setActiveList(remaining);
                setWinner(champ);
                setStatus('finished');
                onGameEndRef.current?.({
                  game: 'pet-wheel',
                  winnerUsername: champ.displayName,
                  winnerPetName: champ.pet.name,
                  winnerVariant: champ.variant,
                  prize: prizeRef.current,
                  participantCount: totalCountRef.current,
                  details: 'Last pet standing on the Elimination Wheel!',
                });
              }, 2200 * speedRef.current);
            } else {
              setAnnouncement(`ELIMINATED: ${picked.displayName}! (${remaining.length} remaining)`);
              nextSpinTimerRef.current = window.setTimeout(() => {
                activeListRef.current = remaining;
                setActiveList(remaining);
                triggerSingleSpin();
              }, 2400 * speedRef.current);
            }
          }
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

      if (count >= 1 && radius > 20) {
        const sliceRad = (Math.PI * 2) / count;

        ctx.save();
        ctx.shadowColor = 'rgba(56, 217, 255, 0.45)';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#38d9ff';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();

        for (let i = 0; i < count; i++) {
          const a0 = st.angle + i * sliceRad;
          const a1 = a0 + sliceRad;
          const isHighlighted = st.highlightId === list[i].id;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, a0, a1);
          ctx.closePath();
          ctx.fillStyle = isHighlighted ? '#ff4757' : SLICE_PALETTE[i % SLICE_PALETTE.length];
          ctx.fill();
          ctx.strokeStyle = isHighlighted ? '#ffc531' : '#0b0d14';
          ctx.lineWidth = isHighlighted ? 4 : 2;
          ctx.stroke();

          const mid = a0 + sliceRad / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(mid);

          const img = imgCacheRef.current.get(list[i].id);
          const imgDist = radius * 0.72;
          const imgSize = count > 14 ? 22 : 30;
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, imgDist - imgSize / 2, -imgSize / 2, imgSize, imgSize);
          }

          ctx.font = `700 ${count > 14 ? 10 : 12}px Inter, sans-serif`;
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'right';
          ctx.fillText(list[i].displayName.slice(0, 12), radius * 0.56, 4);
          ctx.restore();
        }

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

        // Highlighted landed banner on wheel while paused
        if (st.highlightText) {
          ctx.save();
          ctx.fillStyle = 'rgba(11, 13, 20, 0.92)';
          ctx.strokeStyle = '#ff4757';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(cx - 135, cy - 22, 270, 44, 12);
          ctx.fill();
          ctx.stroke();
          ctx.font = '800 15px Poppins, sans-serif';
          ctx.fillStyle = '#ff4757';
          ctx.textAlign = 'center';
          ctx.fillText(st.highlightText, cx, cy + 6);
          ctx.restore();
        }
      }

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(render);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (nextSpinTimerRef.current) window.clearTimeout(nextSpinTimerRef.current);
    };
  }, []);

  const spinWheel = () => {
    if (participants.length < 2 || wheelRef.current.spinning) return;
    if (nextSpinTimerRef.current) window.clearTimeout(nextSpinTimerRef.current);
    sound.playStart();
    setWinner(null);
    activeListRef.current = participants;
    setActiveList(participants);
    setStatus('spinning');
    setAnnouncement(
      mode === 'elim'
        ? 'ELIMINATION WHEEL • Last pet remaining wins!'
        : 'INSTANT WHEEL • Pointer picks the winner!'
    );
    triggerSingleSpin();
  };

  const resetWheel = () => {
    if (nextSpinTimerRef.current) window.clearTimeout(nextSpinTimerRef.current);
    wheelRef.current.spinning = false;
    activeListRef.current = participants;
    setStatus('idle');
    setWinner(null);
    setActiveList(participants);
    setAnnouncement(
      'Spin the wheel — whoever the gold pointer lands on is eliminated until 1 winner remains!'
    );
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
          ALIVE: <strong>{activeList.length}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <div className="seg-group">
              <button
                className={`seg-btn ${mode === 'elim' ? 'active' : ''}`}
                disabled={status === 'spinning'}
                onClick={() => setMode('elim')}
              >
                Elimination
              </button>
              <button
                className={`seg-btn ${mode === 'instant' ? 'active' : ''}`}
                disabled={status === 'spinning'}
                onClick={() => setMode('instant')}
              >
                Instant Win
              </button>
            </div>
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'spinning'}
              onClick={() => (onRequestStart ? onRequestStart() : spinWheel())}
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

      {announcement && <div className="stage-announcement">{announcement}</div>}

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
