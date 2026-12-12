import {videoId} from './youtube.js'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { ChatHub } from './chat.js'
import { engines, GAME_ORDER } from './games/index.js'
import { assignSpecific, makeAssignment, petScore } from './pets.js'
import {
  HISTORY_FILE,
  SESSION_FILE,
  SETTINGS_FILE,
} from './paths.js'
import { hashColor } from './games/util.js'

const randomToken = () => crypto.randomBytes(9).toString('hex')

const DEFAULT_SETTINGS = {
  participantsLimit: 100,
  petMode: 'mixed',
  allowDuplicates: false,
  autoAssignPets: true,
  variantWeights: { regular: 60, golden: 18, rainbow: 14, shiny: 8 },
  streamerName: 'StevenRky Minigames',
  chat: {
    platform: 'off',
    twitchChannel: '',
    youtubeVideoId: '',
    youtubeApiKey: '',
    autoAddChatters: false,
    addOnMention: false,
    prefix: '!join',
    simRate: 1,
    webhookToken: randomToken(),
  },
  broadcast: {
    showJoinFeed: true,
    showWatermark: true,
    showChatTicker: true,
    sound: true,
  },
  gameSettings: {
    racing: { ...engines.racing.defaults },
    royale: { ...engines.royale.defaults },
    tournament: { ...engines.tournament.defaults },
    tiles: { ...engines.tiles.defaults },
  },
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(value, null, 2))
  } catch (err) {
    console.warn(`Could not write ${file}:`, err.message)
  }
}

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base
  const out = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || ['__proto__','prototype','constructor'].includes(key)) continue
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = deepMerge(base?.[key] && typeof base[key] === 'object' ? base[key] : {}, value)
    } else {
      out[key] = value
    }
  }
  return out
}

const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

function cleanUsername(name) {
  return String(name || '')
    .replace(/^@+/, '')
    .replace(/[^\w.-]/g, '')
    .slice(0, 25)
}

const RESERVED = new Set(['stevenrky', 'system', 'everyone', 'here'])

export class Store {
  constructor() {
    const stored = readJson(SETTINGS_FILE, {})
    this.settings = deepMerge(DEFAULT_SETTINGS, stored)
    this.freshSession = !fs.existsSync(SETTINGS_FILE)
    if (!stored.capacityVersion && this.settings.participantsLimit === 24) this.settings.participantsLimit = 100
    this.settings.capacityVersion = 2
    this.settings.variantWeights = {
      ...DEFAULT_SETTINGS.variantWeights,
      ...(stored.variantWeights || {}),
    }
    if (!this.settings.chat.webhookToken) this.settings.chat.webhookToken = randomToken()
    this.history = readJson(HISTORY_FILE, [])
    const savedSession = readJson(SESSION_FILE, { participants: [] })
    this.participants = Array.isArray(savedSession.participants)
      ? savedSession.participants.filter((p) => p?.id && p?.pet).slice(0, 100)
      : []
    this.chatMessages = []
    this.recentJoins = []
    this.game = null
    this.clients = new Map()
    this.revision = 1
    this.dirty = true
    this.lastTick = Date.now()
    this.lastFullNoticeAt = 0
    this.persistTimer = null
    this.lastWinner = this.history[0] || null
    this.chatStatus = {
      platform: this.settings.chat.platform,
      connected: false,
      detail: 'Starting chat...',
      channel: '',
    }
    this.chat = new ChatHub({
      onMessage: (msg) => this.ingestChat(msg),
      onStatus: (status) => {
        this.chatStatus = status
        this.bump()
      },
    })
    this.chat.configure({ ...this.settings.chat, youtubeApiKey: this.settings.chat.youtubeApiKey || process.env.YOUTUBE_API_KEY })
    this.timer = setInterval(() => this.tick(), 50)
    this.persistSoon()
  }

  bump() {
    this.dirty = true
    this.revision++
  }

  persistSoon() {
    if (this.persistTimer) return
    this.persistTimer = setTimeout(() => {
      this.flush()
    }, 600)
  }

