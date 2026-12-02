import { EggRecord, GameCommand, GameHistoryEntry, GameSettings, Participant, PetRecord } from '../types';

export interface MinigameProps {
  participants: Participant[];
  settings: GameSettings;
  pets: PetRecord[];
  eggs: EggRecord[];
  rap: Record<string, number>;
  command: GameCommand | null;
  isStage?: boolean;
  onRequestStart?: () => void;
  onGameEnd?: (entry: Omit<GameHistoryEntry, 'id' | 'timestamp'>) => void;
}
