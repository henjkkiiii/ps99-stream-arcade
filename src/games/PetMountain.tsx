import React, { useEffect, useRef, useState } from 'react';
import { Mountain, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface Climber {
  participant: Participant;
  altitude: number; // 0 to 100
  laneX: number; // 8 to 92
  statusTag: string;
  stumbleUntil: number;
}

export const PetMountain: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const [climbers, setClimbers] = useState<Climber[]>([]);
  const [platformShift, setPlatformShift] = useState(0);
  const [status, setStatus] = useState<'idle' | 'climbing' | 'finished'>('idle');
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 1.8 : settings.gameSpeed === 'fast' ? 1.35 : 1;

  const initClimbers = (list: Participant[]): Climber[] =>
    list.map((p, i) => ({
      participant: p,
      altitude: 2,
      laneX: 10 + ((i + 0.5) / Math.max(1, list.length)) * 80,
      statusTag: '',
      stumbleUntil: 0,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setClimbers(initClimbers(participants));
      setAnnouncement('');
    }
  }, [participants, status]);

  const stopLoop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  };

  const startClimb = () => {
    if (participants.length < 2) return;
    stopLoop();
    sound.playStart();
    setWinner(null);
    setStatus('climbing');
    setAnnouncement('Climb to the Summit!');

    let state = initClimbers(participants);
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      setPlatformShift(Math.sin(now / 650) * 8);

      let summitWinner: Participant | null = null;

      state = state.map((c) => {
        if (now < c.stumbleUntil) {
          return c;
        }

        let delta = (7 + Math.random() * 9) * speedMult * dt;
        let tag = '';
        let stumbleUntil = c.stumbleUntil;

        const eventRoll = Math.random();
        if (eventRoll < 0.012 && c.altitude > 18 && c.altitude < 90) {
          // Randomized setback (boulder/wind)
          delta = -(6 + Math.random() * 5);
          tag = 'SLIP!';
          stumbleUntil = now + 550;
          sound.playEliminate();
          setAnnouncement(`${c.participant.displayName} hit an obstacle and slipped!`);
        } else if (eventRoll > 0.982) {
          // Moving platform boost!
          delta += 7;
          tag = 'BOOST!';
          sound.playBounce();
        }

        const nextAlt = Math.max(2, Math.min(100, c.altitude + delta));
        if (nextAlt >= 100 && !summitWinner) {
          summitWinner = c.participant;
        }

        return {
          ...c,
          altitude: nextAlt,
          statusTag: tag || (now < stumbleUntil ? 'SLIP!' : ''),
          stumbleUntil,
        };
      });

      setClimbers(state);

      if (summitWinner) {
        setWinner(summitWinner);
        setStatus('finished');
        onGameEnd?.({
          game: 'pet-mountain',
          winnerUsername: (summitWinner as Participant).displayName,
          winnerPetName: (summitWinner as Participant).pet.name,
          winnerVariant: (summitWinner as Participant).variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: 'First pet to reach the Mountain Summit!',
        });
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const resetClimb = () => {
    stopLoop();
    setStatus('idle');
    setWinner(null);
    setAnnouncement('');
    setClimbers(initClimbers(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startClimb();
    if (command.type === 'RESET_GAME') resetClimb();
  }, [command]);

  useEffect(() => stopLoop, []);

  const leaders = [...climbers].sort((a, b) => b.altitude - a.altitude).slice(0, 3);

  return (
    <div className="env-mountain game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Mountain size={20} />
          <span>PET MOUNTAIN</span>
        </div>

        <div className="race-leaders">
          {leaders.map((c, i) => (
            <div key={c.participant.id} className="leader-chip">
              <span className="leader-rank">#{i + 1}</span>
              <span>{c.participant.displayName}</span>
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
          <div className="summit-banner">SUMMIT FINISH</div>

          {/* Moving platforms */}
          <div
            className="moving-platform"
            style={{ bottom: '32%', left: `${25 + platformShift}%` }}
          />
          <div
            className="moving-platform"
            style={{ bottom: '62%', left: `${55 - platformShift}%` }}
          />

          {climbers.map((c) => (
            <div
              key={c.participant.id}
              className="mountain-climber"
              style={{
                left: `${c.laneX}%`,
                bottom: `${Math.min(86, c.altitude * 0.84)}%`,
              }}
            >
              <span className="pet-username-tag">{c.participant.displayName}</span>
              <PetSprite
                pet={c.participant.pet}
                variant={c.participant.variant}
                size={climbers.length > 14 ? 36 : 46}
                animateBounce={status === 'climbing'}
              />
              {c.statusTag && <span className="boost-tag">{c.statusTag}</span>}
            </div>
          ))}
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
