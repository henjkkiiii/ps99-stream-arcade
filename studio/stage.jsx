import {Sumo} from './Sumo'
import {extraModes,Backdrop,Festival} from './Festival'
import React from 'react'
export const modes={
 racing:['Pet Racing','Sprint to the finish on Sunset Speedway.',100,'14968318074','14968188553','#ff7654','#ffcb63'],
 royale:['Pet Sumo','Charge, collide and push rivals out of the ring.',100,'14968243135','15260344049','#9d66ff','#f08aff'],
 tiles:['Tile Survival','Jump to safety before the floor disappears.',100,'14968178095','14968300735','#17a9cd','#75ffe1'],
 tournament:['Tournament','Go head to head in a knockout bracket.',100,'14968359346','14968223807','#e09228','#ffe773'],...extraModes
}
export function Art({pet,id,cls=''}) {
 return <img fetchPriority={id?'high':'auto'} decoding="async" draggable="false" alt="" className={'pet '+cls+' '+(pet?.variant||'')} onError={e=>{if(!e.currentTarget.src.endsWith('/channel.jpg')) e.currentTarget.src='/channel.jpg'}} src={'/api/image/'+(id || (pet.useGoldenArt?pet.goldenThumbnail:pet.thumbnail))+location.search}/>
}
function World({mode}){
 const stars=Array.from({length:48},(_,i)=><path key={i} d="M0 -10Q0 0 9 0Q0 0 0 10Q0 0 -9 0Q0 0 0 -10" fill="white" opacity={.3+i%5*.15} transform={`translate(${(57+i*157)%900} ${(23+i*47)%390}) scale(${.25+i%5*.18})`}/>)
 return <svg className="world" viewBox="0 0 900 410" preserveAspectRatio="none" aria-hidden="true">
 {mode==='royale'&&<>
 <circle cx="650" cy="177" r="151" fill="#bb68ff" opacity=".22"/><circle cx="650" cy="177" r="128" fill="#f1bcff"/>
 <path d="M0 300L410 80L484 236L525 179L603 265L812 149L848 220L900 85V410H0Z" fill="#562697"/>
 <path d="M0 250L403 164L562 302L803 241L900 185V410H0Z" fill="#251659"/>
 <ellipse cx="669" cy="333" rx="226" ry="78" fill="#180d43" stroke="#9857f8" strokeWidth="9"/>
 <ellipse cx="669" cy="312" rx="223" ry="73" fill="#5324a1" stroke="#ff58f6" strokeWidth="11"/>
 <ellipse cx="669" cy="312" rx="222" ry="73" fill="none" stroke="#fff1ff" strokeWidth="3"/>
 <ellipse cx="669" cy="312" rx="165" ry="49" fill="#361669" stroke="#ab51f6" strokeWidth="4"/>
 {[435,818].map(x=><path key={x} transform={'translate('+x+' 0)'} d="M38 0L6 71H36L0 155L71 54H41L84 0" fill="#fed8ff"/>)}
 </>}
 {mode==='tiles'&&<>
 <path fill="#112052" d="M0 300L900 130V410H0Z"/>
 {Array.from({length:38},(_,i)=>{
 const row=Math.floor(i/8),col=i%8,x=270+col*119+(row%2)*59,y=170+row*44-col*3
 if([3,5,11,14,18,23,26,29,33].includes(i))return null
 return <g key={i} transform={`translate(${x} ${y+(i===21?50:0)})`}><path d="M-55 0V22L0 48L55 22V0Z" fill={i%3?'#155199':'#a02f78'}/><path d="M-55 0L0 -25L55 0L0 25Z" fill={i%3?'#32cedd':'#ff699f'} stroke={i%3?'#aafff8':'#ffc1cd'} strokeWidth="4"/></g>
 })}
 </>}
 {mode==='tournament'&&<>
 <path d="M682 0H900V410H549Z" fill="#b73948"/>
 {Array.from({length:26},(_,i)=><path key={i} d="M0 0L-36 520H36Z" fill="#fff" opacity=".09" transform={`translate(640 200) rotate(${i*360/26})`}/>)}
 <path d="M669 0L596 196L641 182L562 410L704 138L658 152L739 0Z" fill="#ffd355"/>
 <path d="M607 28L628 42L644 20L659 42L683 28L672 63H616Z" fill="#ffd451" stroke="#fff4b1" strokeWidth="4"/>
 </>}
 <Backdrop mode={mode}/>{stars}</svg>
}
function Cast({mode,a,b,small}){
 return <div className={'cast '+(small?'mini':'')}><Art cls="side" id={b}/><Art cls="mainPet" id={a}/>
 {mode==='tournament'&&<em>VS</em>}
 {mode==='racing'&&<><i className="speed"/><i className="checker"/></>}
 <div className="spark">✦</div><div className="spark second">✦</div></div>
}

