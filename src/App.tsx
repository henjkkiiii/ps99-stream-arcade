import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CircleDot,
  Copy,
  Disc,
  ExternalLink,
  Eye,
  Gem,
  Gift,
  Grid,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  MessageSquare,
  PackageOpen,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Shuffle,
  Swords,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  ChatMessage,
  EggRecord,
  GameCommand,
  GameHistoryEntry,
  GameSettings,
  MinigameId,
  Participant,
  PetRecord,
  PetVariant,
  SyncState,
} from './types';
import { PetSprite } from './components/PetSprite';
import { PetLibraryModal } from './components/PetLibraryModal';
import { StageView } from './components/StageView';
import { CaseOpening } from './games/CaseOpening';
import { GuessTheHuge } from './games/GuessTheHuge';
import { HugeHideAndSeek } from './games/HugeHideAndSeek';
import { PetPlinko } from './games/PetPlinko';
import { PetSumo } from './games/PetSumo';
import { PetLasers } from './games/PetLasers';
import { PetWheel } from './games/PetWheel';
import { LuckyTiles } from './games/LuckyTiles';
import { DiamondRush } from './games/DiamondRush';
import { extractGiveawayRobloxUsername } from './utils/chatIntegration';
import { pickRandomPet } from './utils/petHelpers';
import { sound } from './utils/sound';

const SETTINGS_KEY = 'ps99_arcade_settings_v2';
const HISTORY_KEY = 'ps99_arcade_history_v2';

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
  roundDurationSec: 18,
  tileGridSize: 5,
};

const GAMES: Array<{ id: MinigameId; label: string; desc: string; icon: React.ReactNode }> = [
  {
    id: 'cases',
    label: 'Case Battles',
    desc: 'Multi-round PS99 crate battle — highest total RAP gem value wins!',
    icon: <PackageOpen size={16} />,
  },
  {
    id: 'guess-huge',
    label: 'Guess the Huge',
    desc: '50 Huge pets! Chat guesses live — 1 new hint drops every 50 seconds!',
    icon: <HelpCircle size={16} />,
  },
  {
    id: 'hide-and-seek',
    label: 'Huge Hide & Seek',
    desc: 'Pitch-black horror hunt — survive the unpredictable Huge Seeker!',
    icon: <Eye size={16} />,
  },
  {
    id: 'pet-sumo',
    label: 'Pet Sumo',
    desc: 'Shrinking knockback ring with 2x Super Slam orbs — last pet standing!',
    icon: <Swords size={16} />,
  },
  {
    id: 'pet-lasers',
    label: 'Laser Dodge',
    desc: 'Survive escalating neon boss laser waves — don’t get zapped!',
    icon: <Zap size={16} />,
  },
  {
    id: 'pet-plinko',
    label: 'Pet Plinko',
    desc: 'Multi-round pyramid drop — lowest multiplier is eliminated each round!',
    icon: <CircleDot size={16} />,
  },
  {
    id: 'pet-wheel',
    label: 'Pet Wheel',
    desc: 'Elimination neon prize wheel — last pet on the wheel wins!',
    icon: <Disc size={16} />,
  },
  {
    id: 'lucky-tiles',
    label: 'Disco Mines',
    desc: 'Spinning disco floor — step off the 3 glowing red mines before BOOM!',
    icon: <Grid size={16} />,
  },
  {
    id: 'diamond-rush',
    label: 'Diamond Rush',
    desc: 'Grab cyan, pink (+3), and gold (+5) gems — lowest collector is out!',
    icon: <Gem size={16} />,
  },
];

