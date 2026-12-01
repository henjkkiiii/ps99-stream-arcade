import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const SPOTS = [
  { id: 0, label: 'Giant Tree', x: 0.18, y: 0.28, color: '#22d37a' },
  { id: 1, label: 'Toy Crate', x: 0.50, y: 0.22, color: '#ffc531' },
  { id: 2, label: 'Crystal Bush', x: 0.82, y: 0.28, color: '#38d9ff' },
  { id: 3, label: 'Coin Pile', x: 0.20, y: 0.74, color: '#f59e0b' },
  { id: 4, label: 'Gift Box', x: 0.50, y: 0.78, color: '#ec4899' },
  { id: 5, label: 'Gem Boulder', x: 0.80, y: 0.74, color: '#8b5cf6' },
];

interface HiderState {
  participant: Participant;
  x: number;
  y: number;
  targetSpot: number;
  alive: boolean;
}

export const HugeHideAndSeek: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  command,
  isStage,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [aliveCount, setAliveCount] = useState(participants.length);
  const [announcement, setAnnouncement] = useState(
    'Pets run to hide behind objects. The Huge Seeker hunts them down until 1 remains!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const seekerImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.5 : settings.gameSpeed === 'fast' ? 0.75 : 1;

  const hugeSeeker = useMemo(() => {
    const huges = pets.filter((p) => p.huge && p.thumbnailId);
    return huges[0] || pets[0] || null;
  }, [pets]);

  useEffect(() => {
    if (hugeSeeker) {
      const url = getPetImageUrl(hugeSeeker, 'Normal');
      if (url) {
        const img = new Image();
        img.src = url;
        img.onload = () => {
          seekerImgRef.current = img;
        };
      }
    }
  }, [hugeSeeker]);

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
    hiders: HiderState[];
    seekerX: number;
    seekerY: number;
    seekerTargetX: number;
    seekerTargetY: number;
    seekerAngle: number;
    phase: 'idle' | 'hiding' | 'seeking' | 'caught';
    caughtSpot: number | null;
    playing: boolean;
  }>({
    hiders: [],
    seekerX: 0.5,
    seekerY: 0.5,
    seekerTargetX: 0.5,
    seekerTargetY: 0.5,
    seekerAngle: 0,
    phase: 'idle',
    caughtSpot: null,
    playing: false,
  });

  const makeHiders = (list: Participant[]): HiderState[] =>
    list.map((p, i) => {
      const spot = i % SPOTS.length;
      return {
        participant: p,
        x: 0.5 + (Math.random() - 0.5) * 0.15,
        y: 0.5 + (Math.random() - 0.5) * 0.15,
        targetSpot: spot,
        alive: true,
      };
    });

  useEffect(() => {
    if (status === 'idle') {
      simRef.current = {
        hiders: makeHiders(participants),
        seekerX: 0.5,
        seekerY: 0.5,
        seekerTargetX: 0.5,
        seekerTargetY: 0.5,
        seekerAngle: 0,
        phase: 'idle',
        caughtSpot: null,
        playing: false,
      };
      setAliveCount(participants.length);
      setRoundNum(0);
      setAnnouncement(
        'Pets run to hide behind objects. The Huge Seeker hunts them down until 1 remains!'
      );
    }
  }, [participants, status]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  // 60fps Canvas render loop
  useEffect(() => {
    let alive = true;
    const render = (now: number) => {
      if (!alive) return;
      rafRef.current = requestAnimationFrame(render);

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

      // Smoothly move hiders toward their assigned hiding spot
      for (const hider of st.hiders) {
        if (!hider.alive) continue;
        const sp = SPOTS[hider.targetSpot];
        hider.x += (sp.x - hider.x) * 0.08;
        hider.y += (sp.y - hider.y) * 0.08;
      }

      // Smoothly move Huge Seeker toward target
      const dx = st.seekerTargetX - st.seekerX;
      const dy = st.seekerTargetY - st.seekerY;
      st.seekerX += dx * 0.06;
      st.seekerY += dy * 0.06;
      if (Math.hypot(dx, dy) > 0.005) {
        st.seekerAngle = Math.atan2(dy, dx);
      } else {
        st.seekerAngle = Math.sin(now * 0.002) * 0.9;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Draw Hiding Spots
      for (const sp of SPOTS) {
        const sx = sp.x * w;
        const sy = sp.y * h;
        const isCaught = st.caughtSpot === sp.id && st.phase === 'caught';

        ctx.save();
        ctx.fillStyle = isCaught ? 'rgba(255, 71, 87, 0.25)' : 'rgba(25, 29, 43, 0.92)';
        ctx.strokeStyle = isCaught ? '#ff4757' : sp.color;
        ctx.lineWidth = isCaught ? 3.5 : 2;
        ctx.beginPath();
        ctx.roundRect(sx - 66, sy - 42, 132, 84, 14);
        ctx.fill();
        ctx.stroke();

        // Spot label pill
        ctx.fillStyle = isCaught ? '#ff4757' : sp.color;
        ctx.beginPath();
        ctx.roundRect(sx - 48, sy - 52, 96, 20, 6);
        ctx.fill();
        ctx.font = '800 10.5px Poppins, sans-serif';
        ctx.fillStyle = '#0b0d14';
        ctx.textAlign = 'center';
        ctx.fillText(isCaught ? 'CAUGHT!' : sp.label.toUpperCase(), sx, sy - 38);
        ctx.restore();
      }

      // Draw Hiding Pets
      const spotCounts: Record<number, number> = {};
      for (const hider of st.hiders) {
        if (!hider.alive) continue;
        const idxInSpot = spotCounts[hider.targetSpot] || 0;
        spotCounts[hider.targetSpot] = idxInSpot + 1;

        const offsetX = ((idxInSpot % 3) - 1) * 32;
        const offsetY = Math.floor(idxInSpot / 3) * 26 - 4;
        const px = hider.x * w + offsetX;
        const py = hider.y * h + offsetY + (st.phase === 'hiding' ? Math.sin(now * 0.015) * 4 : 0);

        const img = imgCacheRef.current.get(hider.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 17, py - 17, 34, 34);
        } else {
          ctx.fillStyle = '#38d9ff';
          ctx.beginPath();
          ctx.arc(px, py, 14, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.font = '700 10px Inter, sans-serif';
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(hider.participant.displayName.slice(0, 11), px, py + 25);
      }

      // Draw Huge Seeker Searchlight Cone when seeking/caught
      const skX = st.seekerX * w;
      const skY = st.seekerY * h;
      if (st.phase === 'seeking' || st.phase === 'caught') {
        ctx.save();
        ctx.translate(skX, skY);
        ctx.rotate(st.seekerAngle);
        const coneGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, 150);
        coneGrad.addColorStop(
          0,
          st.phase === 'caught' ? 'rgba(255, 71, 87, 0.45)' : 'rgba(255, 197, 49, 0.38)'
        );
        coneGrad.addColorStop(1, 'rgba(255, 197, 49, 0)');
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 150, -0.42, 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Draw Huge Seeker Pet
      if (seekerImgRef.current) {
        ctx.drawImage(seekerImgRef.current, skX - 32, skY - 32, 64, 64);
      } else {
        ctx.fillStyle = '#ff4757';
        ctx.beginPath();
        ctx.arc(skX, skY, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // Seeker badge
      ctx.fillStyle = '#ff4757';
      ctx.beginPath();
      ctx.roundRect(skX - 42, skY - 46, 84, 17, 5);
      ctx.fill();
      ctx.font = '800 10px Poppins, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText('HUGE SEEKER', skX, skY - 34);

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(render);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimers();
    sound.playStart();
    setWinner(null);
    setStatus('playing');

    simRef.current.hiders = makeHiders(participants);
    simRef.current.playing = true;
    setAliveCount(participants.length);

    let round = 1;

    const runRound = () => {
      const st = simRef.current;
      const aliveList = st.hiders.filter((h) => h.alive);
      if (aliveList.length <= 1) {
        st.playing = false;
        const champ = aliveList[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'hide-and-seek',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Outlasted the Huge Seeker for ${round} rounds!`,
        });
        return;
      }

      setRoundNum(round);
      st.phase = 'hiding';
      st.caughtSpot = null;
      st.seekerTargetX = 0.5;
      st.seekerTargetY = 0.5;
      setAnnouncement(`ROUND ${round}: HIDE! Pets are picking hiding spots...`);

      // Scatter surviving pets to random spots
      for (const h of aliveList) {
        h.targetSpot = Math.floor(Math.random() * SPOTS.length);
      }
      sound.playBounce();

      // Phase 2: Seeking (check 1 decoy spot, then target an occupied spot!)
      const t1 = window.setTimeout(() => {
        st.phase = 'seeking';
        const decoy = SPOTS[Math.floor(Math.random() * SPOTS.length)];
        st.seekerTargetX = decoy.x;
        st.seekerTargetY = decoy.y;
        setAnnouncement(`HUGE SEEKER is scanning the map...`);
        sound.playTick(120);

        const t2 = window.setTimeout(() => {
          const occupied = Array.from(new Set(aliveList.map((h) => h.targetSpot)));
          const chosenSpotId = occupied[Math.floor(Math.random() * occupied.length)];
          const targetSpot = SPOTS[chosenSpotId];
          st.seekerTargetX = targetSpot.x;
          st.seekerTargetY = targetSpot.y;
          sound.playTick(200);

          const t3 = window.setTimeout(() => {
            st.phase = 'caught';
            st.caughtSpot = chosenSpotId;
            const foundHere = aliveList.filter((h) => h.targetSpot === chosenSpotId);
            const victim = foundHere[Math.floor(Math.random() * foundHere.length)];
            victim.alive = false;
            sound.playEliminate();

            const remaining = st.hiders.filter((h) => h.alive);
            setAliveCount(remaining.length);
            setAnnouncement(
              `CAUGHT! ${victim.participant.displayName} was found behind ${targetSpot.label}! (${remaining.length} left)`
            );

            if (remaining.length <= 1) {
              const tWin = window.setTimeout(() => {
                st.playing = false;
                const champ = remaining[0]?.participant || participants[0];
                setWinner(champ);
                setStatus('finished');
                onGameEnd?.({
                  game: 'hide-and-seek',
                  winnerUsername: champ.displayName,
                  winnerPetName: champ.pet.name,
                  winnerVariant: champ.variant,
                  prize: settings.winnerPrize,
                  participantCount: participants.length,
                  details: `Outlasted the Huge Seeker for ${round} rounds!`,
                });
              }, 1800 * speedMult);
              timersRef.current.push(tWin);
            } else {
              round += 1;
              const tNext = window.setTimeout(runRound, 2400 * speedMult);
              timersRef.current.push(tNext);
            }
          }, 1800 * speedMult);
          timersRef.current.push(t3);
        }, 1700 * speedMult);
        timersRef.current.push(t2);
      }, 2400 * speedMult);

      timersRef.current.push(t1);
    };

    runRound();
  };

  const resetGame = () => {
    clearTimers();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    simRef.current.playing = false;
    simRef.current.phase = 'idle';
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => clearTimers, []);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Eye size={18} />
          <span>HUGE HIDE &amp; SEEK</span>
        </div>

        <div className="royale-counter">
          ROUND {roundNum} • HIDING: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={15} />
              Start Seek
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
          Add at least 2 participants to play Huge Hide &amp; Seek!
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
          subtitle="Never Caught by the Huge Seeker!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
