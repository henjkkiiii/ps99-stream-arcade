import React, { useEffect, useRef, useState } from 'react';
import { Hammer, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { sound } from '../utils/sound';

interface ChestFighter {
  participant: Participant;
  alive: boolean;
  chestHp: number; // 100 down to 0
  lastHit: number;
  isCrit: boolean;
  hitSeq: number;
  finishOrder: number | null;
}

export const ChestBreakers: React.FC<MinigameProps> = ({
  participants,
  settings,
  command,
  isStage,
  onGameEnd,
}) => {
  const [fighters, setFighters] = useState<ChestFighter[]>([]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const initFighters = (list: Participant[]): ChestFighter[] =>
    list.map((p) => ({
      participant: p,
      alive: true,
      chestHp: 400,
      lastHit: 0,
      isCrit: false,
      hitSeq: 0,
      finishOrder: null,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setFighters(initFighters(participants));
      setRoundNum(0);
      setAnnouncement('');
    }
  }, [participants, status]);

  const clearTimer = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimer();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('');

    let current = initFighters(participants);
    let round = 1;
    let finishSeq = 0;

    const tick = () => {
      const aliveList = current.filter((f) => f.alive);
      if (aliveList.length <= 1) {
        const champ = aliveList[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'chest-breakers',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Won Chest Breakers in ${round} rounds!`,
        });
        return;
      }

      setRoundNum(round);
      sound.playTick(80);

      current = current.map((f) => {
        if (!f.alive || f.chestHp <= 0) return f;
        // Fair randomized damage roll with 20% CRIT chance
        const isCrit = Math.random() < 0.2;
        const baseDmg = 8 + Math.floor(Math.random() * 15);
        const dmg = isCrit ? baseDmg * 2 : baseDmg;
        const nextHp = Math.max(0, f.chestHp - dmg);
        let order = f.finishOrder;
        if (nextHp === 0 && order === null) {
          finishSeq += 1;
          order = finishSeq;
          sound.playHatch();
        }
        return { ...f, chestHp: nextHp, lastHit: dmg, isCrit, hitSeq: f.hitSeq + 1, finishOrder: order };
      });
      setFighters(current);

      const aliveNow = current.filter((f) => f.alive);
      const unbroken = aliveNow.filter((f) => f.chestHp > 0);

      // Eliminate slowest pet once at most 1 unbroken remains (or all broke)
      if (unbroken.length <= 1) {
        let victim: ChestFighter;
        if (unbroken.length === 1) {
          victim = unbroken[0];
        } else {
          // All broke on this tick -> highest finishOrder is slowest
          const maxOrder = Math.max(...aliveNow.map((f) => f.finishOrder ?? 0));
          const slowest = aliveNow.filter((f) => (f.finishOrder ?? 0) === maxOrder);
          victim = slowest[Math.floor(Math.random() * slowest.length)];
        }

        sound.playEliminate();
        setAnnouncement(`${victim.participant.displayName} was the slowest to break their chest!`);

        current = current.map((f) =>
          f.participant.id === victim.participant.id
            ? { ...f, alive: false }
            : { ...f, chestHp: 400, lastHit: 0, isCrit: false, hitSeq: 0, finishOrder: null }
        );
        finishSeq = 0;
        setFighters(current);

        const survivors = current.filter((f) => f.alive);
        if (survivors.length <= 1) {
          const champ = survivors[0]?.participant || participants[0];
          setWinner(champ);
          setStatus('finished');
          onGameEnd?.({
            game: 'chest-breakers',
            winnerUsername: champ.displayName,
            winnerPetName: champ.pet.name,
            winnerVariant: champ.variant,
            prize: settings.winnerPrize,
            participantCount: participants.length,
            details: `Won Chest Breakers in ${round} rounds!`,
          });
          return;
        }

        round += 1;
        timerRef.current = window.setTimeout(tick, 1150 * speedMult);
        return;
      }

      timerRef.current = window.setTimeout(tick, 420 * speedMult);
    };

    timerRef.current = window.setTimeout(tick, 450 * speedMult);
  };

  const resetGame = () => {
    clearTimer();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setAnnouncement('');
    setFighters(initFighters(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => clearTimer, []);

  const aliveCount = fighters.filter((f) => f.alive).length;

  return (
    <div className="env-chests game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Hammer size={20} />
          <span>CHEST BREAKERS</span>
        </div>

        <div className="royale-counter">
          ROUND {roundNum} • ALIVE: <strong>{aliveCount}</strong>/{participants.length}
        </div>

        {!isStage && (
          <div className="stage-actions">
            <button
              className="btn-chunky btn-amber"
              disabled={participants.length < 2 || status === 'playing'}
              onClick={startGame}
            >
              <Play size={16} />
              Break Chests
            </button>
            <button className="btn-chunky btn-slate" onClick={resetGame}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {announcement && <div className="stage-announcement">{announcement}</div>}

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to play Chest Breakers!
        </div>
      ) : (
        <div className="chests-grid">
          {fighters.map((f) => (
            <div key={f.participant.id} className={`chest-lane-card ${f.alive ? '' : 'eliminated'}`}>
              <div className="pet-username-tag">{f.participant.displayName}</div>
              <div className="chest-duel-row">
                <PetSprite
                  pet={f.participant.pet}
                  variant={f.participant.variant}
                  size={48}
                  animateBounce={f.alive && status === 'playing'}
                />
                <div className={`treasure-chest ${f.chestHp === 0 ? 'chest-broken' : f.lastHit > 0 ? 'chest-hit' : ''}`}>
                  <div className="chest-lid" />
                  <div className="chest-lock" />
                  {f.alive && f.lastHit > 0 && f.chestHp > 0 && (
                    <span key={f.hitSeq} className={`dmg-popup ${f.isCrit ? 'dmg-crit' : ''}`}>
                      -{f.lastHit}{f.isCrit ? ' CRIT!' : ''}
                    </span>
                  )}
                </div>
              </div>
              <div className="hp-bar-track">
                <div className="hp-bar-fill" style={{ width: `${Math.round((f.chestHp / 400) * 100)}%` }} />
              </div>
              <span className="hp-text">
                {!f.alive ? 'ELIMINATED' : f.chestHp === 0 ? 'BROKEN!' : `${f.chestHp} HP (-${f.lastHit})`}
              </span>
            </div>
          ))}
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Fastest Chest Breaker!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