const SIM_ROBLOX_NAMES = [
  'RobloxPlayer123',
  'AxolotlKing99',
  'CatCollector',
  'LuckyHatcher',
  'RainbowDash99',
  'GildedGamer',
  'ShinyHunterX',
  'DiamondMiner',
  'ChestCrusher',
  'SummitClimber',
  'TileMaster99',
  'HugeSeekerFan',
];

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadHistory(): GameHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const isStageRoute =
    window.location.pathname === '/stage' ||
    new URLSearchParams(window.location.search).get('view') === 'stage';

  const stageToken = new URLSearchParams(window.location.search).get('token');

  const [authState, setAuthState] = useState<'checking' | 'locked' | 'unlocked'>('checking');
  const [obsToken, setObsToken] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');

  const [pets, setPets] = useState<PetRecord[]>([]);
  const [eggs, setEggs] = useState<EggRecord[]>([]);
  const [rap, setRap] = useState<Record<string, number>>({});
  const [dbStatus, setDbStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const query = stageToken ? `?token=${encodeURIComponent(stageToken)}` : '';
    fetch(`/api/auth/status${query}`)
      .then((r) => r.json())
      .then((d) => {
        if (isStageRoute ? d.obsAuthorized : d.authenticated) {
          if (d.obsToken) setObsToken(d.obsToken);
          setAuthState('unlocked');
        } else {
          setAuthState('locked');
        }
      })
      .catch(() => setAuthState('locked'));
  }, [isStageRoute, stageToken]);

  useEffect(() => {
    if (authState !== 'unlocked') return;
    const tokenQ = isStageRoute && stageToken ? `?token=${encodeURIComponent(stageToken)}` : '';
    Promise.all([
      fetch(`/api/pets${tokenQ}`).then((r) => r.json()),
      fetch(`/api/eggs${tokenQ}`).then((r) => r.json()),
      fetch(`/api/rap${tokenQ}`).then((r) => r.json()).catch(() => ({ data: {} })),
    ])
      .then(([pJson, eJson, rJson]) => {
        if (Array.isArray(pJson?.data)) setPets(pJson.data);
        if (Array.isArray(eJson?.data)) setEggs(eJson.data);
        if (rJson?.data && typeof rJson.data === 'object') setRap(rJson.data);
        setDbStatus('ready');
      })
      .catch(() => {
        setDbStatus('error');
      });
  }, [authState, isStageRoute, stageToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data?.error || 'Incorrect password');
        return;
      }
      if (data?.obsToken) setObsToken(data.obsToken);
      setPasswordInput('');
      setAuthState('unlocked');
    } catch {
      setAuthError('Connection failed');
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setObsToken('');
    setAuthState('locked');
  };

  if (authState === 'checking') {
    return (
      <div className="auth-gate-screen">
        <div className="auth-gate-card">
          <img width="72" style={{borderRadius:"50%"}} src="/channel.jpg" alt="StevenRky Minigames" />
          <h2>Checking Access...</h2>
        </div>
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <div className="auth-gate-screen">
        <form className="auth-gate-card" onSubmit={handleLogin}>
          <img width="72" style={{borderRadius:"50%"}} src="/channel.jpg" alt="StevenRky Minigames" />
          <h2>Streamer Access Only</h2>
          <p className="hint-text">Enter the streamer password to unlock StevenRky Minigames.</p>
          <input
            type="password"
            placeholder="Enter password..."
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            autoFocus
          />
          {authError && <p className="auth-error">{authError}</p>}
          <button type="submit" className="btn-chunky btn-blue">
            <Lock size={16} />
            Unlock Site
          </button>
        </form>
      </div>
    );
  }

  if (isStageRoute) {
    return <StageView pets={pets} eggs={eggs} rap={rap} />;
  }

  return (
    <ControlPanel
      pets={pets}
      eggs={eggs}
      rap={rap}
      dbStatus={dbStatus}
      obsToken={obsToken}
      onLogout={handleLogout}
    />
  );
}

interface ControlPanelProps {
  pets: PetRecord[];
  eggs: EggRecord[];
  rap: Record<string, number>;
  dbStatus: 'loading' | 'ready' | 'error';
  obsToken: string;
  onLogout: () => void;
}

