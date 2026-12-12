import crypto from 'node:crypto'

// Only an authenticated controller can obtain or restore this short-lived encrypted backup.
function backupKey(){
 if(!process.env.SITE_PASSWORD)return null
 return crypto.createHash('sha256').update('studio:chat:v1:'+process.env.SITE_PASSWORD).digest()
}
function seal(chat){
 const key=backupKey()
 if(!key||!chat.youtubeApiKey||chat.platform!=='youtube')return ''
 const iv=crypto.randomBytes(12)
 const cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(Buffer.from(chat.youtubeVideoId))
 const data=cipher.update(JSON.stringify([Date.now()+86400000,chat.youtubeApiKey]))
 return Buffer.concat([iv,data,cipher.final(),cipher.getAuthTag()]).toString('base64url')
}
function restore(id,blob){
 try{
  const key=backupKey()
  if(!key||!blob)return ''
  const data=Buffer.from(blob,'base64url')
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  decipher.setAAD(Buffer.from(id))
  decipher.setAuthTag(data.subarray(-16))
  const [exp,value]=JSON.parse(Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString())
  return exp>Date.now()?value:''
 }catch{return ''}
}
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
  if(role==='control' && store.settings.chat.platform==='youtube'){
    ws.send(JSON.stringify({type:'streamBackup',blob:seal(store.settings.chat)}))
  }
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
        if(msg.cmd==='youtube.resume'){
          const id=msg.payload?.youtubeVideoId
          msg.payload={youtubeVideoId:id, youtubeApiKey:restore(id,msg.payload?.blob)}
        }
        result = store.handleCommand(msg.cmd, msg.payload)
        if(result.ok && ['youtube.resume','youtube.connect','settings.update'].includes(msg.cmd)){
          const backup=JSON.stringify({type:'streamBackup',blob:seal(store.settings.chat)})
          for(const client of store.clients.values())if(client.role==='control'&&client.ws.readyState===1)client.ws.send(backup)
        }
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