  flush() {
    clearTimeout(this.persistTimer)
    this.persistTimer = null
    writeJson(SETTINGS_FILE, this.settings)
    writeJson(HISTORY_FILE, this.history)
    writeJson(SESSION_FILE, { participants: this.participants })
  }

  countRole(role) {
    let n = 0
    for (const c of this.clients.values()) if (c.role === role && c.alive) n++
    return n
  }

  publicSettings(role = 'control') {
    const copy = JSON.parse(JSON.stringify(this.settings))
    copy.chat.youtubeApiKey = ''
    copy.chat.hasYoutubeApiKey = Boolean(this.settings.chat.youtubeApiKey || process.env.YOUTUBE_API_KEY)
    if (role === 'live') {
      copy.chat = {
        platform: this.settings.chat.platform,
        prefix: this.settings.chat.prefix,
        showChatTicker: this.settings.broadcast.showChatTicker,
        showJoinFeed: this.settings.broadcast.showJoinFeed,
      }
      copy.broadcast = { ...this.settings.broadcast }
    }
    return copy
  }

  snapshot(role = 'control') {
    const now = Date.now()
    return {
      serverNow: now,
      revision: this.revision,
      freshSession: this.freshSession,
      settings: this.publicSettings(role),
      participants: this.participants,
      game: this.game?.type === 'tournament' && !this.game.done ? {
        ...this.game, champion: null,
        rounds: this.game.rounds.map(round => round.map(m => {
          if (now >= m.revealAt) return m
          return { ...m, winner: null, scoreA: null, scoreB: null,
            a: now >= m.at ? m.a : null, b: now >= m.at ? m.b : null }
        }))
      } : this.game,
      chatMessages:
        role === 'live'
          ? this.chatMessages.slice(-16)
          : this.chatMessages.slice(-60),
      recentJoins: this.recentJoins.filter((j) => now - j.at < 30000).slice(-12),
      chatStatus: this.chatStatus,
      history: this.history.slice(0, 20),
      lastWinner: this.lastWinner,
      stats: {
        participants: this.participants.length,
        limit: this.settings.participantsLimit,
        controlClients: this.countRole('control'),
        liveClients: this.countRole('live'),
        gamesPlayed: this.history.length,
        wins: this.participants.reduce((n, p) => n + (p.wins || 0), 0),
      },
    }
  }

  broadcast() {
    if (!this.clients.size) return
    const control = JSON.stringify({ type: 'state', state: this.snapshot('control') })
    const live = JSON.stringify({ type: 'state', state: this.snapshot('live') })
    for (const client of this.clients.values()) {
      if (!client.alive || client.ws.readyState !== 1 || client.ws.bufferedAmount > 512000) continue
      try {
        client.ws.send(client.role === 'live' ? live : control)
      } catch {}
    }
    this.dirty = false
  }

  broadcastEvent(name, payload = {}) {
    const data = JSON.stringify({ type: 'event', name, payload })
    for (const client of this.clients.values()) {
      if (!client.alive || client.ws.readyState !== 1) continue
      try {
        client.ws.send(data)
      } catch {}
    }
  }

  addClient(ws, role) {
    const id = crypto.randomUUID()
    this.clients.set(id, { ws, role: role === 'live' ? 'live' : 'control', alive: true })
    this.bump()
    try {
      ws.send(
        JSON.stringify({
          type: 'hello',
          role: role === 'live' ? 'live' : 'control',
          state: this.snapshot(role === 'live' ? 'live' : 'control'),
        }),
      )
    } catch {}
    return id
  }

  removeClient(id) {
    const client = this.clients.get(id)
    if (client) client.alive = false
    this.clients.delete(id)
    this.bump()
  }

