import WebSocket from 'ws'

const SIM_NAMES = [
  'pixelpaws', 'HugeHunter', 'bubblebeam', 'MiloMoon', 'CorgiCafe', 'ToastyToast',
  'luckyllama', 'NovaNoodle', 'SnackAttack', 'peachpuff', 'RocketRabbit', 'midnightmochi',
  'DizzyDuck', 'CloverKid', 'SushiStar', 'plumfluff', 'TinyTitan', 'BopBopBenny',
  'jellybean42', 'GlitchGoblin', 'sunny_socks', 'mossmuncher', 'PinkPiston', 'CocoaCloud',
  'FizzFrog', 'noodlecrown', 'BrambleBee', 'wafflewhale', 'OrbitOtter', 'lunar_lark',
  'TurboTofu', 'sparklefin', 'DapperDino', 'minty_mo', 'CaptainCrumb', 'velvetgecko',
]

const SIM_COMPLIMENTS = [
  'this race is so close',
  'go go go',
  'that huge is unreal',
  'chat is popping off',
  'one more game',
  'the plinko board is cursed tonight',
  'I need that egg in my life',
  'W pet',
  'that pet is huge',
  'no way that just happened',
  'the tiles are evil',
  'we need a rematch',
  'streamer luck is real',
  'I have been waiting all stream for this',
  'pet games on top',
  'the wheel knows all',
]

function randInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1))
}
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]

const BOT_NAMES = new Set([
  'nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'sery_bot',
  'wizebot', 'botrix', 'commanderroot', 'own3d', 'soundalerts',
])

const cleanName = (name) =>
  String(name || '')
    .replace(/^@+/, '')
    .replace(/[^\w.-]/g, '')
    .slice(0, 25)

