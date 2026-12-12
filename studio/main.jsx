import {usePresentation,ScreenTools} from './Presentation'
import {videoId} from './youtube.js'
import React,{useEffect,useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Art,Scene,Stage,modes} from './stage'
import './style.css'

const live=location.pathname.replace(/\/$/,'')==='/live'
const paths={
 play:'M6 4v16l14-8Z', stop:'M5 5h14v14H5Z',open:'M14 4h6v6m0-6L10 14m0-9H4v15h15v-6',
 sliders:'M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6ZM14 14h4v6h-4Z',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
 shuffle:'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
 plus:'M12 5v14M5 12h14', close:'M6 6l12 12M6 18 18 6',
 flag:'M5 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
 sound:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14', mute:'M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m0-6-6 6',
 people:'M3 20v-2a6 5 0 0 1 12 0v2M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 1 0 0 7m7-7q6 3.5 0 7m1 3q5 1 4 7'
}
function I({n}){return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill={['play','stop'].includes(n)?'currentColor':'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={paths[n]}/></svg>}
function Logo(){return <div className="logo"><img src="/channel.jpg" alt=""/><span>StevenRky <em>Minigames</em></span></div>}
let socket,seq=0,audio
function send(cmd,payload={}){if(socket?.readyState===1)socket.send(JSON.stringify({type:'cmd',cmd,payload,id:++seq}))}
function chime(){
 if(!audio)return
 ;[523,659,784,1047].forEach((hz,i)=>{const a=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime+i*.1
 a.frequency.value=hz;v.gain.setValueAtTime(.08,t);v.gain.exponentialRampToValueAtTime(.001,t+.35);a.connect(v).connect(audio.destination);a.start(t);a.stop(t+.36)})
}
function Dialog({title,close,children}){
 const ref=useRef()
 useEffect(()=>{ref.current.showModal()},[])
 return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><section><header><h2>{title}</h2><button aria-label="Close" onClick={close}><I n="close"/></button></header>{children}</section></dialog>
}
function YouTube({s,online,close}){
 const c=s.settings.chat,cs=s.chatStatus
 const [error,setError]=useState('')
 const source=c.platform==='youtube'
 const [pending,setPending]=useState(false)
 const [editKey,changeKey]=useState(!c.hasYoutubeApiKey)
 useEffect(()=>{if(pending&&source&&cs.connected)close()},[cs.connected,pending,source])
 return <form className="ytForm" onSubmit={e=>{
  e.preventDefault()
  const f=new FormData(e.currentTarget), id=videoId(f.get('link')),key=String(f.get('key')||'').trim()
  if(!id)return setError('Paste a video link from YouTube’s Share button or an 11-character video ID.')
  if(!key&&!c.hasYoutubeApiKey)return setError('Add a YouTube API key to read live chat.')
  setError('');setPending(true)
  send('youtube.connect',{youtubeVideoId:id,...(key?{youtubeApiKey:key}:{})})
 }}>
 <label>Livestream link<input autoFocus name="link" defaultValue={c.youtubeVideoId?'https://youtu.be/'+c.youtubeVideoId:''} placeholder="https://youtube.com/live/…" autoComplete="off" required/></label>
 <small>Open your live video on YouTube and choose Share → Copy link. Live chat needs to be enabled.</small>
 {editKey?<label>YouTube Data API key<input name="key" type="password" placeholder="Paste your API key" autoComplete="off" required={!c.hasYoutubeApiKey}/><small>For future deployments, set YOUTUBE_API_KEY in Render.</small></label>:<button type="button" onClick={()=>changeKey(true)}>API key saved · Change key</button>}
 <p>Viewers can type <strong>!join</strong> or <strong>!giveaway</strong> followed by their Roblox username.</p>
 {error?<p role="alert">{error}</p>:source&&<p role="status">{cs.connected?'Connected to '+cs.channel:cs.detail}</p>}
 <button className="primary" disabled={!online}>{source?'Reconnect chat':'Connect live chat'}</button>
 {source&&<button type="button" onClick={()=>{send('settings.update',{chat:{platform:'off'}});close()}}>Disconnect YouTube</button>}
 </form>
}

function Settings({s,close}){
 const a=s.settings,c=a.chat
 const [platform,set]=useState(c.platform)
 const input=(key,label,value,type='text')=><label>{label}<input name={key} type={type} defaultValue={value} required={type!=='password'} maxLength={key==='video'?2048:type==='password'?120:60} autoComplete="off"/></label>
 return <form className="settings" onSubmit={e=>{
 e.preventDefault();const f=Object.fromEntries(new FormData(e.target))
 const chat={platform,prefix:f.prefix.trim()||'!join',autoAddChatters:!!f.auto,addOnMention:!!f.mentions}
 if(f.key)chat.youtubeApiKey=f.key
 if(platform==='youtube'){
   chat.youtubeVideoId=videoId(f.video)
   if(!chat.youtubeVideoId||(!c.hasYoutubeApiKey&&!f.key))return alert('Enter a YouTube livestream link and API key.')
 }
 if(f.channel)chat.twitchChannel=f.channel.trim()
 send('settings.update',{chat,participantsLimit:+f.limit,petMode:f.pets,broadcast:{showChatTicker:!!f.ticker},gameSettings:{racing:{pace:f.pace}}});close()
 }}>
 <label>Chat source<select value={platform} onChange={e=>set(e.target.value)}><option value="off">Manual entry</option><option value="sim">Simulated chat</option><option value="youtube">YouTube Live</option><option value="twitch">Twitch</option></select></label>
 {platform==='youtube'&&<>{input('video','YouTube link or ID',c.youtubeVideoId)}{input('key',c.hasYoutubeApiKey?'API key (leave blank to keep saved key)':'YouTube API key','','password')}<small>Paste a watch, live or share link.</small></>}
 {platform==='twitch'&&input('channel','Twitch channel',c.twitchChannel)}
 {input('prefix','Extra join command',c.prefix)}
 <label>Lobby capacity<input type="number" name="limit" min={Math.max(2,s.participants.length)} max="100" defaultValue={a.participantsLimit} required/></label>
 <label>Pet pool<select name="pets" defaultValue={a.petMode}>{['mixed','classic','huge','titanic','any'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Race pace<select name="pace" defaultValue={a.gameSettings.racing.pace}>{['sprint','normal','marathon'].map(x=><option key={x}>{x}</option>)}</select></label>
 {[['auto','Add all chatters',c.autoAddChatters],['mentions','Add mentioned users',c.addOnMention],['ticker','Show chat on broadcast',a.broadcast.showChatTicker]].map(([k,t,v])=><label key={k}><input type="checkbox" name={k} defaultChecked={v}/>{t}</label>)}
 <button className="primary">Save settings</button></form>
}
function Picker({p,close}){
 const [q,set]=useState(''),[list,show]=useState([])
 useEffect(()=>{const ac=new AbortController();fetch('/api/studio/pets?limit=32&q='+encodeURIComponent(q),{signal:ac.signal}).then(r=>r.json()).then(r=>show(r.pets)).catch(()=>{});return ()=>ac.abort()},[q])
 return <><input placeholder="Search pets" value={q} onChange={e=>set(e.target.value)}/><div className="picker">{list.map(pet=><button key={pet.id} onClick={()=>{send('participant.assign',{id:p.id,petId:pet.id});close()}}><Art pet={pet}/>{pet.name}</button>)}{!list.length&&'No pets found'}</div></>
}
function App(){
 const {full,enter,exit}=usePresentation()
 const [s,update]=useState(null),[online,connect]=useState(false),[modal,open]=useState(''),[error,notify]=useState(''),[chat,tab]=useState(false)
 const close=()=>open('')
 useEffect(()=>{let retry,stopped=false
 function start(){
 socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/studio-ws?role='+(live?'live':'control')+(live?location.search.replace('?','&'):''))
 socket.onmessage=e=>{const r=JSON.parse(e.data)
 if(!live&&r.type==='streamBackup')try{
  if(r.blob)localStorage.setItem('steven.streamBackup',r.blob)
  else localStorage.removeItem('steven.streamBackup')
 }catch{}
 if(r.state){
  update(r.state);connect(true)
  if(!live)try{
   const chat=r.state.settings.chat
   if(r.type==='hello'&&r.state.freshSession&&chat.platform==='off'){
    const saved=localStorage.getItem('steven.lastStream')
    if(videoId(saved))send('youtube.resume',{youtubeVideoId:saved,blob:localStorage.getItem('steven.streamBackup')})
   }else if(chat.platform==='youtube'&&chat.youtubeVideoId){
    if(localStorage.getItem('steven.lastStream')!==chat.youtubeVideoId)localStorage.setItem('steven.lastStream',chat.youtubeVideoId)
   }else if(!r.state.freshSession)localStorage.removeItem('steven.lastStream')
  }catch{}
 }
 if(r.ok===false)notify(({duplicate:'Already in the lobby.',full:'The lobby is full.'})[r.reason]||r.reason)
 if(r.name==='winner'&&r.payload.winner&&sound.current)chime()}
 socket.onclose=()=>{connect(false);if(!stopped)retry=setTimeout(start,1300)}
 }
 start();return ()=>{stopped=true;clearTimeout(retry);socket.close()}
 },[])
 const sound=useRef(false)
 useEffect(()=>{const t=setTimeout(()=>notify(''),3600);return ()=>clearTimeout(t)},[error])
 if(!s)return <main>Connecting to StevenRky Minigames…</main>
 const {participants:ps,settings:a,game:g,chatStatus:cs}=s,n=ps.length,mode=g?.type||a.selectedGame||'racing', [name,desc,max]=modes[mode]||modes.racing
 const busy=g&&!g.done,manual=a.chat.platform==='off'
 sound.current=a.broadcast.sound
 const play=()=>open('Prize')
 const prompt=modal==='Prize'&&<Dialog title="Round prize" close={close}><form className="prizeForm" onSubmit={e=>{
  e.preventDefault()
  const prize=e.currentTarget.elements.prize.value.trim()
  if(window.AudioContext){audio??=new AudioContext();audio.resume()}
  send('game.start',{game:mode,prize})
  close()
 }}>
  <small>{name} · {n} players</small>
  <small>About 90 seconds across multiple heats. The top three earn 3, 2 and 1 point. Ties go to the most heat wins, then the better recent finish.</small>
 <label>What will the winner receive?<input autoFocus name="prize" maxLength={60} placeholder="e.g. A custom pet nickname" autoComplete="off"/></label>
  <small>Shown on stream and saved in history. You hand out the prize. Leave blank for a practice round.</small>
  <button className="primary" disabled={!online||n<2||!!busy}><I n="play"/>Start {name}</button>
 </form></Dialog>
 const competing=new Set(g?.participants.map(p=>p.pid))
 const waiting=busy?ps.filter(p=>!competing.has(p.id)).length:0
 const roster=busy?g.participants.length+' playing'+(waiting?' · '+waiting+' next round':'') : n+' / '+a.participantsLimit+' players'
 const elapsed=Math.max(0,Math.floor((s.serverNow-(g?.series?.startAt||s.serverNow))/1000))
 const progress=busy&&g.series?'Heat '+g.series.heat+' · '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0'):''
 const poster=<div className="poster"><Scene mode={mode}/><div className="copy"><b><I n="flag"/>{live||full?'UP NEXT':'SELECTED GAME'}</b><h1 className={mode}>{name}</h1><p>{desc}</p><small><I n="people"/> 2–{max} players · ~90 sec</small></div></div>
 const status=!online?'Reconnecting…':manual?'Manual lobby':cs.connected?(cs.platform==='sim'?'Simulated chat':cs.platform+' connected'):cs.detail
 if(live||full)return <div className="live">{prompt}{full&&!prompt&&<ScreenTools {...{exit,g,mode,modes,n,online,play,send}}/>}<header><Logo/><div className="spacer"/><strong>{!online?status:manual?'Host entry':!cs.connected?'Chat offline':(cs.platform==='sim'?'Demo • ':'')+'Type !join or !giveaway'}</strong></header>{g?<Stage s={s}/>:poster}
 <footer><b>{progress||roster}</b>{g?.prize?<strong className="prizeLine">★ {g.prize}</strong>:<div>{ps.slice(-10).map(p=><Art key={p.id} pet={p.pet}/>)}</div>}{!g?.prize&&a.broadcast.showChatTicker&&s.chatMessages.length>0&&<span>{s.chatMessages.at(-1).username} · {s.chatMessages.at(-1).text}</span>}</footer></div>
 return <><nav><header><Logo/><div className="spacer"/><button title="Round history" onClick={()=>open('History')}><I n="history"/></button><button title="Settings" onClick={()=>open('Settings')}><I n="sliders"/></button><button className="fullBtn" onClick={enter} title="Fullscreen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15"/></svg><span>Fullscreen</span></button></header></nav>
 <main><button className="mobileYT" onClick={()=>open('YouTube Live')}>{cs.platform==='youtube'&&cs.connected?'YouTube connected':'Connect YouTube'} ›</button><section className="dashboard">
 <div className="panel preview">{g?<Stage s={s}/>:poster}
 {g?.prize&&<div className="prizeBar">★ Prize · {g.prize}</div>}<div className="controls"><div><b><i className={online?'dot':'dot off'}/>{busy?progress||'Round in progress':g?'Round complete':n<2?'Waiting for players':n>max?'Too many players':'Ready to play'}</b><small>{busy?roster:g?n+' queued · Previous entries cleared':n<2?'Add '+(2-n)+' more to start':n>max?'This game supports '+max+' players':n+' players in the lobby'}</small></div>
 <button title={sound.current?'Mute victory sound':'Enable victory sound'} onClick={()=>{audio??=new AudioContext();audio.resume();send('settings.update',{broadcast:{sound:!sound.current}})}}><I n={sound.current?'sound':'mute'}/></button>
 {g&&<button className={busy?'danger':''} disabled={!online} onClick={()=>busy?open('Stop round'):send('game.stop')}>{busy?'Stop round':'Lobby'}</button>}
 {!busy&&<button disabled={!online||n<2||n>max} className="primary" onClick={play}><I n="play"/>{g?'Next round':'Start round'}</button>}</div></div>
 <header className="choose"><h2>Choose a game</h2><small>{g?'Return to lobby to switch':Object.keys(modes).length+' games'}</small></header>
 <div className="games">{Object.entries(modes).map(([k,[title,,cap,id]])=><button key={k} aria-pressed={k===mode} disabled={!!g||!online} onClick={()=>send('settings.update',{selectedGame:k})}><div><Scene mode={k} small/>{mode===k&&<b>✓</b>}</div><strong>{title}</strong><small>2–{cap} players</small></button>)}</div>
 </section>
 <aside className="panel"><header>{['Players','Chat'].map((t,i)=><button key={t} aria-pressed={chat===!!i} onClick={()=>tab(!!i)}>{t}{!i&&<small>{n}/{a.participantsLimit}</small>}</button>)}<div className="spacer"/><button title="Shuffle pets" disabled={!n||!!busy||!online} onClick={()=>send('participants.randomize')}><I n="shuffle"/></button></header>
 <button className="ytConnect" onClick={()=>open('YouTube Live')}><svg width="26" height="19" viewBox="0 0 26 19"><rect width="26" height="19" rx="5" fill="#ff2136"/><path d="M10 5L18 9.5 10 14Z" fill="white"/></svg><span>{cs.platform==='youtube'?(cs.connected?'YouTube connected':'Check YouTube connection'):'Connect YouTube'}<small>{cs.platform==='youtube'?cs.connected?cs.channel:cs.detail:'Paste your livestream link'}</small></span><b>›</b></button>
 <button className="source" onClick={()=>open('Settings')}><i className={'dot '+(!online||(!manual&&!cs.connected)?'off':'')}/><span>{cs.platform==='youtube'&&online?'!join or !giveaway':status}</span><b>Configure</b></button>
 {!chat&&<form className="add" onSubmit={e=>{e.preventDefault();send('participant.add',{username:e.target.user.value});e.target.reset()}}><input name="user" aria-label="Player name" placeholder="Enter username" minLength={2} maxLength={25} required/><button title="Add player" disabled={!online||n>=a.participantsLimit}><I n="plus"/></button></form>}
 <div className="list">{chat?s.chatMessages.slice().reverse().map(m=><p key={m.id}><strong>{m.username}</strong> {m.text}</p>):ps.map((p,i)=><div className="player" key={p.id}><small>{String(i+1).padStart(2,'0')}</small><button title="Change pet" disabled={!!busy||!online} onClick={()=>open(p)}><Art pet={p.pet}/><span>{p.username}<small>{busy&&!competing.has(p.id)?'Next round · ':''}{p.pet.name}</small></span></button>{!!p.wins&&<b>★ {p.wins}</b>}<button disabled={!!busy||!online} title={'Remove '+p.username} onClick={()=>send('participant.remove',{id:p.id})}><I n="close"/></button></div>)}
 {(chat?!s.chatMessages.length:!n)&&<div className="empty"><Art id="14968224483"/><h3>{chat?'No messages yet':'Your lobby is empty'}</h3><small>{chat?'Incoming chat will appear here.':'Add players above or connect chat.'}</small>{!chat&&<button disabled={!online} onClick={()=>['Nova','Pixel','Mochi','Kiwi','Cosmo','Sunny'].slice(0,a.participantsLimit).forEach(username=>send('participant.add',{username}))}>Add demo players</button>}</div>}</div>
 <footer><small>{chat?'Newest first':'Click a player to swap pets'}</small>{!chat&&<button disabled={!n||!!busy||!online} onClick={()=>open('Clear lobby')}>Clear all</button>}</footer></aside></main>
 <div className="tools"><button onClick={async()=>{localStorage.removeItem('steven.streamBackup');localStorage.removeItem('steven.lastStream');await fetch('/api/auth/logout',{method:'POST'});location.reload()}}>Sign out</button></div>
 <div className="credits">Unofficial fan project · Pet Simulator 99 artwork © BIG Games</div>
 {prompt||modal&&<Dialog title={modal.id?'Choose a pet for '+modal.username:modal} close={close}>{modal.id?<Picker p={modal} close={close}/>:modal==='YouTube Live'?<YouTube s={s} online={online} close={close}/>:modal==='Settings'?<Settings s={s} close={close}/>:modal==='History'?s.history.length?s.history.map(h=><div className="record" key={h.id}>{h.winner&&<Art pet={h.winner.pet}/>}<div>{h.winner?.username||'No winner'}<small>{h.prize&&('★ '+h.prize+' · ')}{h.gameName} · {h.playerCount} players · {new Date(h.at).toLocaleString()}</small></div></div>):<p>No completed rounds yet.</p>:<><p>{busy?'Stop without recording a winner?':'Remove everyone from this lobby?'}</p><button className="danger" onClick={()=>{send(modal==='Stop round'?'game.stop':'participants.clear');close()}}>{modal}</button></>}</Dialog>}
 {(error||!online)&&<div className="toast" role="alert">{online?error:'Reconnecting…'}</div>}</>
}
function Gate(){
 const [access,set]=useState(null), [error,fail]=useState('')
 useEffect(()=>{fetch('/api/auth/status'+(live?location.search:''),{cache:'no-store'}).then(r=>r.json()).then(set).catch(()=>{set({});fail('Connection failed. Reload to try again.')})},[])
 if(access?.authenticated||(live&&access?.obsAuthorized))return <App/>
 async function login(e){
  e.preventDefault()
  const password=e.currentTarget.password.value
  try{
   const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})})
   if(!r.ok)return fail('Check your streamer password and try again.')
   set({...await r.json(),authenticated:true})
  }catch{fail('Could not reach the server. Try again.')}
 }
 return <div className="login"><form onSubmit={login} className="panel"><Logo/><small>STREAMER ACCESS</small>{access?<><label>Streamer password<input autoComplete="current-password" name="password" type="password" required/></label><button className="primary">Open studio</button></>:<span>Connecting…</span>}{error&&<p role="alert">{error}</p>}</form></div>
}
createRoot(document.getElementById('root')).render(<Gate/>)