  addParticipant(rawName, source = 'manual', options = {}) {
    const display = cleanUsername(rawName)
    const key = display.toLowerCase()
    if (!display || display.length < 2) {
      return { ok: false, reason: 'Enter a username with at least 2 characters.' }
    }
    if (RESERVED.has(key)) {
      return { ok: false, reason: 'That name is reserved.' }
    }
    const existing = this.participants.find((p) => p.key === key)
    if (existing) {
      existing.lastSeenAt = Date.now()
      this.bump()
      return { ok: false, reason: 'duplicate', duplicate: true, participant: existing }
    }
    if (this.participants.length >= this.settings.participantsLimit) {
      if (Date.now() - this.lastFullNoticeAt > 12000) {
        this.lastFullNoticeAt = Date.now()
        this.pushSystem(`Queue is full (${this.settings.participantsLimit}). Remove a pet or raise the limit.`)
      }
      return { ok: false, reason: 'full' }
    }

    let pet = null
    if (options.petId) pet = assignSpecific(options.petId, options.variant)
    if (!pet && this.settings.autoAssignPets) {
      const usedIds = new Set(this.settings.allowDuplicates ? [] : this.participants.map((p) => p.pet?.id))
      pet = makeAssignment({
        mode: this.settings.petMode,
        variantWeights: this.settings.variantWeights,
        usedIds,
      })
    }
    if (!pet) pet = makeAssignment({ mode: 'classic' })

    const participant = {
      id: crypto.randomUUID(),
      username: display,
      displayName: display,
      key,
      pet,
      color: hashColor(display),
      source,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
      wins: 0,
    }
    this.participants.push(participant)
    const pending = this.game
    if (pending && !pending.done && Date.now() < (pending.series?.startAt ?? pending.startAt)) {
      // Rebuild the draw before play starts, retaining the original countdown and prize.
      const round = engines[pending.type].create({
        participants: [...this.participants], settings: pending.settingsUsed, startAt: pending.startAt
      })
      this.game = { ...round, prize: pending.prize, gameName: pending.gameName, settingsUsed: pending.settingsUsed }
    }
    this.recentJoins.push({ username: display, pet, color: participant.color, source, at: Date.now() })
    if (this.recentJoins.length > 30) this.recentJoins = this.recentJoins.slice(-30)
    this.bump()
    this.persistSoon()
    this.broadcastEvent('join', {
      username: display,
      pet,
      color: participant.color,
      source,
      count: this.participants.length,
    })
    return { ok: true, participant }
  }

  removeParticipant(idOrKey) {
    const needle = String(idOrKey || '').toLowerCase()
    const before = this.participants.length
    this.participants = this.participants.filter(
      (p) => p.id !== idOrKey && p.key !== needle && p.username.toLowerCase() !== needle,
    )
    if (this.participants.length !== before) {
      this.bump()
      this.persistSoon()
      return { ok: true, removed: before - this.participants.length }
    }
    return { ok: false, reason: 'Participant not found.' }
  }

  clearParticipants() {
    const count = this.participants.length
    this.participants = []
    this.recentJoins = []
    this.bump()
    this.persistSoon()
    return { ok: true, removed: count }
  }

  assignPet(participantId, petId, variant) {
    const p = this.participants.find((x) => x.id === participantId)
    if (!p) return { ok: false, reason: 'Participant not found.' }
    const pet = assignSpecific(petId, variant)
    if (!pet) return { ok: false, reason: 'Pet not found.' }
    p.pet = pet
    p.lastSeenAt = Date.now()
    this.bump()
    this.persistSoon()
    return { ok: true, participant: p }
  }

  randomizePets() {
    const used = new Set()
    for (const p of this.participants) {
      const pet = makeAssignment({
        mode: this.settings.petMode,
        variantWeights: this.settings.variantWeights,
        usedIds: this.settings.allowDuplicates ? new Set() : used,
      })
      if (!this.settings.allowDuplicates) used.add(pet.id)
      p.pet = pet
    }
    this.bump()
    this.persistSoon()
    return { ok: true }
  }

