export type PetVariant = 'Normal' | 'Golden' | 'Rainbow' | 'Shiny';

export type MinigameId =
  | 'cases'
  | 'guess-huge'
  | 'hide-and-seek'
  | 'pet-sumo'
  | 'pet-lasers'
  | 'pet-plinko'
  | 'pet-wheel'
  | 'lucky-tiles'
  | 'diamond-rush';

export interface PetRecord {
  id: string;
  name: string;
  category: string;
  rarity: string;
  rarityNumber: number;
  thumbnailId: string | null;
  goldenThumbnailId: string | null;
  huge: boolean;
  titanic: boolean;
  fly: boolean;
  indexDesc: string;
  power: number;
}

export interface EggRecord {
  id: string;
  name: string;
  category: string;
  rarity: string;
  iconId: string | null;
  pets: Array<{ name: string; chance: number }>;
}

export interface Participant {
  id: string;
  username: string; // lowercase Roblox username key
  displayName: string; // Roblox username as entered
  youtubeChannelId?: string;
  youtubeDisplayName?: string;
  pet: PetRecord;
  variant: PetVariant;
  joinedAt: number;
  source: 'youtube' | 'manual' | 'sim';
}

export interface GameSettings {
  maxParticipants: number;
  giveawayCommand: string;
  winnerPrize: string;
  allowHugeInRandom: boolean;
  allowTitanicInRandom: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  obsTransparentBg: boolean;
  gameSpeed: 'normal' | 'fast' | 'turbo';
  roundDurationSec: number;
  tileGridSize: number;
}

export interface GameHistoryEntry {
  id: string;
  game: MinigameId;
  winnerUsername: string;
  winnerPetName: string;
  winnerVariant: PetVariant;
  prize: string;
  participantCount: number;
  timestamp: number;
  details: string;
}

export interface ChatMessage {
  id: string;
  authorChannelId: string;
  authorName: string;
  text: string;
  source: 'youtube' | 'sim';
  timestamp: number;
  registeredUsername?: string;
  rejectedReason?: string;
}

export type GameCommand =
  | { type: 'START_GAME'; nonce: number }
  | { type: 'RESET_GAME'; nonce: number };

export interface SyncState {
  activeGame: MinigameId;
  participants: Participant[];
  settings: GameSettings;
  lastCommand: GameCommand | null;
  entriesOpen: boolean;
}
