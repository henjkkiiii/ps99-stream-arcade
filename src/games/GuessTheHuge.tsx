import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Lightbulb, Play, RotateCcw, Eye, EyeOff } from 'lucide-react';
import { MinigameProps } from './gameTypes';
import { Participant, PetRecord } from '../types';
import { getPetImageUrl } from '../components/PetSprite';
import { WinnerBanner } from '../components/WinnerBanner';
import { FALLBACK_PET } from '../utils/petHelpers';
import { sound } from '../utils/sound';

const HINT_INTERVAL_SEC = 50;

function normalizeGuess(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function maskPetName(name: string, level: number): string {
  // Keep "Huge" visible; mask the rest depending on hint level
  const rest = name.replace(/^huge\s+/i, '');
  const words = rest.split(/\s+/);
  return (
    'Huge ' +
    words
      .map((w) => {
        if (level <= 0) return w.replace(/./g, '_');
        if (level === 1) return w[0] + w.slice(1).replace(/./g, '_');
        if (level === 2) {
          return w
            .split('')
            .map((ch, idx) => (idx === 0 || idx === w.length - 1 ? ch : '_'))
            .join('');
        }
        return w
          .split('')
          .map((ch, idx) => (idx % 2 === 0 ? ch : '_'))
          .join('');
      })
      .join(' ')
  );
}

function formatRap(val?: number): string {
  if (!val || val <= 0) return 'Unknown RAP';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B Gems`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M Gems`;
  return `${Math.round(val / 1_000)}K Gems`;
}

export const GuessTheHuge: React.FC<MinigameProps> = ({
  settings,
  pets,
  rap,
  latestChat,
  command,
  isStage,
  onRequestStart,
  onGameEnd,
}) => {
  const [status, setStatus] = useState<'idle' | 'playing' | 'revealed' | 'finished'>('idle');
  const [targetPet, setTargetPet] = useState<PetRecord | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [secondsToHint, setSecondsToHint] = useState(HINT_INTERVAL_SEC);
  const [showSpoiler, setShowSpoiler] = useState(false);
  const [recentGuesses, setRecentGuesses] = useState<Array<{ id: string; user: string; text: string }>>([]);
  const [winner, setWinner] = useState<Participant | null>(null);

  const lastCmdRef = useRef<number>(0);
  const lastChatIdRef = useRef<string>('');
  const usedIdsRef = useRef<Set<string>>(new Set());

  // Curated pool of 50 distinct real PS99 Huge pets
  const fiftyHuges = useMemo(() => {
    const allHuges = pets.filter((p) => p.huge && p.thumbnailId && p.name.toLowerCase().startsWith('huge '));
    if (allHuges.length <= 50) return allHuges;
    const step = allHuges.length / 50;
    const picked: PetRecord[] = [];
    for (let i = 0; i < 50; i++) {
      picked.push(allHuges[Math.floor(i * step)]);
    }
    return picked;
  }, [pets]);

  const startRound = () => {
    const pool = fiftyHuges.length > 0 ? fiftyHuges : [FALLBACK_PET];
    let unused = pool.filter((p) => !usedIdsRef.current.has(p.id));
    if (unused.length === 0) {
      usedIdsRef.current.clear();
      unused = pool;
    }
    const chosen = unused[Math.floor(Math.random() * unused.length)];
    usedIdsRef.current.add(chosen.id);

    sound.playStart();
    setTargetPet(chosen);
    setHintLevel(0);
    setSecondsToHint(HINT_INTERVAL_SEC);
    setRecentGuesses([]);
    setWinner(null);
    setShowSpoiler(false);
    setStatus('playing');
  };

  const resetRound = () => {
    setStatus('idle');
    setTargetPet(null);
    setHintLevel(0);
    setSecondsToHint(HINT_INTERVAL_SEC);
    setRecentGuesses([]);
    setWinner(null);
  };

  // 50-second progressive hint timer
  useEffect(() => {
    if (status !== 'playing') return;
    const id = window.setInterval(() => {
      setSecondsToHint((sec) => {
        if (sec <= 1) {
          setHintLevel((lvl) => {
            const next = Math.min(4, lvl + 1);
            if (next !== lvl) sound.playBounce();
            return next;
          });
          return HINT_INTERVAL_SEC;
        }
        return sec - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  // Live Chat Guessing Listener
  useEffect(() => {
    if (status !== 'playing' || !targetPet || !latestChat) return;
    if (latestChat.id === lastChatIdRef.current) return;
    lastChatIdRef.current = latestChat.id;

    const guessText = normalizeGuess(latestChat.text);
    if (!guessText || guessText.startsWith('!')) return;

    setRecentGuesses((prev) =>
      [{ id: latestChat.id, user: latestChat.authorName, text: latestChat.text }, ...prev].slice(0, 8)
    );

    const fullTarget = normalizeGuess(targetPet.name);
    const shortTarget = normalizeGuess(targetPet.name.replace(/^huge\s+/i, ''));

    const matched =
      guessText === fullTarget ||
      guessText === shortTarget ||
      (shortTarget.length >= 4 && guessText.includes(shortTarget));

    if (matched) {
      const winParticipant: Participant = {
        id: `guess-${Date.now()}`,
        username: latestChat.authorName.toLowerCase(),
        displayName: latestChat.authorName,
        pet: targetPet,
        variant: 'Normal',
        joinedAt: Date.now(),
        source: latestChat.source === 'youtube' ? 'youtube' : 'sim',
      };
      setWinner(winParticipant);
      setStatus('finished');
      onGameEnd?.({
        game: 'guess-huge',
        winnerUsername: winParticipant.displayName,
        winnerPetName: targetPet.name,
        winnerVariant: 'Normal',
        prize: settings.winnerPrize,
        participantCount: 1,
        details: `Guessed ${targetPet.name} after ${hintLevel} hint${hintLevel === 1 ? '' : 's'}!`,
      });
    }
  }, [latestChat, status, targetPet, hintLevel, settings.winnerPrize, onGameEnd]);

  useEffect(() => {
    if (!command || command.nonce === lastCmdRef.current) return;
    lastCmdRef.current = command.nonce;
    if (command.type === 'START_GAME') startRound();
    if (command.type === 'RESET_GAME') resetRound();
  }, [command]);

  const imgUrl = targetPet ? getPetImageUrl(targetPet, 'Normal') : null;
  const imgFilter =
    status === 'finished' || status === 'revealed'
      ? 'none'
      : hintLevel === 0
        ? 'brightness(0) blur(14px)'
        : hintLevel === 1
          ? 'brightness(0) blur(8px)'
          : hintLevel === 2
            ? 'blur(15px) saturate(1.2)'
            : hintLevel === 3
              ? 'blur(8px)'
              : 'blur(3px)';

  const hintsList: string[] = [];
  if (targetPet) {
    const wordsAfterHuge = targetPet.name.replace(/^huge\s+/i, '').split(/\s+/).length;
    if (hintLevel >= 1) {
      hintsList.push(`Hint 1: ${wordsAfterHuge} word${wordsAfterHuge > 1 ? 's' : ''} after "Huge" • Pattern: ${maskPetName(targetPet.name, 1)}`);
    }
    if (hintLevel >= 2) {
      const clue = targetPet.indexDesc?.trim()
        ? targetPet.indexDesc
        : `RAP Value: ${formatRap(rap[targetPet.name.toLowerCase()])}`;
      hintsList.push(`Hint 2: ${clue}`);
    }
    if (hintLevel >= 3) {
      hintsList.push(`Hint 3: Letters Revealed -> ${maskPetName(targetPet.name, 2)}`);
    }
    if (hintLevel >= 4) {
      hintsList.push(`Hint 4 (Final): ${maskPetName(targetPet.name, 3)}`);
    }
  }

  return (
    <div className="game-stage-shell">
      <div className="stage-top-bar">
        <div className="stage-title-badge">
          <HelpCircle size={18} />
          <span>GUESS THE HUGE</span>
        </div>

        <div className="royale-counter">
          POOL: <strong>{fiftyHuges.length}</strong> HUGES •{' '}
          {status === 'playing' ? (
            <>
              NEXT HINT IN <strong>{secondsToHint}s</strong>
            </>
          ) : (
            '1 HINT EVERY 50s'
          )}
        </div>

        {!isStage && (
          <div className="stage-actions">
            {status === 'playing' && (
              <>
                <button
                  className="btn-chunky btn-amber"
                  onClick={() => {
                    setHintLevel((l) => Math.min(4, l + 1));
                    setSecondsToHint(HINT_INTERVAL_SEC);
                    sound.playBounce();
                  }}
                  disabled={hintLevel >= 4}
                >
                  <Lightbulb size={15} />
                  Next Hint
                </button>
                <button
                  className="btn-chunky btn-slate"
                  onClick={() => setStatus('revealed')}
                >
                  Reveal
                </button>
              </>
            )}
            <button
              className="btn-chunky btn-green"
              onClick={() => (onRequestStart ? onRequestStart() : startRound())}
            >
              <Play size={15} />
              {status === 'idle' ? 'Start Guess' : 'New Huge'}
            </button>
            <button className="btn-chunky btn-slate" onClick={resetRound}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        )}
      </div>

      <div className="stage-announcement">
        Type the name of the Huge pet in YouTube live chat! First viewer to guess it correctly wins!
      </div>

      {!targetPet ? (
        <div className="empty-stage-msg">
          Click "Start Guess" to pick 1 of 50 Huge Pets! Chat guesses live — 1 new hint drops every 50 seconds.
        </div>
      ) : (
        <div className="guess-layout">
          <div className="guess-main-card">
            <div className="guess-silhouette-box">
              {imgUrl && (
                <img
                  src={imgUrl}
                  alt="Mystery Huge Pet"
                  draggable={false}
                  className="guess-pet-img"
                  style={{ filter: imgFilter }}
                />
              )}
            </div>

            <div className="guess-masked-title">
              {status === 'finished' || status === 'revealed'
                ? targetPet.name
                : maskPetName(targetPet.name, hintLevel)}
            </div>

            {status === 'playing' && (
              <div className="hint-progress-bar">
                <div
                  className="hint-progress-fill"
                  style={{ width: `${((HINT_INTERVAL_SEC - secondsToHint) / HINT_INTERVAL_SEC) * 100}%` }}
                />
              </div>
            )}

            <div className="hints-stack">
              {hintsList.length === 0 ? (
                <div className="hint-chip muted">First hint unlocks in {secondsToHint}s...</div>
              ) : (
                hintsList.map((h, i) => (
                  <div key={i} className="hint-chip">
                    <Lightbulb size={14} />
                    <span>{h}</span>
                  </div>
                ))
              )}
            </div>

            {!isStage && status === 'playing' && (
              <button
                className="btn-mini btn-slate"
                style={{ marginTop: 8 }}
                onClick={() => setShowSpoiler((s) => !s)}
              >
                {showSpoiler ? <EyeOff size={13} /> : <Eye size={13} />}
                {showSpoiler ? `Answer: ${targetPet.name}` : 'Peek Answer (Streamer Only)'}
              </button>
            )}
          </div>

          <div className="guess-feed-col">
            <h4>LIVE GUESSES</h4>
            {recentGuesses.length === 0 ? (
              <p className="empty-mini">Waiting for guesses in chat...</p>
            ) : (
              recentGuesses.map((g) => (
                <div key={g.id} className="chat-line">
                  <span className="chat-user">{g.user}:</span> {g.text}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {winner && status === 'finished' && (
        <WinnerBanner
          winner={winner}
          prize={settings.winnerPrize}
          subtitle={`Correctly guessed ${targetPet?.name}!`}
          onPlayAgain={resetRound}
          isStage={isStage}
        />
      )}
    </div>
  );
};