export function Scene({mode,small=false}){
 const [,,,a,b,c,d]=modes[mode]
 return <div className={'scene '+mode} style={{'--sky':c,'--sun':d}}>
 {mode==='racing'?<svg viewBox="0 0 900 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <circle cx="672" cy="176" r="162" fill="var(--sun)" opacity=".21"/>
 <circle cx="672" cy="176" r="129" fill="var(--sun)" opacity=".36"/>
 <circle cx="672" cy="176" r="108" fill="#fff5bb"/>
 {[0,1,2,3,4,5].map(i=><path key={i} d={`M540 ${180+i*14}h264`} stroke="var(--sky)" strokeWidth={2+i}/>)}
 {Array.from({length:44},(_,i)=><path key={i} transform={`translate(${i*277%900} ${i*43%216}) scale(${.18+i%4*.16})`} d="M0 -12 Q1 0 11 0 Q1 1 0 12 Q-1 1 -11 0 Q-1 0 0 -12" fill="white"/>)}
 {[0,1].map(j=><g key={j} fill={j?'#392355':'#662d65'} opacity={j?1:.55}>
 {Array.from({length:32},(_,i)=>{const h=22+(i*53+j*15)%87+(i>26?48:0)
 return <g key={i} transform={`translate(${i*30-j*12},${275-h+j*24})`}><path d={`M0 0 h10v-8h8v8h14v${h}H0Z`}/><path d="M14 0v-24" stroke="currentColor" opacity=".25"/><path d={`M5 8v${h-16}m9 0V8`} stroke="var(--sun)" strokeWidth="4" strokeDasharray="3 7" opacity=".55"/></g>})}</g>)}
 <path d="M0 280H900V410H0Z" fill="#291a47"/>
 {Array.from({length:20},(_,i)=><path key={i} d={`M${420+i*22} 280L${-900+i*163} 410`} stroke="var(--sky)" strokeWidth={i%3?2:11} opacity=".7"/>)}
 {[282,289,301,325,370].map(y=><path key={y} d={'M0 '+y+'h900'} stroke="var(--sky)" strokeWidth="2" opacity=".6"/>)}
 <path d="M460 296L900 304M460 293L900 268M460 295L900 227" stroke="#fff4b6" strokeWidth="4" opacity=".75"/>
 </svg>:<World mode={mode}/>}
 <div className="shade"/>
 <Cast mode={mode} a={a} b={b} small={small}/>
 </div>
}
function Token({p,style,show=true}){return <div className="token" style={style}><Art pet={p.pet}/>{show&&<span>{p.username}</span>}</div>}
function Race({g,now}){
 const field=g.racers
 const cols=field.length<=16?1:field.length<=44?2:field.length<=72?3:4
 const order=[...field].sort((a,b)=>(a.place||101)-(b.place||101)||b.progress-a.progress)
 const ranks=new Map(order.map((r,i)=>[r.pid,i+1]))
 return <div className="raceBoard" style={{'--columns':cols}}>
 <div className="raceColumns">{Array.from({length:cols},(_,i)=>{
 const runners=field.slice(Math.floor(i*field.length/cols),Math.floor((i+1)*field.length/cols))
 return <div className="raceColumn" key={i} style={{'--n':runners.length}}>
 {runners.map(r=>{
 const rank=ranks.get(r.pid),boost=r.surgeUntil>now&&!r.place
 return <div className={'lane '+(rank<=3&&now>=g.startAt?'podium ':'')+(r.place?'placed':'')} key={r.pid} style={{'--tint':r.color}}>
 <span title={r.username}>{r.username}</span>
 <div><u style={{width:r.progress*100+'%'}}/><i style={{left:r.progress*100+'%'}} className={boost?'boost':''}><Art pet={r.pet}/></i></div>
 <b>{r.place?'#'+r.place:Math.min(99,Math.floor(r.progress*100))+'%'}</b>
 </div>
 })}</div>
 })}</div>
 <div className="leaders">{order.slice(0,3).map((p,i)=><div key={p.pid}><b>#{i+1}</b><span>{p.username}</span><strong>{p.place?'✓':Math.floor(p.progress*100)+'%'}</strong></div>)}</div>
 </div>
}

export function Stage({s}){
 const g=s.game,now=s.serverNow
 if(g.series?.resumeAt)return <div className="result interval">
 <div className="rays"/><b>HEAT {g.series.heat} · {g.series.lastWinner} +3</b>
 <h2>Overall standings</h2>
 {g.series.scores.slice(0,3).map((row,i)=><div className="standing" key={row.pid}>
 <b>#{i+1}</b><Art pet={g.participants.find(p=>p.pid===row.pid).pet}/><span>{row.username}</span><strong>{row.points} pts</strong>
 </div>)}
 <small>Next heat in {Math.max(1,Math.ceil((g.series.resumeAt-now)/1000))}s</small>
 </div>
 if(g.done)return <div className="result"><div className="rays"/>{Array.from({length:44},(_,i)=><i className="confetti" key={i} style={{left:(i*17%100)+'%',background:['#c0fa63','#ffb43c','#ed83ff','#38deff'][i%4],animationDelay:-(i%13)*.32+'s',animationDuration:(3+i%4*.55)+'s'}}/>)}{g.winner?<><b>★ MATCH WINNER ★</b><Art pet={g.winner.pet}/><h1>{g.winner.username}</h1>{g.series&&<b>{g.series.scores[0].points} points · {g.series.heat} heats</b>}<strong>{g.prize?("★ "+g.prize):g.winner.pet.name}</strong></>:<h2>Round ended</h2>}</div>
 if(g.festival)return <><Festival g={g} Art={Art}/>{now<g.startAt&&<div className="count">{Math.ceil((g.startAt-now)/1000)}</div>}</>
 const matches=g.rounds?.flat().filter(m=>m.at<=now&&m.status!=='bye')
 const m=matches?.[matches.length-1]
 const count=g.alivePets??g.aliveCount
 return <div className={"arena "+g.type}>
 <div className="score"><b>{g.gameName}</b><span>{count!=null?count+' left':g.racers?g.finishOrder.length+' / '+g.racers.length+' finished':'Round '+(g.currentRound+1)+' / '+g.rounds.length}</span><strong>{Math.max(0,Math.floor((now-g.startAt)/1000))}s</strong></div>
 {g.racers&&<Race g={g} now={now}/>}
 {g.tiles&&<div className="floor" style={{"--cols":g.cols,gridTemplateColumns:'repeat('+g.cols+',1fr)'}}>{g.tiles.map(t=><div className={t.alive?g.warning?.includes(t.i)?'tile warning':'tile':'gone'} key={t.i}/>)}
 {g.pets.filter(p=>p.alive).map(p=><Token key={p.pid} p={p} style={{left:(p.tile%g.cols+.5)*100/g.cols+'%',top:(Math.floor(p.tile/g.cols)+.5)*100/g.rows+'%',width:74/g.cols+'%',height:79/g.rows+'%'}}/>)}</div>}
 {g.tokens&&<Sumo g={g} Art={Art}/>}
 {g.rounds&&<div className="duel" key={m?.id}>{m?<>{[m.a,m.b].map((p,i)=><React.Fragment key={p.pid}>{i===1&&<em>VS</em>}<div className={m.winner?.pid===p.pid?'win':''}><Art pet={p.pet}/><h2>{p.username}</h2><b>{m.winner?(i?m.scoreB:m.scoreA):'…'}</b></div></React.Fragment>)}</>:<h2>Setting up the bracket…</h2>}</div>}
 {now<g.startAt&&<div className="count" key={Math.ceil((g.startAt-now)/1000)}>{Math.ceil((g.startAt-now)/1000)}</div>}
 </div>
}


