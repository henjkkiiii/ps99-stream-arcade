import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Play, RotateCcw } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant } from '../types';
import { PetSprite } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { FALLBACK_PET } from '../utils/petHelpers';
import { sound } from '../utils/sound';

type PetAction = 'Jump' | 'Spin' | 'Wave' | 'Sit' | 'Still';
const ACTIONS: PetAction[] = ['Jump', 'Spin', 'Wave', 'Sit'];

interface SimonPlayer {
  participant: Participant;
  alive: boolean;
  action: PetAction;
  wrong: boolean;
}

export const TitanicSays: React.FC<MinigameProps> = ({
  participants,
  settings,
  pets,
  command,
  isStage,
  onGameEnd,
}) => {
  const [players, setPlayers] = useState<SimonPlayer[]>([]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [roundNum, setRoundNum] = useState(0);
  const [instruction, setInstruction] = useState('Waiting for Titanic...');
  const [announcement, setAnnouncement] = useState('');
  const [winner, setWinner] = useState<Participant | null>(null);
  const timersRef = useRef<number[]>([]);
  const lastCmdRef = useRef<number>(0);

  const speedMult = settings.gameSpeed === 'turbo' ? 0.45 : settings.gameSpeed === 'fast' ? 0.7 : 1;

  const titanicHost = useMemo(() => {
    const titanics = pets.filter((p) => p.titanic);
    if (titanics.length > 0) return titanics[0];
    return FALLBACK_PET;
  }, [pets]);

  const initPlayers = (list: Participant[]): SimonPlayer[] =>
    list.map((p) => ({
      participant: p,
      alive: true,
      action: 'Still',
      wrong: false,
    }));

  useEffect(() => {
    if (status === 'idle') {
      setPlayers(initPlayers(participants));
      setRoundNum(0);
      setInstruction('Waiting for Titanic...');
      setAnnouncement('');
    }
  }, [participants, status]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const startGame = () => {
    if (participants.length < 2) return;
    clearTimers();
    sound.playStart();
    setWinner(null);
    setStatus('playing');
    setAnnouncement('');

    let current = initPlayers(participants);
    let round = 1;

    const runRound = () => {
      const aliveList = current.filter((p) => p.alive);
      if (aliveList.length <= 1) {
        const champ = aliveList[0]?.participant || participants[0];
        setWinner(champ);
        setStatus('finished');
        onGameEnd?.({
          game: 'titanic-says',
          winnerUsername: champ.displayName,
          winnerPetName: champ.pet.name,
          winnerVariant: champ.variant,
          prize: settings.winnerPrize,
          participantCount: participants.length,
          details: `Obeyed Titanic for ${round} rounds!`,
        });
        return;
      }

      setRoundNum(round);
      const isTitanicSaying = Math.random() < 0.72;
      const targetAct = ACTIONS[Math.floor(Math.random() * ACTIONS.length)];
      const expectedAction: PetAction = isTitanicSaying ? targetAct : 'Still';

      setInstruction(isTitanicSaying ? `Titanic Says: ${targetAct}!` : `${targetAct}!`);
      sound.playTick(120);

      // Pets perform randomized actions (fair probability ~72% correct)
      const t1 = window.setTimeout(() => {
        current = current.map((p) => {
          if (!p.alive) return p;
          const obeys = Math.random() < 0.72;
          let chosen: PetAction = expectedAction;
          if (!obeys) {
            const wrongPool = [...ACTIONS, 'Still' as PetAction].filter((a) => a !== expectedAction);
            chosen = wrongPool[Math.floor(Math.random() * wrongPool.length)];
          }
          return { ...p, action: chosen, wrong: chosen !== expectedAction };
        });

        // Safeguard: never eliminate EVERY remaining pet
        const wouldSurvive = current.filter((p) => p.alive && !p.wrong);
        if (wouldSurvive.length === 0) {
          const alivePool = current.filter((p) => p.alive);
          const spared = alivePool[Math.floor(Math.random() * alivePool.length)];
          current = current.map((p) =>
            p.participant.id === spared.participant.id
              ? { ...p, action: expectedAction, wrong: false }
              : p
          );
        }

        setPlayers(current);
        sound.playBounce();

        const t2 = window.setTimeout(() => {
          const eliminatedNames = current
            .filter((p) => p.alive && p.wrong)
            .map((p) => p.participant.displayName);

          if (eliminatedNames.length > 0) {
            sound.playEliminate();
            setAnnouncement(`Eliminated: ${eliminatedNames.join(', ')}`);
          } else {
            setAnnouncement('Everyone followed the instruction!');
          }

          current = current.map((p) =>
            p.alive && p.wrong ? { ...p, alive: false } : { ...p, wrong: false, action: 'Still' }
          );
          setPlayers(current);

          const remaining = current.filter((p) => p.alive);
          if (remaining.length <= 1) {
            const champ = remaining[0]?.participant || participants[0];
            setWinner(champ);
            setStatus('finished');
            onGameEnd?.({
              game: 'titanic-says',
              winnerUsername: champ.displayName,
              winnerPetName: champ.pet.name,
              winnerVariant: champ.variant,
              prize: settings.winnerPrize,
              participantCount: participants.length,
              details: `Obeyed Titanic for ${round} rounds!`,
            });
            return;
          }

          round += 1;
          const t3 = window.setTimeout(runRound, 1100 * speedMult);
          timersRef.current.push(t3);
        }, 1250 * speedMult);
        timersRef.current.push(t2);
      }, 950 * speedMult);

      timersRef.current.push(t1);
    };

    runRound();
  };

  const resetGame = () => {
    clearTimers();
    setStatus('idle');
    setWinner(null);
    setRoundNum(0);
    setInstruction('Waiting for Titanic...');
    setAnnouncement('');
    setPlayers(initPlayers(participants));
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startGame();
    if (command.type === 'RESET_GAME') resetGame();
  }, [command]);

  useEffect(() => clearTimers, []);

  const aliveCount = players.filter((p) => p.alive).length;

  return (
    <div className="env-titanic game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <Crown size={20} />
          <span>TITANIC SAYS</span>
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
              Start Game
            </button>
            <button className="btn-chunky btn-slate" onClick={resetGame}>
              <RotateCcw size={16} />
              Reset
            </button>
          </div>
        )}
      </div>

      {participants.length < 2 ? (
        <div className="empty-stage-msg">
          Add at least 2 participants to play Titanic Says!
        </div>
      ) : (
        <div className="titanic-layout">
          <div className="titanic-podium">
            <PetSprite pet={titanicHost} size={76} animateBounce={status === 'playing'} />
            <div className="titanic-speech">{instruction}</div>
          </div>

          {announcement && <div className="stage-announcement">{announcement}</div>}

          <div className="titanic-crowd">
            {players.map((p) => (
              <div
                key={p.participant.id}
                className={`simon-pet-card ${p.alive ? 'alive' : 'eliminated'} ${
                  p.wrong ? 'wrong-action' : ''
                }`}
              >
                <div className="pet-username-tag">{p.participant.displayName}</div>
                <div className={`action-anim-${p.action.toLowerCase()}`}>
                  <PetSprite pet={p.participant.pet} variant={p.participant.variant} size={50} />
                </div>
                <span className="action-badge">{p.alive ? p.action : 'OUT'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle="Master of Titanic Says!"
          onPlayAgain={resetGame}
          isStage={isStage}
        />
      )}
    </div>
  );
};
