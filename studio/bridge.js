import { WebSocketServer } from 'ws'
import { Store } from './state.js'
import { searchPets } from './pets.js'

export const store = new Store()
export const findPets = q => searchPets({q,limit:32})
export const wss = new WebSocketServer({noServer:true, maxPayload:65536, perMessageDeflate:true})
wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws', 'http://localhost')
  const role = url.searchParams.get('role') === 'live' ? 'live' : 'control'
  const clientId = store.addClient(ws, role)
  ws.isAlive = true
  ws.on('pong', () => {
    ws.isAlive = true
  })
  ws.on('message', (raw) => {
    let msg
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', at: Date.now() }))
      return
    }
    if (msg.type === 'cmd' && role === 'control') {
      let result
      try {
        result = store.handleCommand(msg.cmd, msg.payload)
      } catch (err) {
        result = { ok: false, reason: err.message }
      }
      try {
        ws.send(JSON.stringify({ type: 'result', id: msg.id, ...result }))
      } catch {}
      if (result?.ok) store.broadcast()
    }
  })
  ws.on('close', () => store.removeClient(clientId))
  ws.on('error', () => store.removeClient(clientId))
})

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate()
      continue
    }
    ws.isAlive = false
    try {
      ws.ping()
    } catch {}
  }
}, 30000)


process.on('SIGTERM', () => { store.flush(); process.exit(0) })