export class ChatHub {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage
    this.onStatus = onStatus
    this.settings = {}
    this.twitch = null
    this.simTimer = null
    this.twitchRetry = null
    this.youtubeTimer = null
    this.youtubeToken = null
    this.youtubeLiveChatId = null
    this.youtubeVideoId = null
    this.youtubeKey = null
    this.youtubeSeen = new Set()
    this.stopped = false
    this.status = { platform: 'off', connected: false, detail: 'Chat is off.', channel: '' }
  }

  emitStatus(patch = {}) {
    this.status = { ...this.status, ...patch, at: Date.now() }
    this.onStatus?.(this.status)
  }

  configure(chat = {}) {
    const previous = this.settings
    this.settings = chat
    const platform = chat.platform || 'sim'
    const changed = this.stopped ||
      previous.platform !== platform ||
      previous.twitchChannel !== chat.twitchChannel ||
      previous.youtubeVideoId !== chat.youtubeVideoId ||
      previous.youtubeApiKey !== chat.youtubeApiKey
    if (!changed && platform !== 'sim') return
    if (!changed && platform === 'sim') {
      if (!this.simTimer) this.startSim()
      return
    }
    this.stopConnections()
    this.stopped = false
    if (platform === 'sim') this.startSim()
    else if (platform === 'twitch') this.startTwitch()
    else if (platform === 'youtube') this.startYoutube()
    else this.emitStatus({ platform: 'off', connected: false, detail: 'Chat is off.' })
  }

  stopConnections() {
    this.generation = (this.generation || 0) + 1
    this.stopped = true
    if (this.simTimer) clearTimeout(this.simTimer)
    this.simTimer = null
    if (this.twitchRetry) clearTimeout(this.twitchRetry)
    this.twitchRetry = null
    if (this.youtubeTimer) clearTimeout(this.youtubeTimer)
    this.youtubeTimer = null
    if (this.youtubeAbort) this.youtubeAbort.abort()
    this.youtubeAbort = null
    if (this.twitch) {
      try {
        this.twitch.removeAllListeners()
        this.twitch.close()
      } catch {}
      this.twitch = null
    }
    this.youtubeLiveChatId = null
    this.youtubeToken = null
  }

  emit(username, text, platform = 'sim', extra = {}) {
    const clean = cleanName(username)
    if (!clean || BOT_NAMES.has(clean.toLowerCase())) return
    const message = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240)
    if (!message) return
    this.onMessage?.({
      id: `${platform}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      username: clean,
      text: message,
      platform,
      at: Date.now(),
      ...extra,
    })
  }

  scheduleSim() {
    if (this.stopped || this.settings.platform !== 'sim') return
    const rate = Math.max(0.4, Math.min(2.5, Number(this.settings.simRate) || 1))
    const delay = randInt(1800, 4600) / rate
    this.simTimer = setTimeout(() => {
      const username = pick(SIM_NAMES)
      const other = pick(SIM_NAMES.filter((n) => n !== username))
      const roll = Math.random()
      let text
      if (roll < 0.2) text = `!join`
      else if (roll < 0.3) text = `!join ${pick(SIM_NAMES.filter((n) => n !== username))}`
      else if (roll < 0.46) text = `@${other} get in here`
      else if (roll < 0.56) text = `joining for the next game`
      else text = pick(SIM_COMPLIMENTS)
      this.emit(username, text, 'sim')
      this.scheduleSim()
    }, delay)
  }

  startSim() {
    this.emitStatus({
      platform: 'sim',
      connected: true,
      channel: 'local test lobby',
      detail: 'Simulated chat is feeding the queue.',
    })
    this.scheduleSim()
  }

  startTwitch() {
    const channel = String(this.settings.twitchChannel || '')
      .trim()
      .replace(/^#/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
    if (!channel) {
      this.emitStatus({ platform: 'twitch', connected: false, channel: '', detail: 'Add a Twitch channel name.' })
      return
    }
    this.emitStatus({ platform: 'twitch', connected: false, channel, detail: `Connecting to #${channel}...` })
    const nick = `justinfan${randInt(10000, 99999)}`
    let ws
    try {
      ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443', {
        headers: { 'User-Agent': 'StevenRkyMinigames/1.0 (fan project)' },
      })
    } catch (err) {
      this.emitStatus({ platform: 'twitch', connected: false, channel, detail: err.message })
      return
    }
    this.twitch = ws
    let opened = false
    ws.on('open', () => {
      opened = true
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
      ws.send(`NICK ${nick}`)
      ws.send(`JOIN #${channel}`)
      this.emitStatus({
        platform: 'twitch',
        connected: true,
        channel,
        detail: `Reading #${channel} anonymously.`,
      })
    })
    ws.on('message', (raw) => {
      const lines = raw.toString().split('\r\n').filter(Boolean)
      for (const line of lines) {
        if (line.startsWith('PING')) {
          ws.send('PONG :tmi.twitch.tv')
          continue
        }
        if (line.includes(' PRIVMSG ')) {
          const match = /^:([^!]+)![^ ]+@[^ ]+ PRIVMSG #[^ ]+ :(.*)$/.exec(line)
          if (match) this.emit(match[1], match[2], 'twitch')
        }
      }
    })
    const retry = () => {
      if (this.stopped) return
      this.twitch = null
      this.emitStatus({
        platform: 'twitch',
        connected: false,
        channel,
        detail: 'Twitch connection dropped. Reconnecting...',
      })
      this.twitchRetry = setTimeout(() => this.startTwitch(), 8000)
    }
    ws.on('close', () => {
      if (opened) retry()
    })
    ws.on('error', (err) => {
      this.emitStatus({ platform: 'twitch', connected: false, channel, detail: `Twitch error: ${err.message}` })
      try {
        ws.close()
      } catch {}
    })
  }

  startYoutube() {
    const key = String(this.settings.youtubeApiKey || '').trim()
    const videoId = String(this.settings.youtubeVideoId || '').trim()
    this.chatStartedAt = Date.now() - 1500
    this.youtubeKey = key
    this.youtubeVideoId = videoId
    if (!key || !videoId) {
      this.emitStatus({
        platform: 'youtube',
        connected: false,
        channel: videoId,
        detail: 'Add a YouTube video ID and API key.',
      })
      return
    }
    // Reuse the live chat id when only the key changed for the same stream.
    if (this.youtubeLiveChatId && this.youtubeVideoId === videoId) {
      this.pollYoutube()
      return
    }
    this.youtubeLiveChatId = null
    this.youtubeToken = null
    this.resolveYoutube(videoId, key)
  }

  async resolveYoutube(videoId, key) {
    const generation = this.generation
    try {
      this.emitStatus({
        platform: 'youtube',
        connected: false,
        channel: videoId,
        detail: 'Looking up the live chat...',
      })
      const url = new URL('https://www.googleapis.com/youtube/v3/videos')
      url.searchParams.set('part', 'liveStreamingDetails,snippet')
      url.searchParams.set('id', videoId)
      url.searchParams.set('key', key)
      const res = await fetch(url,{signal:AbortSignal.timeout(12000)})
      const json = await res.json()
      if (generation !== this.generation) return
      if (!res.ok) throw new Error(json?.error?.message || `YouTube HTTP ${res.status}`)
      const item = json.items?.[0]
      if (!item) throw new Error('Video not found.')
      const chatId = item.liveStreamingDetails?.activeLiveChatId
      if (!chatId) throw new Error('This video has no active live chat. Is it live?')
      this.youtubeLiveChatId = chatId
      this.emitStatus({
        platform: 'youtube',
        connected: true,
        channel: item.snippet?.title || videoId,
        detail: 'Reading the YouTube live chat.',
      })
      this.pollYoutube()
    } catch (err) {
      if (generation !== this.generation) return
      this.emitStatus({
        platform: 'youtube',
        connected: false,
        channel: videoId,
        detail: `YouTube: ${err.message}`,
      })
      this.youtubeTimer = setTimeout(() => {
        if (!this.stopped) this.resolveYoutube(videoId, key)
      }, 15000)
    }
  }

  async pollYoutube() {
    if (this.stopped || !this.youtubeLiveChatId) return
    const controller = new AbortController()
    this.youtubeAbort = controller
    let delay = 5000
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/liveChat/messages')
      url.searchParams.set('liveChatId', this.youtubeLiveChatId)
      url.searchParams.set('part', 'snippet,authorDetails')
      url.searchParams.set('maxResults', '200')
      url.searchParams.set('key', this.youtubeKey)
      if (this.youtubeToken) url.searchParams.set('pageToken', this.youtubeToken)
      const res = await fetch(url, { signal: controller.signal })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error?.message || `YouTube HTTP ${res.status}`)
      if (controller.signal.aborted) return
      for (const item of json.items || []) {
        if (this.youtubeSeen.has(item.id)) continue
        this.youtubeSeen.add(item.id)
        if (Date.parse(item.snippet?.publishedAt) < this.chatStartedAt) continue
        if (item.snippet?.type === 'textMessageEvent' && item.snippet.displayMessage) {
          this.emit(item.authorDetails?.displayName || 'viewer', item.snippet.displayMessage, 'youtube')
        }
      }
      if (this.youtubeSeen.size > 8000) this.youtubeSeen = new Set([...this.youtubeSeen].slice(-3000))
      this.youtubeToken = json.nextPageToken || this.youtubeToken
      delay = Math.max(3500, Number(json.pollingIntervalMillis) || 5000)
      this.emitStatus({ platform: 'youtube', connected: true, detail: 'Reading the YouTube live chat.' })
    } catch (err) {
      if (err.name !== 'AbortError') {
        this.emitStatus({ platform: 'youtube', connected: false, detail: `YouTube: ${err.message}` })
        delay = 12000
      }
    }
    if (!this.stopped && !controller.signal.aborted) this.youtubeTimer = setTimeout(() => this.pollYoutube(), delay)
  }

  testMessage(username, text) {
    this.emit(username, text, 'sim')
  }
}
