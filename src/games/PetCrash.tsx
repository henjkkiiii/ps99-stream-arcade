import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface CrashRider {
  participant: Participant;
  target: number;
  cashedAt: number | null;
  busted: boolean;
}

export const PetCrash: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  command,
  isStage,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'flying' | 'crashed'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [riders, setRiders] = useState<CrashRider[]>([]);
  const [announcement, setAnnouncement] = useState(
    'Pets ride the multiplier rocket & cash out before it crashes — 1 busted/lowest rider is eliminated each flight!'
  );
  const [winner, setWinner] = useState<Participant | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const riderImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const roundTimerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 1.8 : settings.gameSpeed === 'fast' ? 1.35 : 1;

  const rocketPet = useMemo(() => {
    const huges = pets.filter((p) => p.huge || p.titanic);
    return huges[0] || pets[0] || null;
  }, [pets]);

  useEffect(() => {
    if (!rocketPet) return;
    const url = getPetImageUrl(rocketPet, 'Normal');
    if (!url) return;
    const img = new Image();
    img.src = url;
    img.onload = () => {
      riderImgRef.current = img;
    };
  }, [rocketPet]);

  const simRef = useRef<{
    phase: 'idle' | 'flying' | 'crashed';
    startTime: number;
    crashAt: number;
    mult: number;
    riders: CrashRider[];
    boomProgress: number;
  }>({
    phase: 'idle',
    startTime: 0,
    crashAt: 3.5,
    mult: 1.0,
    riders: [],
    boomProgress: 0,
  });

  useEffect(() => {
    if (status === 'idle') {
      const initial = participants.map((p) => ({
        participant: p,
        target: 0,
        cashedAt: null,
        busted: false,
      }));
      simRef.current = {
        phase: 'idle',
        startTime: 0,
        crashAt: 3.5,
        mult: 1.0,
        riders: initial,
        boomProgress: 0,
      };
      setRiders(initial);
      setAnnouncement('');
    }
  }, [participants, status]);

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

      if (st.phase === 'flying') {
        const elapsed = ((now - st.startTime) / 1000) * speedMult;
        st.mult = Math.max(1.0, Math.pow(Math.E, 0.13 * elapsed));

        let changed = false;
        for (const r of st.riders) {
          if (!r.cashedAt && !r.busted && st.mult >= r.target) {
            r.cashedAt = r.target;
            changed = true;
            sound.playTick(200);
          }
        }
        if (changed) setRiders([...st.riders]);

        if (st.mult >= st.crashAt) {
          st.mult = st.crashAt;
          st.phase = 'crashed';
          st.boomProgress = 0.01;
          sound.playEliminate();

          for (const r of st.riders) {
            if (!r.cashedAt) r.busted = true;
          }
          setRiders([...st.riders]);

          // Eliminate 1 rider: prefer busted riders, otherwise lowest cashout
          const bustedList = st.riders.filter((r) => r.busted);
          let victim: CrashRider;
          if (bustedList.length > 0) {
            victim = bustedList[Math.floor(Math.random() * bustedList.length)];
          } else {
            const sortedLow = [...st.riders].sort((a, b) => (a.cashedAt || 0) - (b.cashedAt || 0));
            victim = sortedLow[0];
          }

          const survivors = st.riders
            .filter((r) => r.participant.id !== victim.participant.id)
            .map((r) => r.participant);

          if (survivors.length <= 1) {
            setStatus('crashed');
            const champ = survivors[0] || st.riders[0].participant;
            setWinner(champ);
            setAnnouncement(
              `CRASHED AT ${st.crashAt.toFixed(2)}x! ${victim.participant.displayName} eliminated — ${champ.displayName} wins!`
            );
            onGameEnd?.({
              game: 'pet-crash',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: settings.winnerPrize,
              participantCount: participants.length,
              details: `Last survivor of ${roundNum || 1}-round Pet Crash!`,
            });
          } else {
            setAnnouncement(
              `CRASHED AT ${st.crashAt.toFixed(2)}x! Eliminated: ${victim.participant.displayName}. Next flight launching...`
            );
            roundTimerRef.current = window.setTimeout(() => {
              launchFlightRound(survivors, (roundNum || 1) + 1);
            }, 2800 / speedMult);
          }
        }
      } else if (st.phase === 'crashed' && st.boomProgress > 0 && st.boomProgress < 1) {
        st.boomProgress = Math.min(1, st.boomProgress + 0.03);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const y = (h / 5) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Curve
      const padL = 36;
      const padB = 34;
      const maxM = Math.max(2.5, st.mult * 1.15);
      const progX = Math.min(1, (st.mult - 1) / Math.max(1.5, maxM - 1));
      const endX = padL + progX * (w - padL - 48);
      const endY = h - padB - Math.min(1, (st.mult - 1) / (maxM - 1)) * (h - padB - 48);

      const lineColor = st.phase === 'crashed' ? '#ff4757' : '#38d9ff';

      if (st.phase !== 'idle') {
        // Fill under curve
        const grad = ctx.createLinearGradient(0, endY, 0, h - padB);
        grad.addColorStop(
          0,
          st.phase === 'crashed' ? 'rgba(255, 71, 87, 0.25)' : 'rgba(56, 217, 255, 0.25)'
        );
        grad.addColorStop(1, 'rgba(11, 13, 20, 0)');

        ctx.beginPath();
        ctx.moveTo(padL, h - padB);
        ctx.quadraticCurveTo((padL + endX) * 0.55, h - padB, endX, endY);
        ctx.lineTo(endX, h - padB);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Stroke curve
        ctx.beginPath();
        ctx.moveTo(padL, h - padB);
        ctx.quadraticCurveTo((padL + endX) * 0.55, h - padB, endX, endY);
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 4;
        ctx.stroke();

        // Rocket Pet at tip
        if (st.phase === 'flying') {
          if (riderImgRef.current) {
            ctx.drawImage(riderImgRef.current, endX - 24, endY - 24, 48, 48);
          } else {
            ctx.fillStyle = '#ffc531';
            ctx.beginPath();
            ctx.arc(endX, endY, 12, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (st.boomProgress < 1) {
          ctx.beginPath();
          ctx.arc(endX, endY, 10 + st.boomProgress * 70, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 71, 87, ${1 - st.boomProgress})`;
          ctx.lineWidth = 4;
          ctx.stroke();
        }
      }

      // Giant center multiplier readout
      ctx.font = '800 56px Poppins, sans-serif';
      ctx.fillStyle = st.phase === 'crashed' ? '#ff4757' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(`${st.mult.toFixed(2)}x`, w / 2, h / 2 - 4);

      ctx.font = '700 13px Inter, sans-serif';
      ctx.fillStyle = st.phase === 'crashed' ? '#ff4757' : '#38d9ff';
      ctx.fillText(
        st.phase === 'crashed'
          ? 'CRASHED!'
          : st.phase === 'flying'
            ? 'CASH OUT BEFORE CRASH!'
            : 'READY FOR LAUNCH',
        w / 2,
        h / 2 + 24
      );

      ctx.restore();
    };

    rafRef.current = requestAnimationFrame(render);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [participants, speedMult, settings.winnerPrize]);

  const launchFlightRound = (activeList: Participant[], nextRound: number) => {
    setRoundNum(nextRound);
    setAnnouncement(`FLIGHT #${nextRound} • Cash out before crash! 1 rider eliminated per flight.`);

    const crashAt = Number((2.2 + Math.random() * 5.8).toFixed(2));
    const nextRiders: CrashRider[] = activeList.map((p) => ({
      participant: p,
      target: Number((1.18 + Math.random() * (crashAt * 1.18 - 1.18)).toFixed(2)),
      cashedAt: null,
      busted: false,
    }));

    if (!nextRiders.some((r) => r.target < crashAt)) {
      const lucky = nextRiders[Math.floor(Math.random() * nextRiders.length)];
      lucky.target = Number((1.18 + Math.random() * (crashAt - 1.3)).toFixed(2));
    }

    simRef.current = {
      phase: 'flying',
      startTime: performance.now(),
      crashAt,
      mult: 1.0,
      riders: nextRiders,
      boomProgress: 0,
    };
    setRiders(nextRiders);
  };

  const startFlight = () => {
    if (participants.length < 2) return;
    if (roundTimerRef.current) window.clearTimeout(roundTimerRef.current);
    sound.playStart();
    setWinner(null);
    setStatus('flying');
    launchFlightRound(participants, 1);
  };

  const resetFlight = () => {
    if (roundTimerRef.current) window.clearTimeout(roundTimerRef.current);
    setStatus('idle');
    setRoundNum(0);
    setWinner(null);
    setAnnouncement('');
    simRef.current.phase = 'idle';
    simRef.current.mult = 1.0;
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startFlight();
    if (command.type === 'RESET_GAME') resetFlight();
  }, [command]);

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <TrendingUp size={18} />
          <span>PET CRASH</span>
        </div>

        <div className="royale-counter">
          FLIGHT #{roundNum} • ALIVE: <strong>{riders.length}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-green"
              disabled={participants.length < 2 || status === 'flying'}
              onClick={startFlight}
            >
              <Play size={15} />
              Launch Rocket
            </button>
            <button className="btn-chunky btn-slate" onClick={resetFlight}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to launch Pet Crash!
        </div>
      ) : (
        <div className="crash-layout">
          <div className="arena-canvas-wrap">
            <canvas ref={canvasRef} className="arena-canvas" />
          </div>

          <div className="crash-players-list">
            {riders.map((r) => (
              <div
                key={r.participant.id}
                className={`crash-player-row ${r.cashedAt ? 'cashed' : r.busted ? 'busted' : ''}`}
              >
                <span>{r.participant.displayName}</span>
                <span
                  className="crash-mult-tag"
                  style={{
                    color: r.cashedAt ? '#22d37a' : r.busted ? '#ff4757' : '#7c84a8',
                  }}
                >
                  {r.cashedAt ? `${r.cashedAt.toFixed(2)}x` : r.busted ? 'BUST' : 'RIDING'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {winner && status === 'crashed' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Highest Cashout Multiplier Before Crash!"
          onPlayAgain={resetFlight}
          isStage={isStage}
        />
      )}
    </div>
  );
};