  pushSystem(text) {
    this.chatMessages.push({
      id: `system-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username: 'StevenRky Minigames',
      text,
      platform: 'system',
      at: Date.now(),
      system: true,
    })
    if (this.chatMessages.length > 120) this.chatMessages = this.chatMessages.slice(-100)
    this.bump()
  }

  ingestChat(msg) {
    if (!msg || !msg.username) return
    this.chatMessages.push(msg)
    if (this.chatMessages.length > 120) this.chatMessages = this.chatMessages.slice(-100)

    const chat = this.settings.chat
    const text = String(msg.text || '').trim()
    const lower = text.toLowerCase()
    const prefix = ['!join','!giveaway',chat.prefix?.trim().toLowerCase()].find(cmd =>
      cmd && (lower === cmd || (lower.startsWith(cmd) && /\s/.test(lower[cmd.length]))))
    const added = []

    if (prefix) {
      const rest = text.slice(prefix.length).trim()
      const names = rest
        ? rest.split(/[,\s]+/).map((n) => cleanUsername(n)).filter(Boolean).slice(0, 6)
        : [msg.username]
      for (const name of names) {
        const result = this.addParticipant(name, msg.platform)
        if (result.ok) added.push(result.participant)
      }
    } else {
      if (chat.addOnMention) {
        const mentions = [...text.matchAll(/@([\w.-]{2,25})/g)].map((m) => m[1]).slice(0, 5)
        for (const name of mentions) {
          const result = this.addParticipant(name, msg.platform)
          if (result.ok) added.push(result.participant)
        }
      }
      if (chat.autoAddChatters) {
        const result = this.addParticipant(msg.username, msg.platform)
        if (result.ok) added.push(result.participant)
      }
    }
    
    this.bump()
  }

  mergeSettings(patch) {
    const next = deepMerge(this.settings, patch || {})
    next.participantsLimit = Math.round(clamp(Number(next.participantsLimit) || 100, 2, 100))
    if (next.participantsLimit < this.participants.length) {
      next.participantsLimit = this.participants.length
    }
    if (!GAME_ORDER.includes(next.selectedGame)) next.selectedGame = 'racing'
    if (!['mixed', 'classic', 'huge', 'titanic', 'any'].includes(next.petMode)) next.petMode = 'mixed'
    if (!['sim', 'twitch', 'youtube', 'off'].includes(next.chat.platform)) next.chat.platform = 'sim'
    next.variantWeights = {
      regular: clamp(Number(next.variantWeights?.regular) || 0, 0, 100),
      golden: clamp(Number(next.variantWeights?.golden) || 0, 0, 100),
      rainbow: clamp(Number(next.variantWeights?.rainbow) || 0, 0, 100),
      shiny: clamp(Number(next.variantWeights?.shiny) || 0, 0, 100),
    }
    if (
      next.variantWeights.regular +
        next.variantWeights.golden +
        next.variantWeights.rainbow +
        next.variantWeights.shiny <=
      0
    ) {
      next.variantWeights = { ...DEFAULT_SETTINGS.variantWeights }
    }
    next.chat.prefix = String(next.chat.prefix || '!join').slice(0, 12)
    next.chat.twitchChannel = String(next.chat.twitchChannel || '').slice(0, 40)
    next.chat.youtubeVideoId = String(next.chat.youtubeVideoId || '').slice(0, 60)
    next.chat.youtubeApiKey = String(next.chat.youtubeApiKey || '').trim().slice(0, 120)
    next.chat.simRate = clamp(Number(next.chat.simRate) || 1, 0.5, 2.5)
    next.streamerName = String(next.streamerName || '').slice(0, 40)

    for (const key of GAME_ORDER) {
      const defaults = engines[key].defaults
      const current = next.gameSettings?.[key] || {}
      const merged = {}
      for (const [k, v] of Object.entries(defaults)) {
        merged[k] =
          typeof v === 'number'
            ? Number.isFinite(Number(current[k]))
              ? Number(current[k])
              : v
            : typeof v === 'boolean'
              ? Boolean(current[k] ?? v)
              : String(current[k] ?? v)
      }
      next.gameSettings = next.gameSettings || {}
      next.gameSettings[key] = merged
    }

    this.freshSession = false
    this.settings = next
    this.chat.configure({ ...this.settings.chat, youtubeApiKey: this.settings.chat.youtubeApiKey || process.env.YOUTUBE_API_KEY })
    this.bump()
    this.persistSoon()
    return this.publicSettings('control')
  }

  startGame(type, prize = '') {
    const engine = Object.hasOwn(engines, type) && engines[type]
    if (!engine) return { ok: false, reason: 'Unknown game.' }
    if (this.participants.length < engine.minPlayers) {
      return { ok: false, reason: `${engine.name} needs at least ${engine.minPlayers} participants.` }
    }
    if (this.participants.length > engine.maxPlayers) {
      return {
        ok: false,
        reason: `${engine.name} supports up to ${engine.maxPlayers} pets. Remove some or pick another game.`,
      }
    }
    if (this.game && !this.game.done) {
      return { ok: false, reason: 'A game is already running. Stop it first.' }
    }
    const startAt = Date.now() + 3000
    const gameSettings = {
      ...engines[type].defaults,
      ...(this.settings.gameSettings[type] || {}),
      variantWeights: this.settings.variantWeights,
      petMode: this.settings.petMode,
    }
    try {
      const state = engine.create({
        participants: [...this.participants],
        settings: gameSettings,
        startAt,
      })
      state.gameName = engine.name
      state.prize = String(prize || '').trim().replace(/\s+/g,' ').slice(0,60)
      state.settingsUsed = gameSettings
      this.game = state
      this.lastTick = Date.now()
      this.bump()
      this.broadcastEvent('gameStart', { game: type, name: engine.name })
      return { ok: true, game: state }
    } catch (err) {
      console.error('Could not start game', err)
      return { ok: false, reason: `Could not start game: ${err.message}` }
    }
  }

  stopGame() {
    if (!this.game) return { ok: false, reason: 'No game is running.' }
    this.game = null
    this.bump()
    return { ok: true }
  }

  finalizeGame() {
    const game = this.game
    if (!game || game._finalized) return
    game._finalized = true
    if (!game.winner && game.winnerPid) {
      const p = this.participants.find((x) => x.id === game.winnerPid)
      if (p) game.winner = { pid: p.id, username: p.displayName, pet: p.pet, color: p.color }
    }
    const winner = game.winner
    const winnerParticipant = winner ? this.participants.find((p) => p.id === winner.pid) : null
    if (winnerParticipant) winnerParticipant.wins = (winnerParticipant.wins || 0) + 1

    const top = this.topPlayers(game)
    const entry = {
      id: crypto.randomUUID(),
      game: game.type,
      gameName: game.gameName,
      at: Date.now(),
      prize: game.prize,
      playerCount: game.participants?.length || this.participants.length,
      durationMs: Math.max(0, (game.finishedAt || Date.now()) - (game.series?.startAt ?? game.startAt ?? Date.now())),
      winner: winner
        ? {
            username: winner.username,
            pet: winner.pet,
            color: winner.color,
          }
        : null,
      top,
    }
    this.history.unshift(entry)
    this.history = this.history.slice(0, 100)
    this.lastWinner = entry
    // A round consumes only its locked roster. Keep later arrivals and the chat session.
    if (winner) {
      const played = new Set(game.participants.map(p=>p.pid))
      this.participants = this.participants.filter(p=>!played.has(p.id))
      const names = new Set(this.participants.map(p=>p.username))
      this.recentJoins = this.recentJoins.filter(j=>names.has(j.username))
      this.flush()
    } else this.persistSoon()
    this.bump()
    this.broadcastEvent('winner', {
      game: game.type,
      gameName: game.gameName,
      winner: entry.winner,
      entry,
    })
  }

  topPlayers(game) {
    if(game.series)return game.series.scores.slice(0,3).map((row,i)=>({
      ...game.participants.find(p=>p.pid===row.pid),points:row.points,placement:i+1
    }))
    let list = []
    if (game.racers) {
      list = [...game.racers]
        .sort((a, b) => (a.place || 999) - (b.place || 999))
        .map((r) => ({ username: r.username, pet: r.pet, placement: r.place, color: r.color }))
    } else if (game.rankings) {
      list = game.rankings.map((r) => ({
        username: r.username,
        pet: r.pet,
        placement: r.placement,
        color: r.color,
      }))
    } else if (game.eggs) {
      list = [...game.eggs]
        .sort((a, b) => b.score - a.score)
        .map((e, i) => ({ username: e.username, pet: e.pet, placement: i + 1, color: e.color }))
    } else if (game.pets) {
      list = [...game.pets]
        .sort((a, b) => (a.placement || 999) - (b.placement || 999))
        .map((p) => ({ username: p.username, pet: p.pet, placement: p.placement, color: p.color }))
    } else if (game.tokens) {
      list = [...game.tokens]
        .sort((a, b) => (a.placement || 999) - (b.placement || 999))
        .map((t) => ({ username: t.username, pet: t.pet, placement: t.placement, color: t.color }))
    } else if (game.champion) {
      list = [{ ...game.champion, placement: 1 }]
    } else if (game.winner) {
      list = [{ ...game.winner, placement: 1 }]
    }
    return list.filter((x) => x.placement && x.placement <= 3)
  }

  scoreOf(pet) {
    return petScore(pet)
  }

  handleCommand(cmd, payload = {}) {
    if (this.game && !this.game.done && ['participant.remove','participant.assign','participants.clear','participants.randomize'].includes(cmd)) {
      return { ok: false, reason: 'Finish the round before editing players.' }
    }
    switch (cmd) {
      case 'youtube.resume':
        if (!this.freshSession || this.settings.chat.platform !== 'off') return {ok:true}
        if (!videoId(payload.youtubeVideoId)) return {ok:false,reason:'Invalid saved stream.'}
        this.mergeSettings({chat:{platform:'youtube', youtubeVideoId:videoId(payload.youtubeVideoId),youtubeApiKey:payload.youtubeApiKey||''}})
        return {ok:true}
      case 'youtube.connect': {
        const id = videoId(payload.youtubeVideoId)
        if (!id) return {ok:false,reason:'Invalid YouTube video link.'}
        const key = String(payload.youtubeApiKey || '').trim()
        if (!key && !this.settings.chat.youtubeApiKey && !process.env.YOUTUBE_API_KEY) return {ok:false,reason:'YouTube API key required.'}
        this.chat.stopConnections()
        this.mergeSettings({chat:{platform:'youtube', youtubeVideoId:id,...(key?{youtubeApiKey:key}:{})}})
        return {ok:true}
      }
      case 'settings.update':
        return { ok: true, settings: this.mergeSettings(payload) }
      case 'participant.add': {
        const result = this.addParticipant(payload.username, 'manual', {
          petId: payload.petId,
          variant: payload.variant,
        })
        return result.ok
          ? { ok: true, participant: result.participant }
          : { ok: false, reason: result.reason, duplicate: result.duplicate }
      }
      case 'participant.remove':
        return this.removeParticipant(payload.id || payload.username)
      case 'participants.clear':
        return this.clearParticipants()
      case 'participant.assign':
        return this.assignPet(payload.id, payload.petId, payload.variant)
      case 'participants.randomize':
        return this.randomizePets()
      case 'game.start':
        return this.startGame(payload.game, payload.prize)
      case 'game.stop':
        return this.stopGame()
      case 'chat.send': {
        const username = cleanUsername(payload.username || 'test_viewer')
        this.chat.emit(username, payload.text || '!join', 'sim')
        return { ok: true }
      }
      case 'history.clear':
        this.history = []
        this.lastWinner = null
        this.persistSoon()
        this.bump()
        return { ok: true }
      default:
        return { ok: false, reason: `Unknown command: ${cmd}` }
    }
  }

  tick() {
    const now = Date.now()
    const dt = Math.min(0.12, Math.max(0, (now - this.lastTick) / 1000))
    this.lastTick = now
    if (this.game && !this.game.done && !this.game._finalized) {
      const engine = engines[this.game.type]
      if (engine) {
        try {
          engine.tick(this.game, now, dt)
        } catch (err) {
          console.error('Game tick failed', err)
          this.game.done = true
          this.game.phase = 'finished'
          this.pushSystem(`Game error: ${err.message}`)
        }
        this.game.updatedAt = now
        if (this.game.done) this.finalizeGame()
        this.dirty = true
      }
    }
    if (this.dirty && (!this.game || this.game.done || now - (this.sentAt || 0) >= 95)) {
      this.sentAt = now
      this.broadcast()
    }
  }
}
