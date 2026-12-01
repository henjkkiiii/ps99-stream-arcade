import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Trophy, RotateCcw, Copy, Check, Gift } from 'lucide-react';
import { Participant } from '../types';
import { PetSprite } from './PetSprite';
import { sound } from '../utils/sound';

interface WinnerBannerProps {
  winner: Participant;
  prize?: string;
  subtitle?: string;
  onPlayAgain?: () => void;
  isStage?: boolean;
}

export const WinnerBanner: React.FC<WinnerBannerProps> = ({
  winner,
  prize,
  subtitle,
  onPlayAgain,
  isStage,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    sound.playWin();
    try {
      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.56 },
        colors: ['#facc15', '#38bdf8', '#f472b6', '#4ade80', '#a855f7'],
      });
    } catch {
      // Ignore confetti errors in headless environments
    }
  }, [winner.id]);

  const copyUsername = () => {
    navigator.clipboard.writeText(winner.displayName).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="winner-overlay" role="dialog" aria-label="Game Winner">
      <div className="winner-card">
        <div className="winner-crown">
          <Trophy size={28} />
          <span>WINNER</span>
        </div>

        <div className="winner-pet-wrap">
          <PetSprite pet={winner.pet} variant={winner.variant} size={108} showBadge animateBounce />
        </div>

        <div className="winner-username-row">
          <h3 className="winner-name">{winner.displayName}</h3>
          {!isStage && (
            <button
              className="btn-mini btn-blue"
              onClick={copyUsername}
              title="Copy winning Roblox username"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>

        <p className="winner-pet-label">
          {winner.variant !== 'Normal' ? `${winner.variant} ` : ''}
          {winner.pet.name}
        </p>

        {prize && prize.trim() && (
          <div className="winner-prize-pill">
            <Gift size={16} />
            <span>Prize: {prize}</span>
          </div>
        )}

        {subtitle && <p className="winner-sub">{subtitle}</p>}

        {!isStage && onPlayAgain && (
          <button className="btn-chunky btn-green" onClick={onPlayAgain}>
            <RotateCcw size={16} />
            Replay With Same Viewers
          </button>
        )}
      </div>
    </div>
  );
};
