import React, { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { EggRecord, GameSettings, MinigameId, PetRecord, SyncState } from '../types';
import { CaseOpening } from '../games/CaseOpening';
import { GuessTheHuge } from '../games/GuessTheHuge';
import { HugeHideAndSeek } from '../games/HugeHideAndSeek';
import { PetPlinko } from '../games/PetPlinko';
import { PetSumo } from '../games/PetSumo';
import { PetLasers } from '../games/PetLasers';
import { PetWheel } from '../games/PetWheel';
import { LuckyTiles } from '../games/LuckyTiles';
import { DiamondRush } from '../games/DiamondRush';
import { sound } from '../utils/sound';

const DEFAULT_SETTINGS: GameSettings = {
  maxParticipants: 40,
  giveawayCommand: '!giveaway',
  winnerPrize: '10M Diamonds (In-Game)',
  allowHugeInRandom: true,
  allowTitanicInRandom: false,
  soundEnabled: true,
  soundVolume: 0.45,
  obsTransparentBg: false,
  gameSpeed: 'normal',
  roundDurationSec: 7,
  tileGridSize: 5,
};

interface StageViewProps {
  pets: PetRecord[];
  eggs: EggRecord[];
  rap: Record<string, number>;
}

export const StageView: React.FC<StageViewProps> = ({ pets, eggs, rap }) => {
  const [sync, setSync] = useState<SyncState>({
    activeGame: 'cases',
    participants: [],
    settings: DEFAULT_SETTINGS,
    lastCommand: null,
    entriesOpen: true,
  });
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    sound.enabled = sync.settings.soundEnabled;
    sound.volume = sync.settings.soundVolume;
  }, [sync.settings.soundEnabled, sync.settings.soundVolume]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const tokenParam = new URLSearchParams(window.location.search).get('token');
    const wsUrl = tokenParam
      ? `${proto}//${window.location.host}/ws?token=${encodeURIComponent(tokenParam)}`
      : `${proto}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg?.type === 'SYNC_STATE' && msg.payload) {
            setSync(msg.payload);
          }
        } catch {
          // Ignore invalid messages
        }
      };
      ws.onclose = () => {
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 1500);
      };
    };

    connect();

    const bc = new BroadcastChannel('ps99-stream-sync');
    bc.onmessage = (ev) => {
      if (ev.data?.type === 'SYNC_STATE' && ev.data.payload) {
        setSync(ev.data.payload);
      }
    };

    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
      bc.close();
    };
  }, []);

  const renderGame = (id: MinigameId) => {
    const props = {
      participants: sync.participants,
      settings: sync.settings,
      pets,
      eggs,
      rap,
      command: sync.lastCommand,
      isStage: true,
    };

    switch (id) {
      case 'cases':
        return <CaseOpening {...props} />;
      case 'guess-huge':
        return <GuessTheHuge {...props} />;
      case 'hide-and-seek':
        return <HugeHideAndSeek {...props} />;
      case 'pet-plinko':
        return <PetPlinko {...props} />;
      case 'pet-sumo':
        return <PetSumo {...props} />;
      case 'pet-lasers':
        return <PetLasers {...props} />;
      case 'pet-wheel':
        return <PetWheel {...props} />;
      case 'lucky-tiles':
        return <LuckyTiles {...props} />;
      case 'diamond-rush':
        return <DiamondRush {...props} />;
    }
  };

  return (
    <div className={`obs-stage-root ${sync.settings.obsTransparentBg ? 'obs-transparent' : ''}`}>
      <div className="obs-stage-frame">
        {renderGame(sync.activeGame)}
        {sync.settings.winnerPrize?.trim() && (
          <div className="obs-prize-pill">
            <Gift size={15} />
            <span>Prize: {sync.settings.winnerPrize}</span>
          </div>
        )}
      </div>
      <div className="obs-stage-watermark">
        Unofficial PS99 Fan Arcade • Type {sync.settings.giveawayCommand} &lt;RobloxUsername&gt; •{' '}
        {connected ? 'Live Synced' : 'Reconnecting...'}
      </div>
    </div>
  );
};