const ControlPanel: React.FC<ControlPanelProps> = ({
  pets,
  eggs,
  rap,
  dbStatus,
  obsToken,
  onLogout,
}) => {
  const [activeGame, setActiveGame] = useState<MinigameId>('cases');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [history, setHistory] = useState<GameHistoryEntry[]>(loadHistory);
  const [lastCommand, setLastCommand] = useState<GameCommand | null>(null);

  const [sideTab, setSideTab] = useState<'chat' | 'roster' | 'settings' | 'history'>('chat');
  const [entriesOpen, setEntriesOpen] = useState(true);

  // Manual entry
  const [manualName, setManualName] = useState('');

  // YouTube Live Chat state
  const [ytUrl, setYtUrl] = useState('');
  const [ytApiKeyInput, setYtApiKeyInput] = useState('');
  const [hasYtApiKey, setHasYtApiKey] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [ytStatus, setYtStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [ytDetail, setYtDetail] = useState('Not connected');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Simulated Chat
  const [simAuthor, setSimAuthor] = useState('YouTubeViewer1');
  const [simText, setSimText] = useState('!giveaway RobloxPlayer123');

  // Pet Library & Pre-Round Prize Prompt modal
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [assignTargetId, setAssignTargetId] = useState<string | null>(null);
  const [copiedObs, setCopiedObs] = useState(false);
  const [prizePromptOpen, setPrizePromptOpen] = useState(false);
  const [prizeDraft, setPrizeDraft] = useState('');

  const wsSyncRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);

  // Persist settings & history
  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    sound.enabled = settings.soundEnabled;
    sound.volume = settings.soundVolume;
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  }, [history]);

  // Fetch initial YouTube config/status
  useEffect(() => {
    fetch('/api/youtube/status')
      .then((r) => r.json())
      .then((d) => {
        setHasYtApiKey(Boolean(d.hasApiKey));
        if (d.status) setYtStatus(d.status);
        if (d.detail) setYtDetail(d.detail);
      })
      .catch(() => {});
  }, []);

  const registerParticipant = useCallback(
    (
      rawRobloxName: string,
      source: 'youtube' | 'manual' | 'sim',
      youtubeChannelId?: string,
      youtubeDisplayName?: string
    ): { ok: boolean; reason?: string } => {
      const clean = rawRobloxName.trim().replace(/^@/, '');
      if (!clean) return { ok: false, reason: 'Invalid username' };
      const key = clean.toLowerCase();

      let result: { ok: boolean; reason?: string } = { ok: false };

      setParticipants((prev) => {
        if (prev.length >= settings.maxParticipants) {
          result = { ok: false, reason: 'Lobby full' };
          return prev;
        }
        if (prev.some((p) => p.username === key)) {
          result = { ok: false, reason: 'Duplicate Roblox username' };
          return prev;
        }
        if (youtubeChannelId && prev.some((p) => p.youtubeChannelId === youtubeChannelId)) {
          result = { ok: false, reason: 'YouTube account already entered' };
          return prev;
        }

        const { pet, variant } = pickRandomPet(pets, settings);
        const next: Participant = {
          id: `${key}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          username: key,
          displayName: clean,
          youtubeChannelId,
          youtubeDisplayName,
          pet,
          variant,
          joinedAt: Date.now(),
          source,
        };
        result = { ok: true };
        sound.playJoin();
        return [...prev, next];
      });

      return result;
    },
    [pets, settings]
  );

  const handleIncomingYouTubeMessage = useCallback(
    (
      authorChannelId: string,
      authorName: string,
      text: string,
      source: 'youtube' | 'sim'
    ) => {
      const extracted = extractGiveawayRobloxUsername(text, settings.giveawayCommand);
      let registeredUsername: string | undefined;
      let rejectedReason: string | undefined;

      if (extracted) {
        if (!entriesOpen) {
          rejectedReason = 'Entries closed';
        } else {
          const res = registerParticipant(extracted, source, authorChannelId, authorName);
          if (res.ok) {
            registeredUsername = extracted;
          } else {
            rejectedReason = res.reason;
          }
        }
      }

      setChatMessages((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random()}`,
            authorChannelId,
            authorName,
            text,
            source,
            timestamp: Date.now(),
            registeredUsername,
            rejectedReason,
          },
          ...prev,
        ].slice(0, 80)
      );
    },
    [entriesOpen, settings.giveawayCommand, registerParticipant]
  );

  const handleChatRef = useRef(handleIncomingYouTubeMessage);
  handleChatRef.current = handleIncomingYouTubeMessage;

  // Setup WebSocket & BroadcastChannel sync
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const ws = new WebSocket(wsUrl);
      wsSyncRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg?.type === 'YT_STATUS' && msg.payload) {
            setYtStatus(msg.payload.status);
            setYtDetail(msg.payload.detail || '');
          } else if (msg?.type === 'YT_CHAT_MESSAGE' && msg.payload) {
            handleChatRef.current(
              msg.payload.authorChannelId,
              msg.payload.authorDisplayName,
              msg.payload.text,
              'youtube'
            );
          }
        } catch {
          // Ignore invalid JSON
        }
      };

      ws.onclose = () => {
        if (wsSyncRef.current === ws) wsSyncRef.current = null;
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };
    connect();

    bcRef.current = new BroadcastChannel('ps99-stream-sync');

    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsSyncRef.current?.close();
      bcRef.current?.close();
    };
  }, []);

  const broadcastState = useCallback((state: SyncState) => {
    const payload = JSON.stringify({ type: 'SYNC_STATE', payload: state });
    if (wsSyncRef.current?.readyState === WebSocket.OPEN) {
      wsSyncRef.current.send(payload);
    }
    bcRef.current?.postMessage({ type: 'SYNC_STATE', payload: state });
  }, []);

  useEffect(() => {
    broadcastState({
      activeGame,
      participants,
      settings,
      lastCommand,
      entriesOpen,
    });
  }, [activeGame, participants, settings, lastCommand, entriesOpen, broadcastState]);

  const saveYtApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytApiKeyInput.trim()) return;
    const res = await fetch('/api/youtube/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: ytApiKeyInput.trim() }),
    });
    if (res.ok) {
      setHasYtApiKey(true);
      setYtApiKeyInput('');
      setShowKeyInput(false);
    }
  };

  const connectYouTube = async () => {
    if (!ytUrl.trim()) return;
    setYtStatus('connecting');
    setYtDetail('Connecting to YouTube live chat...');
    const res = await fetch('/api/youtube/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: ytUrl.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setYtStatus('error');
      setYtDetail(data?.error || 'Failed to connect');
    }
  };

  const disconnectYouTube = async () => {
    await fetch('/api/youtube/disconnect', { method: 'POST' });
    setYtStatus('disconnected');
    setYtDetail('Disconnected');
  };

  const sendSimChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!simAuthor.trim() || !simText.trim()) return;
    const fakeChannelId = `sim-yt-${simAuthor.trim().toLowerCase()}`;
    handleIncomingYouTubeMessage(fakeChannelId, simAuthor.trim(), simText.trim(), 'sim');
  };

  const addSimulatedBatch = () => {
    const shuffled = [...SIM_ROBLOX_NAMES].sort(() => Math.random() - 0.5).slice(0, 6);
    shuffled.forEach((robloxName, idx) => {
      window.setTimeout(() => {
        const ytId = `sim-yt-${robloxName.toLowerCase()}`;
        handleIncomingYouTubeMessage(
          ytId,
          `YT_${robloxName}`,
          `${settings.giveawayCommand} ${robloxName}`,
          'sim'
        );
      }, idx * 85);
    });
  };

  const addManualParticipant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    registerParticipant(manualName.trim(), 'manual');
    setManualName('');
  };

  const startNewGiveaway = () => {
    setParticipants([]);
    setEntriesOpen(true);
    setLastCommand({ type: 'RESET_GAME', nonce: Date.now() + Math.random() });
  };

  const rerollAllPets = () => {
    setParticipants((prev) =>
      prev.map((p) => {
        const { pet, variant } = pickRandomPet(pets, settings);
        return { ...p, pet, variant };
      })
    );
    sound.playBounce();
  };

  const assignPetToParticipant = (pet: PetRecord, variant: PetVariant) => {
    if (!assignTargetId) return;
    setParticipants((prev) =>
      prev.map((p) => (p.id === assignTargetId ? { ...p, pet, variant } : p))
    );
    setAssignTargetId(null);
    sound.playJoin();
  };

  const recordGameEnd = useCallback((entry: Omit<GameHistoryEntry, 'id' | 'timestamp'>) => {
    setHistory((prev) =>
      [
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
        },
        ...prev,
      ].slice(0, 50)
    );
  }, []);

  const issueStageCommand = (type: GameCommand['type']) => {
    setLastCommand({ type, nonce: Date.now() + Math.random() });
  };

  const obsUrl = obsToken
    ? `${window.location.origin}/stage?token=${encodeURIComponent(obsToken)}`
    : `${window.location.origin}/stage`;

  const copyObsUrl = () => {
    navigator.clipboard.writeText(obsUrl).then(() => {
      setCopiedObs(true);
      setTimeout(() => setCopiedObs(false), 1800);
    });
  };

  const renderActiveGame = () => {
    const props = {
      participants,
      settings,
      pets,
      eggs,
      rap,
      latestChat: chatMessages[0] || null,
      command: lastCommand,
      isStage: false,
      onRequestStart: () => {
        setPrizeDraft(settings.winnerPrize || '');
        setPrizePromptOpen(true);
      },
      onGameEnd: recordGameEnd,
    };

    switch (activeGame) {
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

  const assignTarget = participants.find((p) => p.id === assignTargetId);

  return (
    <div className="casino-shell">
      <aside className="left-sidebar">
        <div className="sidebar-logo">
          <div className="logo-gem-wrap">
            <Gem size={18} />
          </div>
          <div className="logo-text">
            <span className="logo-title">StevenRky</span>
            <span className="logo-99">Minigames</span>
          </div>
        </div>

        <div className="sidebar-scroll">
          <div className="sidebar-section">
            <div className="sidebar-heading">Minigames</div>
            {GAMES.map((g) => (
              <button
                key={g.id}
                className={`nav-link ${activeGame === g.id ? 'active' : ''}`}
                title={g.desc}
                onClick={() => {
                  if (g.id !== activeGame) {
                    setActiveGame(g.id);
                    setParticipants([]);
                    setEntriesOpen(true);
                    setLastCommand({ type: 'RESET_GAME', nonce: Date.now() + Math.random() });
                  }
                }}
              >
                <span className="nav-icon">{g.icon}</span>
                <span>{g.label}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-heading">Tools</div>
            <button
              className="nav-link"
              onClick={() => {
                setAssignTargetId(null);
                setLibraryOpen(true);
              }}
            >
              <span className="nav-icon">
                <BookOpen size={16} />
              </span>
              <span>Pet Library</span>
            </button>
            <button className="nav-link" onClick={copyObsUrl} title={obsUrl}>
              <span className="nav-icon">
                <Copy size={16} />
              </span>
              <span>{copiedObs ? 'Copied OBS URL' : 'Copy OBS URL'}</span>
            </button>
            <a href={obsUrl} target="_blank" rel="noreferrer" className="nav-link">
              <span className="nav-icon">
                <ExternalLink size={16} />
              </span>
              <span>Open OBS Stage</span>
            </a>
          </div>
        </div>

        <div className="sidebar-footer-info">
          <span className={`status-dot ${ytStatus === 'connected' ? 'live' : ''}`} />
          <span>
            {dbStatus === 'ready'
              ? `${pets.length.toLocaleString()} Pets Ready`
              : dbStatus === 'loading'
                ? 'Loading Pets...'
                : 'Offline Mode'}
          </span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="entries-badge">
              <Users size={15} />
              <span>
                <strong>{participants.length}</strong> / {settings.maxParticipants} Entries
              </span>
            </div>

            <div className="prize-input-wrap" title="Set the prize for the winner before starting">
              <Gift size={15} />
              <span className="prize-label">PRIZE:</span>
              <input
                type="text"
                placeholder="Set winner prize (e.g. 10M Diamonds)"
                value={settings.winnerPrize}
                onChange={(e) => setSettings((s) => ({ ...s, winnerPrize: e.target.value }))}
              />
            </div>
          </div>

          <div className="topbar-right">
            <button className="btn-chunky btn-red" onClick={startNewGiveaway}>
              <RotateCcw size={15} />
              New Giveaway
            </button>

            <button
              className="btn-icon-round"
              onClick={() => setSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }))}
              aria-label="Toggle sound"
            >
              {settings.soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
            <button
              className="btn-icon-round"
              onClick={onLogout}
              title="Lock Site"
              aria-label="Lock Site"
            >
              <Lock size={17} />
            </button>
          </div>
        </header>

        <main className="workspace-grid">
          <section className="stage-preview-col">
            <div className="stage-canvas-box">{renderActiveGame()}</div>
          </section>

          <aside className="control-sidebar">
          <div className="sidebar-tabs">
            <button
              className={sideTab === 'chat' ? 'active' : ''}
              onClick={() => setSideTab('chat')}
            >
              <MessageSquare size={15} />
              YouTube
            </button>
            <button
              className={sideTab === 'roster' ? 'active' : ''}
              onClick={() => setSideTab('roster')}
            >
              <Users size={15} />
              Entries ({participants.length})
            </button>
            <button
              className={sideTab === 'settings' ? 'active' : ''}
              onClick={() => setSideTab('settings')}
            >
              <Settings size={15} />
              Settings
            </button>
            <button
              className={sideTab === 'history' ? 'active' : ''}
              onClick={() => setSideTab('history')}
            >
              <History size={15} />
              History
            </button>
          </div>

          <div className="sidebar-body">
            {sideTab === 'chat' && (
              <div className="panel-stack">
                <div className="panel-box">
                  <div className="panel-box-head">
                    <h3>YouTube Live Chat</h3>
                    <span className={`yt-status-pill yt-${ytStatus}`}>
                      {ytStatus.toUpperCase()}
                    </span>
                  </div>

                  <div className="input-row">
                    <input
                      type="text"
                      placeholder="Paste YouTube livestream URL..."
                      value={ytUrl}
                      onChange={(e) => setYtUrl(e.target.value)}
                    />
                    {ytStatus === 'connected' || ytStatus === 'connecting' ? (
                      <button className="btn-chunky btn-red" onClick={disconnectYouTube}>
                        Disconnect
                      </button>
                    ) : (
                      <button className="btn-chunky btn-red" onClick={connectYouTube}>
                        <Radio size={15} />
                        Connect
                      </button>
                    )}
                  </div>

                  <div className="yt-meta-row">
                    <span className="hint-text">{ytDetail}</span>
                    <button
                      className="btn-mini btn-slate"
                      onClick={() => setShowKeyInput((v) => !v)}
                    >
                      <KeyRound size={12} />
                      {hasYtApiKey ? 'API Key Set' : 'Set API Key'}
                    </button>
                  </div>

                  {showKeyInput && (
                    <form className="input-row" onSubmit={saveYtApiKey}>
                      <input
                        type="password"
                        placeholder="YouTube Data API v3 Key (saved on backend)"
                        value={ytApiKeyInput}
                        onChange={(e) => setYtApiKeyInput(e.target.value)}
                      />
                      <button type="submit" className="btn-mini btn-green">
                        Save
                      </button>
                    </form>
                  )}

                  <div className="giveaway-gate-row">
                    <button
                      className={`btn-chunky ${entriesOpen ? 'btn-green' : 'btn-slate'}`}
                      onClick={() => setEntriesOpen((o) => !o)}
                    >
                      {entriesOpen ? <Unlock size={15} /> : <Lock size={15} />}
                      {entriesOpen ? 'Giveaway Entries: OPEN' : 'Giveaway Entries: CLOSED'}
                    </button>
                  </div>

                  <p className="hint-text">
                    Viewers type <code>{settings.giveawayCommand} RobloxUsername</code> to enter.
                    Duplicate Roblox names &amp; YouTube accounts are blocked.
                  </p>
                </div>

                <div className="panel-box">
                  <div className="panel-box-head">
                    <h3>Simulated Chat (Testing)</h3>
                    <button className="btn-mini btn-teal" onClick={addSimulatedBatch}>
                      +6 Viewers
                    </button>
                  </div>
                  <form className="sim-form" onSubmit={sendSimChat}>
                    <input
                      type="text"
                      placeholder="YT Account"
                      value={simAuthor}
                      onChange={(e) => setSimAuthor(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="!giveaway RobloxPlayer123"
                      value={simText}
                      onChange={(e) => setSimText(e.target.value)}
                    />
                    <button type="submit" className="btn-chunky btn-blue">
                      Send
                    </button>
                  </form>
                </div>

                <div className="chat-feed">
                  {chatMessages.length === 0 ? (
                    <p className="empty-mini">Live &amp; simulated chat messages appear here.</p>
                  ) : (
                    chatMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`chat-line ${m.registeredUsername ? 'chat-joined' : ''}`}
                      >
                        <span className="chat-user">{m.authorName}:</span>{' '}
                        <span className="chat-text">{m.text}</span>
                        {m.registeredUsername && (
                          <span className="joined-pill">+{m.registeredUsername}</span>
                        )}
                        {m.rejectedReason && (
                          <span className="rejected-pill">{m.rejectedReason}</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {sideTab === 'roster' && (
              <div className="panel-stack">
                <form className="input-row" onSubmit={addManualParticipant}>
                  <input
                    type="text"
                    placeholder="Add Roblox username manually..."
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                  />
                  <button type="submit" className="btn-chunky btn-green">
                    <UserPlus size={15} />
                    Add
                  </button>
                </form>

                <div className="roster-toolbar">
                  <button className="btn-mini btn-indigo" onClick={rerollAllPets}>
                    <Shuffle size={13} />
                    Reroll All Pets
                  </button>
                  <button
                    className="btn-mini btn-red"
                    onClick={() => setParticipants([])}
                    disabled={participants.length === 0}
                  >
                    <Trash2 size={13} />
                    Clear All
                  </button>
                </div>

                <div className="roster-list">
                  {participants.length === 0 ? (
                    <p className="empty-mini">No participants yet.</p>
                  ) : (
                    participants.map((p) => (
                      <div key={p.id} className="roster-row">
                        <PetSprite pet={p.pet} variant={p.variant} size={40} showBadge />
                        <div className="roster-info">
                          <strong>{p.displayName}</strong>
                          <span>
                            {p.variant !== 'Normal' ? `${p.variant} ` : ''}
                            {p.pet.name}
                            {p.youtubeDisplayName ? ` • YT: ${p.youtubeDisplayName}` : ''}
                          </span>
                        </div>
                        <div className="roster-actions">
                          <button
                            className="btn-mini btn-slate"
                            onClick={() => {
                              setAssignTargetId(p.id);
                              setLibraryOpen(true);
                            }}
                          >
                            Pet
                          </button>
                          <button
                            className="btn-mini btn-red"
                            onClick={() =>
                              setParticipants((prev) => prev.filter((item) => item.id !== p.id))
                            }
                            aria-label={`Remove ${p.displayName}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {sideTab === 'settings' && (
              <div className="panel-stack settings-form">
                <label className="field">
                  <span>Max Participants</span>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={settings.maxParticipants}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        maxParticipants: Math.max(2, Math.min(100, Number(e.target.value) || 40)),
                      }))
                    }
                  />
                </label>

                <label className="field">
                  <span>Giveaway Command</span>
                  <input
                    type="text"
                    value={settings.giveawayCommand}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, giveawayCommand: e.target.value }))
                    }
                  />
                </label>

                <label className="field">
                  <span>Game Speed</span>
                  <select
                    value={settings.gameSpeed}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        gameSpeed: e.target.value as GameSettings['gameSpeed'],
                      }))
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="fast">Fast</option>
                    <option value="turbo">Turbo</option>
                  </select>
                </label>

                <label className="field">
                  <span>Round Duration (Diamond Rush, sec)</span>
                  <input
                    type="number"
                    min={4}
                    max={30}
                    value={settings.roundDurationSec}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        roundDurationSec: Math.max(4, Math.min(30, Number(e.target.value) || 7)),
                      }))
                    }
                  />
                </label>

                <label className="field">
                  <span>Lucky Tiles Grid Size</span>
                  <select
                    value={settings.tileGridSize}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, tileGridSize: Number(e.target.value) }))
                    }
                  >
                    <option value={4}>4 x 4</option>
                    <option value={5}>5 x 5</option>
                    <option value={6}>6 x 6</option>
                  </select>
                </label>

                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={settings.allowHugeInRandom}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, allowHugeInRandom: e.target.checked }))
                    }
                  />
                  <span>Include Huge pets in random rolls</span>
                </label>

                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={settings.allowTitanicInRandom}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, allowTitanicInRandom: e.target.checked }))
                    }
                  />
                  <span>Include Titanic pets in random rolls</span>
                </label>

                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={settings.obsTransparentBg}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, obsTransparentBg: e.target.checked }))
                    }
                  />
                  <span>OBS Stage Transparent Background</span>
                </label>

                <label className="field">
                  <span>Sound Volume ({Math.round(settings.soundVolume * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.soundVolume}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, soundVolume: Number(e.target.value) }))
                    }
                  />
                </label>
              </div>
            )}

            {sideTab === 'history' && (
              <div className="panel-stack">
                <div className="roster-toolbar">
                  <span>{history.length} Matches Recorded</span>
                  <button
                    className="btn-mini btn-red"
                    onClick={() => setHistory([])}
                    disabled={history.length === 0}
                  >
                    Clear History
                  </button>
                </div>

                <div className="history-list">
                  {history.length === 0 ? (
                    <p className="empty-mini">Completed minigames will be logged here.</p>
                  ) : (
                    history.map((h) => (
                      <div key={h.id} className="history-row">
                        <div className="history-top">
                          <span className="history-game">{h.game.toUpperCase()}</span>
                          <span className="history-time">
                            {new Date(h.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <strong>{h.winnerUsername}</strong> won{' '}
                        {h.prize ? <em>({h.prize})</em> : null}
                        <div className="history-detail">{h.details}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      <footer className="app-footer">
        <span>
          StevenRky Minigames is an unofficial fan project using fictional in-game rewards only. Pet
          data &amp; artwork sourced from the BIG Games PS99 Public API.
        </span>
      </footer>
      </div>

      {prizePromptOpen && (
        <div className="modal-backdrop" onClick={() => setPrizePromptOpen(false)}>
          <form
            className="auth-gate-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              setSettings((s) => ({ ...s, winnerPrize: prizeDraft.trim() }));
              setPrizePromptOpen(false);
              issueStageCommand('START_GAME');
            }}
          >
            <div className="winner-crown">
              <Gift size={24} />
              <span>SET WINNER PRIZE</span>
            </div>
            <p className="hint-text">What does the winner of this round get?</p>
            <input
              type="text"
              placeholder="e.g. 10M Diamonds, Huge Hell Rock..."
              value={prizeDraft}
              onChange={(e) => setPrizeDraft(e.target.value)}
              autoFocus
            />
            <div className="pill-group" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              {['10M Diamonds', '50M Diamonds', 'Huge Pet', 'Exclusive Egg'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="pill-btn"
                  onClick={() => setPrizeDraft(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <button type="submit" className="btn-chunky btn-green">
              <Play size={16} />
              Confirm Prize &amp; Start Round
            </button>
          </form>
        </div>
      )}

      {libraryOpen && (
        <PetLibraryModal
          pets={pets}
          onClose={() => {
            setLibraryOpen(false);
            setAssignTargetId(null);
          }}
          targetUsername={assignTarget?.displayName || null}
          onSelectPet={
            assignTargetId
              ? assignPetToParticipant
              : (pet, variant) => {
                  const name = `Guest${Math.floor(100 + Math.random() * 899)}`;
                  setParticipants((prev) => [
                    ...prev,
                    {
                      id: `${name}-${Date.now()}`,
                      username: name.toLowerCase(),
                      displayName: name,
                      pet,
                      variant,
                      joinedAt: Date.now(),
                      source: 'manual',
                    },
                  ]);
                  sound.playJoin();
                }
          }
        />
      )}
    </div>
  );
};

export default App;
