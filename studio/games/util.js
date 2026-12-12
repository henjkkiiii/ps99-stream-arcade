export const COLORS = [
  '#ff5d73',
  '#ffb703',
  '#4ecfa8',
  '#4aa8ff',
  '#a17bff',
  '#ff86c8',
  '#ff8a3d',
  '#62d26f',
  '#22c3c9',
  '#f4d35e',
]

export const hashColor = (name = '') => {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return COLORS[h % COLORS.length]
}

export const rand = (min, max) => min + Math.random() * (max - min)
export const randInt = (min, max) => Math.floor(rand(min, max + 1))
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]

export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function snapshotParticipant(p) {
  return {
    pid: p.id,
    username: p.displayName,
    pet: p.pet,
    color: p.color || hashColor(p.displayName),
  }
}

export function baseState(type, participants, startAt, extra = {}) {
  return {
    type,
    phase: 'countdown',
    startAt,
    startedAt: null,
    finishedAt: null,
    done: false,
    winnerPid: null,
    winner: null,
    participants: participants.map(snapshotParticipant),
    updatedAt: Date.now(),
    ...extra,
  }
}

export function makeWinner(participant) {
  if (!participant) return null
  return {
    pid: participant.pid || participant.id,
    username: participant.username || participant.displayName,
    pet: participant.pet,
    color: participant.color || hashColor(participant.username || ''),
  }
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n))
}
