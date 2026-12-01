import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

const SPOTS = [
  { id: 0, label: 'Dark Closet', x: 0.17, y: 0.27, color: '#38d9ff' },
  { id: 1, label: 'Basement Crate', x: 0.50, y: 0.20, color: '#ffc531' },
  { id: 2, label: 'Haunted Tree', x: 0.83, y: 0.27, color: '#22d37a' },
  { id: 3, label: 'Cursed Chest', x: 0.19, y: 0.75, color: '#f59e0b' },
  { id: 4, label: 'Shadow Bush', x: 0.50, y: 0.80, color: '#ec4899' },
  { id: 5, label: 'Crypt Pillar', x: 0.81, y: 0.75, color: '#8b5cf6' },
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
    'Lights go out! Pets hide in the dark — if a pet makes noise, the Huge Seeker hunts them down!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const seekerImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const heartbeatRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.55 : settings.gameSpeed === 'fast' ? 0.78 : 1;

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
    phase: 'idle' | 'hiding' | 'dark_seeking' | 'jumpscare';
    noiseSpot: number | null;
    noiseStart: number;
    caughtSpot: number | null;
    caughtName: string;
    shakeUntil: number;
    playing: boolean;
  }>({
    hiders: [],
    seekerX: 0.5,
    seekerY: 0.5,
    seekerTargetX: 0.5,
    seekerTargetY: 0.5,
    seekerAngle: 0,
    phase: 'idle',
    noiseSpot: null,
    noiseStart: 0,
    caughtSpot: null,
    caughtName: '',
    shakeUntil: 0,
    playing: false,
  });

  const makeHiders = (list: Participant[]): HiderState[] =>
    list.map((p, i) => ({
      participant: p,
      x: 0.5 + (Math.random() - 0.5) * 0.16,
      y: 0.5 + (Math.random() - 0.5) * 0.16,
      targetSpot: i % SPOTS.length,
      alive: true,
    }));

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
        noiseSpot: null,
        noiseStart: 0,
        caughtSpot: null,
        caughtName: '',
        shakeUntil: 0,
        playing: false,
      };
      setAliveCount(participants.length);
      setRoundNum(0);
      setAnnouncement(
        'Lights go out! Pets hide in the dark — if a pet makes noise, the Huge Seeker hunts them down!'
      );
    }
  }, [participants, status]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    if (heartbeatRef.current) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  };

  // 60fps Horror Canvas Render Loop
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

      // Move hiders smoothly into spots
      for (const hider of st.hiders) {
        if (!hider.alive) continue;
        const sp = SPOTS[hider.targetSpot];
        hider.x += (sp.x - hider.x) * 0.09;
        hider.y += (sp.y - hider.y) * 0.09;
      }

      // Move Seeker smoothly (lunge fast on jumpscare!)
      const dx = st.seekerTargetX - st.seekerX;
      const dy = st.seekerTargetY - st.seekerY;
      const stalkSpeed = st.phase === 'jumpscare' ? 0.2 : 0.045;
      st.seekerX += dx * stalkSpeed;
      st.seekerY += dy * stalkSpeed;
      if (Math.hypot(dx, dy) > 0.005) {
        st.seekerAngle = Math.atan2(dy, dx);
      } else {
        st.seekerAngle += Math.sin(now * 0.003) * 0.03;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Camera shake during jumpscare!
      if (now < st.shakeUntil) {
        const intensity = 9 * ((st.shakeUntil - now) / 900);
        ctx.translate(
          (Math.random() - 0.5) * intensity * 2,
          (Math.random() - 0.5) * intensity * 2
        );
      }

      ctx.clearRect(0, 0, w, h);

      // Draw Hiding Rooms/Objects
      for (const sp of SPOTS) {
        const sx = sp.x * w;
        const sy = sp.y * h;
        const isCaught = st.caughtSpot === sp.id && st.phase === 'jumpscare';
        const isNoisy = st.noiseSpot === sp.id && st.phase === 'dark_seeking';

        ctx.save();
        ctx.fillStyle = isCaught ? 'rgba(255, 71, 87, 0.3)' : '#12151f';
        ctx.strokeStyle = isCaught ? '#ff4757' : isNoisy ? '#ffc531' : '#2e3552';
        ctx.lineWidth = isCaught ? 3 : 1.5;
        ctx.beginPath();
        ctx.roundRect(sx - 66, sy - 42, 132, 84, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isCaught ? '#ff4757' : '#191d2b';
        ctx.beginPath();
        ctx.roundRect(sx - 50, sy - 52, 100, 20, 6);
        ctx.fill();
        ctx.font = '800 10px Poppins, sans-serif';
        ctx.fillStyle = isCaught ? '#ffffff' : sp.color;
        ctx.textAlign = 'center';
        ctx.fillText(isCaught ? 'FOUND!' : sp.label.toUpperCase(), sx, sy - 38);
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
        // Shiver when dark seeking!
        const shiverX = st.phase === 'dark_seeking' ? (Math.random() - 0.5) * 2.5 : 0;
        const px = hider.x * w + offsetX + shiverX;
        const py = hider.y * h + offsetY + (st.phase === 'hiding' ? Math.sin(now * 0.015) * 4 : 0);

        const img = imgCacheRef.current.get(hider.participant.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 16, py - 16, 32, 32);
        } else {
          ctx.fillStyle = '#38d9ff';
          ctx.beginPath();
          ctx.arc(px, py, 13, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.font = '700 10px Inter, sans-serif';
        ctx.fillStyle = '#eef1ff';
        ctx.textAlign = 'center';
        ctx.fillText(hider.participant.displayName.slice(0, 11), px, py + 24);
      }

      const skX = st.seekerX * w;
      const skY = st.seekerY * h;

      // LIGHTS OUT DARKNESS OVERLAY WITH FLASHLIGHT CUTOUT!
      if (st.phase === 'dark_seeking' || st.phase === 'jumpscare') {
        const flicker = Math.sin(now * 0.04) > 0.92 ? 0.78 : 0.92;
        const beamX = skX + Math.cos(st.seekerAngle) * 95;
        const beamY = skY + Math.sin(st.seekerAngle) * 95;
        const lightGrad = ctx.createRadialGradient(beamX, beamY, 18, beamX, beamY, 175);
        lightGrad.addColorStop(0, 'rgba(3, 4, 8, 0.05)');
        lightGrad.addColorStop(0.55, 'rgba(3, 4, 8, 0.65)');
        lightGrad.addColorStop(1, `rgba(3, 4, 8, ${flicker})`);
        ctx.fillStyle = lightGrad;
        ctx.fillRect(0, 0, w, h);
      }

      // Noise Ripple Ring (shows WHY the Seeker heard a hiding spot!)
      if (st.noiseSpot !== null && st.phase === 'dark_seeking') {
        const sp = SPOTS[st.noiseSpot];
        const age = ((now - st.noiseStart) % 1000) / 1000;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 197, 49, ${1 - age})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sp.x * w, sp.y * h, 18 + age * 65, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = '800 11px Poppins, sans-serif';
        ctx.fillStyle = '#ffc531';
        ctx.textAlign = 'center';
        ctx.fillText('NOISE HEARD!', sp.x * w, sp.y * h + 56);
        ctx.restore();
      }

      // Draw Huge Seeker + Glowing Red Horror Eyes
      const seekerSize = st.phase === 'jumpscare' ? 92 : 64;
      if (seekerImgRef.current) {
        ctx.drawImage(
          seekerImgRef.current,
          skX - seekerSize / 2,
          skY - seekerSize / 2,
          seekerSize,
          seekerSize
        );
      }
      // Glowing red eyes in the dark
      if (st.phase === 'dark_seeking' || st.phase === 'jumpscare') {
        ctx.save();
        ctx.shadowColor = '#ff0022';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#ff2a44';
        ctx.beginPath();
        ctx.arc(skX - 10, skY - 6, 4.5, 0, Math.PI * 2);
        ctx.arc(skX + 10, skY - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Crimson Jumpscare Flash Overlay
      if (st.phase === 'jumpscare' && now < st.shakeUntil) {
        const alpha = Math.max(0, ((st.shakeUntil - now) / 900) * 0.42);
        ctx.fillStyle = `rgba(255, 20, 45, ${alpha})`;
        ctx.fillRect(0, 0, w, h);

        ctx.font = '800 34px Poppins, sans-serif';
        ctx.fillStyle = '#ff4757';
        ctx.textAlign = 'center';
        ctx.fillText(`CAUGHT: ${st.caughtName.toUpperCase()}!`, w / 2, h / 2);
      }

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
        clearTimers();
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
          details: `Survived ${round} rounds of Horror Hide & Seek!`,
        });
        return;
      }

      setRoundNum(round);
      st.phase = 'hiding';
      st.noiseSpot = null;
      st.caughtSpot = null;
      st.seekerTargetX = 0.5;
      st.seekerTargetY = 0.5;
      setAnnouncement(`ROUND ${round}: LIGHTS ON — Pets are running to hide!`);

      for (const h of aliveList) {
        h.targetSpot = Math.floor(Math.random() * SPOTS.length);
      }
      sound.playBounce();

      // Phase 2: LIGHTS OUT! Heartbeat starts!
      const t1 = window.setTimeout(() => {
        st.phase = 'dark_seeking';
        setAnnouncement('LIGHTS OUT... Stay quiet! The Huge Seeker is listening...');
        sound.playHeartbeat();
        heartbeatRef.current = window.setInterval(() => sound.playHeartbeat(), 1050 * speedMult);

        // Stalk 1 decoy spot first
        const decoy = SPOTS[Math.floor(Math.random() * SPOTS.length)];
        st.seekerTargetX = decoy.x;
        st.seekerTargetY = decoy.y;

        // A pet makes noise in an occupied spot!
        const t2 = window.setTimeout(() => {
          const occupied = Array.from(new Set(aliveList.map((h) => h.targetSpot)));
          const chosenSpotId = occupied[Math.floor(Math.random() * occupied.length)];
          const targetSpot = SPOTS[chosenSpotId];
          st.noiseSpot = chosenSpotId;
          st.noiseStart = performance.now();
          st.seekerTargetX = targetSpot.x;
          st.seekerTargetY = targetSpot.y;
          setAnnouncement(`SHHH! Someone made noise in ${targetSpot.label}... Seeker is coming!`);

          // Phase 3: JUMPSCARE!
          const t3 = window.setTimeout(() => {
            if (heartbeatRef.current) {
              window.clearInterval(heartbeatRef.current);
              heartbeatRef.current = null;
            }
            st.phase = 'jumpscare';
            st.caughtSpot = chosenSpotId;
            st.shakeUntil = performance.now() + 950;
            const foundHere = aliveList.filter((h) => h.targetSpot === chosenSpotId);
            const victim = foundHere[Math.floor(Math.random() * foundHere.length)];
            victim.alive = false;
            st.caughtName = victim.participant.displayName;
            sound.playScare();

            const remaining = st.hiders.filter((h) => h.alive);
            setAliveCount(remaining.length);
            setAnnouncement(
              `CAUGHT! ${victim.participant.displayName} was found in ${targetSpot.label}! (${remaining.length} left)`
            );

            if (remaining.length <= 1) {
              const tWin = window.setTimeout(() => {
                clearTimers();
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
                  details: `Survived ${round} rounds of Horror Hide & Seek!`,
                });
              }, 2000 * speedMult);
              timersRef.current.push(tWin);
            } else {
              round += 1;
              const tNext = window.setTimeout(runRound, 2600 * speedMult);
              timersRef.current.push(tNext);
            }
          }, 2400 * speedMult);
          timersRef.current.push(t3);
        }, 2300 * speedMult);
        timersRef.current.push(t2);
      }, 2800 * speedMult);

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
              className="btn-chunky btn-red"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={15} />
              Lights Out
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
          Add at least 2 participants to play Horror Hide &amp; Seek!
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
          subtitle="Escaped the Huge Seeker in the Dark!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
