import { EggRecord, GameCommand, GameHistoryEntry, GameSettings, Participant, PetRecord } from '../types';

export interface MinigameProps {
  participants: Participant[];
  settings: GameSettings;
  pets: PetRecord[];
  eggs: EggRecord[];
  command: GameCommand | null;
  isStage?: boolean;
  onGameEnd?: (entry: Omit<GameHistoryEntry, 'id' | 'timestamp'>) => void;
}
