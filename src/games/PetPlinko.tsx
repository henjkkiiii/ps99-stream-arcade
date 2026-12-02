import React, { useEffect, useRef, useState } from 'react';
import { CircleDot, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const ROWS = 10;
const MULTS = [50, 15, 5, 2, 1, 0.5, 1, 2, 5, 15, 50];

function bucketColor(idx: number, total: number): string {
  const half = (total - 1) / 2;
  const dist = Math.abs(idx - half) / Math.max(1, half);
  const r = 255;
  const g = Math.round(197 - dist * 130);
  const b = Math.round(49 + dist * 38);
  return `rgb(${r}, ${g}, ${b})`;
}

interface PlinkoDrop {
  participant: Participant;
  path: number[];
  progress: number;
  speed: number;
  delay: number;
  landed: boolean;
  bucketIdx: number;
  mult: number;
  lastRow: number;
  jitterX: number;
}

interface PlinkoPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export const PetPlinko: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'dropping' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [aliveCount, setAliveCount] = useState(participants.length);
  const [announcement, setAnnouncement] = useState(
    'All pets drop down the Plinko pyramid each round — lowest multiplier is eliminated until 1 remains!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const dropsRef = useRef<PlinkoDrop[]>([]);
  const popupsRef = useRef<PlinkoPopup[]>([]);
  const pegPulseRef = useRef<Record<string, number>>({});
  const bucketPulseRef = useRef<Record<number, number>>({});
  const rafRef = useRef<number | null>(null);
  const roundTimerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  // Refs to avoid stale closures in persistent 60fps loop
  const statusRef = useRef<'idle' | 'dropping' | 'finished'>('idle');
  const roundRef = useRef(0);
  const roundHandledRef = useRef(false);
  const speedRef = useRef(1);
  const prizeRef = useRef(settings.winnerPrize);
  const totalCountRef = useRef(participants.length);
  const onGameEndRef = useRef(onGameEnd);

  speedRef.current =
    settings.gameSpeed === 'turbo' ? 1.8 : settings.gameSpeed === 'fast' ? 1.35 : 1;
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
    if (statusRef.current === 'idle') {
      setAliveCount(participants.length);
    }
  }, [participants]);

  const launchRound = (activeList: Participant[], nextRound: number) => {
    roundHandledRef.current = false;
    roundRef.current = nextRound;
    setRoundNum(nextRound);
    setAliveCount(activeList.length);
    setAnnouncement(`ROUND ${nextRound} • Lowest multiplier is eliminated!`);
    dropsRef.current = activeList.map((p, i) => {
      const path: number[] = Array.from({ length: ROWS }, () => (Math.random() < 0.5 ? 0 : 1));
      const bucketIdx = path.reduce((a, b) => a + b, 0);
      return {
        participant: p,
        path,
        progress: 0,
        speed: 1.85 + Math.random() * 0.25,
        delay: i * 0.38,
        landed: false,
        bucketIdx,
        mult: MULTS[bucketIdx],
        lastRow: -1,
        jitterX: ((i % 3) - 1) * 7,
      };
    });
  };

  // Single persistent 60fps canvas loop (zero teardown jank!)
  useEffect(() => {
    let alive = true;
    let lastTime = performance.now();

    const render = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(render);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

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

      const topPad = 36;
      const botPad = 58;
      const usableH = h - topPad - botPad;
      const rowGap = usableH / (ROWS + 0.5);
      const colGap = Math.min(50, (w - 80) / (ROWS + 2));

      const pegPos = (r: number, c: number) => {
        const count = r + 3;
        const rowW = (count - 1) * colGap;
        return {
          x: w / 2 - rowW / 2 + c * colGap,
          y: topPad + r * rowGap,
        };
      };

      // Pegs
      for (let r = 0; r < ROWS; r++) {
        const cols = r + 3;
        for (let c = 0; c < cols; c++) {
          const { x, y } = pegPos(r, c);
          const key = `${r}-${c}`;
          const pulse = pegPulseRef.current[key] || 0;
          if (pulse > 0) {
            pegPulseRef.current[key] = Math.max(0, pulse - dt * 3.5);
            ctx.beginPath();
            ctx.arc(x, y, 5 + pulse * 11, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(56, 217, 255, ${pulse * 0.75})`;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x, y, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = pulse > 0 ? '#38d9ff' : '#cbd5e1';
          ctx.fill();
        }
      }

      // Buckets
      const bucketY = h - botPad + 10;
      const bucketW = colGap - 6;
      const totalBW = MULTS.length * colGap;
      for (let i = 0; i < MULTS.length; i++) {
        const bx = w / 2 - totalBW / 2 + i * colGap + 3;
        const bp = bucketPulseRef.current[i] || 0;
        if (bp > 0) bucketPulseRef.current[i] = Math.max(0, bp - dt * 3);
        const by = bucketY + bp * 6;
        const col = bucketColor(i, MULTS.length);

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(bx, by, bucketW, 34, 8);
        ctx.fill();

        ctx.font = '800 11px Poppins, sans-serif';
        ctx.fillStyle = '#0b0d14';
        ctx.textAlign = 'center';
        ctx.fillText(`${MULTS[i]}x`, bx + bucketW / 2, by + 21);
      }

      // Drops
      const drops = dropsRef.current;
      let allDone = drops.length > 0;

      for (const d of drops) {
        if (d.delay > 0) {
          d.delay -= dt;
          allDone = false;
          continue;
        }
        if (!d.landed) {
          allDone = false;
          d.progress += dt * d.speed * speedRef.current;
          const rowInt = Math.floor(d.progress);
          if (rowInt > d.lastRow && rowInt < ROWS) {
            d.lastRow = rowInt;
            let rights = 0;
            for (let k = 0; k < rowInt; k++) rights += d.path[k];
            pegPulseRef.current[`${rowInt}-${rights + 1}`] = 1;
            sound.playPeg();
          }

          if (d.progress >= ROWS) {
            d.progress = ROWS;
            d.landed = true;
            bucketPulseRef.current[d.bucketIdx] = 1;
            sound.playBounce();
            const landX = w / 2 - totalBW / 2 + (d.bucketIdx + 0.5) * colGap;
            popupsRef.current.push({
              x: landX,
              y: bucketY - 24,
              text: `${d.mult}x`,
              color: d.mult >= 5 ? '#ffc531' : '#38d9ff',
              life: 1,
            });
          }
        }

        const rFloor = Math.min(ROWS - 1, Math.floor(d.progress));
        const frac = d.progress - rFloor;
        let rightsBefore = 0;
        for (let k = 0; k < rFloor; k++) rightsBefore += d.path[k];

        const startX = w / 2 + (rightsBefore - rFloor / 2) * colGap;
        const endX = w / 2 + (rightsBefore + (d.path[rFloor] || 0) - (rFloor + 1) / 2) * colGap;
        const px = d.landed
          ? w / 2 - totalBW / 2 + (d.bucketIdx + 0.5) * colGap + d.jitterX
          : startX + (endX - startX) * frac;
        const bounceArc = d.landed ? 0 : -Math.sin(frac * Math.PI) * 11;
        const py = d.landed ? bucketY - 14 : topPad + (rFloor + frac) * rowGap + bounceArc;

        const img = imgCacheRef.current.get(d.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 15, py - 15, 30, 30);
        } else {
          ctx.fillStyle = '#38d9ff';
          ctx.beginPath();
          ctx.arc(px, py, 12, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.font = '700 10px Inter, sans-serif';
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(d.participant.displayName.slice(0, 11), px, py - 18);
      }

      // Floating multiplier popups
      popupsRef.current = popupsRef.current
        .map((pop) => ({ ...pop, y: pop.y - 28 * dt, life: pop.life - dt * 1.1 }))
        .filter((pop) => pop.life > 0);
      for (const pop of popupsRef.current) {
        ctx.globalAlpha = Math.max(0, pop.life);
        ctx.font = '800 15px Poppins, sans-serif';
        ctx.fillStyle = pop.color;
        ctx.textAlign = 'center';
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      // Round completion
      if (
        allDone &&
        drops.length > 0 &&
        statusRef.current === 'dropping' &&
        !roundHandledRef.current
      ) {
        roundHandledRef.current = true;
        const minMult = Math.min(...drops.map((d) => d.mult));
        const lowest = drops.filter((d) => d.mult === minMult);
        const victim = lowest[Math.floor(Math.random() * lowest.length)];
        const survivors = drops
          .filter((d) => d.participant.id !== victim.participant.id)
          .map((d) => d.participant);

        sound.playEliminate();
        setAliveCount(survivors.length);

        if (survivors.length <= 1) {
          const champ = survivors[0] || drops[0].participant;
          statusRef.current = 'finished';
          setStatus('finished');
          setWinner(champ);
          setAnnouncement(
            `ELIMINATED: ${victim.participant.displayName} (${victim.mult}x) — ${champ.displayName} WINS!`
          );
          onGameEndRef.current?.({
            game: 'pet-plinko',
            winnerUsername: champ.displayName,
            winnerPetName: champ.pet.name,
            winnerVariant: champ.variant,
            prize: prizeRef.current,
            participantCount: totalCountRef.current,
            details: `Won ${roundRef.current}-round Plinko Elimination!`,
          });
        } else {
          setAnnouncement(
            `ELIMINATED: ${victim.participant.displayName} (${victim.mult}x)! Round ${roundRef.current + 1} starting...`
          );
          roundTimerRef.current = window.setTimeout(() => {
            launchRound(survivors, roundRef.current + 1);
          }, 2500 / speedRef.current);
        }
      }

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(render);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (roundTimerRef.current) window.clearTimeout(roundTimerRef.current);
    };
  }, []);

  const startDrop = () => {
    if (participants.length < 2) return;
    if (roundTimerRef.current) window.clearTimeout(roundTimerRef.current);
    sound.playStart();
    setWinner(null);
    statusRef.current = 'dropping';
    setStatus('dropping');
    launchRound(participants, 1);
  };

  const resetBoard = () => {
    if (roundTimerRef.current) window.clearTimeout(roundTimerRef.current);
    dropsRef.current = [];
    popupsRef.current = [];
    roundHandledRef.current = false;
    roundRef.current = 0;
    statusRef.current = 'idle';
    setRoundNum(0);
    setAliveCount(participants.length);
    setStatus('idle');
    setWinner(null);
    setAnnouncement(
      'All pets drop down the Plinko pyramid each round — lowest multiplier is eliminated until 1 remains!'
    );
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startDrop();
    if (command.type === 'RESET_GAME') resetBoard();
  }, [command]);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <CircleDot size={18} />
          <span>PET PLINKO</span>
        </div>

        <div className="royale-counter">
          ROUND <strong>{roundNum}</strong> • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'dropping'}
              onClick={() => (onRequestStart ? onRequestStart() : startDrop())}
            >
              <Play size={15} />
              Drop Pets
            </button>
            <button className="btn-chunky btn-slate" onClick={resetBoard}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to drop them down the Plinko Pyramid!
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
          subtitle={`Survived ${roundNum} Plinko Rounds!`}
          onPlayAgain={resetBoard}
          isStage={isStage}
        />
      )}
    </div>
  );
};
