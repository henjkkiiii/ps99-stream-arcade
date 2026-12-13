import React from 'react'
export const extraModes={
 meteor:['Meteor Dodge','Dodge the impact zones. Last pet standing wins.',100,'14968245811','14968256357','#bc4160','#ff944e'],
 honey:['Honey Hunt','Collect flowers. Golden blooms are worth three points.',100,'14968181287','14968180773','#3b965b','#e6ce48'],
 climb:['Cloud Hop','Bounce up the clouds. Finish higher than the pack.',100,'14968199238','14968223534','#4487ec','#83edff'],
 crown:['Crown Chase','Steal the crown and hold it for the longest time.',100,'14968251552','14968294097','#873eb1','#e58e47'],
 orbit:['Orbit Dash','Catch the boost gates and complete four laps first.',100,'14968203766','14968329630','#3a2aa1','#f656aa'],
 colors:['Color Rush','Match the color. Build a streak for extra points.',100,'14968316333','14968238473','#f24f89','#ffc34e']
}
const colors=['#d82e68','#297ce0','#13896c','#dc8620']
const labels=['Pink','Blue','Green','Orange']
const marks=['♥','◆','✦','●']
const hints={meteor:'Avoid the red circles',honey:'Gold flowers +3',climb:'Highest jump wins',crown:'Keep the crown',orbit:'First to 4 laps',colors:'Match the color'}
export function Backdrop({mode}){
 if(mode==='meteor')return <>{[0,1,2,3,4,5].map(i=><g key={i} transform={'translate('+(455+i*80)+' '+(60+i%3*130)+') rotate(35)'}><path fill="#ff8638" d="M-25 0L0 -156L25 0Z"/><circle r="26" fill="#ffef82"/><circle r="19" fill="#87324a"/></g>)}</>
 if(mode==='honey')return <>{Array.from({length:32},(_,i)=><path key={i} transform={'translate('+(388+i%6*104+(Math.floor(i/6)%2)*52)+' '+(Math.floor(i/6)*90)+')'} d="M0 -58L50 -29V29L0 58L-50 29V-29Z" stroke="#ffe28d" strokeWidth="5" fill={i%3?'#e59217':'#ffb92c'}/>)}</>
 if(mode==='climb')return <>{Array.from({length:9},(_,i)=><path key={i} transform={'translate('+(400+i*173%540)+' '+(20+i*133%420)+')'} d="M0 50a29 29 0 0 1 32-34a42 42 0 0 1 80 4a30 30 0 0 1 10 58H20Q0 77 0 50" fill="#eafaff" opacity=".8"/>)}</>
 if(mode==='crown')return <><path d="M400 0H890L820 350L645 402L465 350Z" fill="#722594" stroke="#feb332" strokeWidth="14"/><path d="M555 21L602 56L647 8L692 56L741 21L720 95H577Z" fill="#ffcd38" stroke="#fff299" strokeWidth="8"/></>
 if(mode==='orbit')return <g transform="rotate(-25 644 200)"><circle cx="644" cy="200" r="152" fill="#ae51da"/>{[200,264,298].map(r=><ellipse key={r} cx="644" cy="200" rx={r} ry={r*.35} fill="none" stroke={r===264?'#ff7fae':'#87eeff'} strokeWidth="9"/>)}</g>
 if(mode==='colors')return <>{Array.from({length:32},(_,i)=><rect key={i} x={i%8*116} y={Math.floor(i/8)*106} width="109" height="99" rx="14" fill={colors[(i+Math.floor(i/8))%4]}/>)}</>
 return null
}
const pos=p=>({left:p.x+'%',top:p.y*2+'%'})
export function Festival({g,Art}){
 const {type,time,participants}=g
 const active=g.units.filter(p=>p.alive)
 const order=[...active].sort((a,b)=>type==='climb'?(b.height||0)-(a.height||0):b.score-a.score||(b.tie||0)-(a.tie||0)||a.i-b.i)
 const size= Math.min(type==='orbit'?5.2:8,30/Math.sqrt(active.length))
 const fmt=p=>type==='crown'?p.score.toFixed(1)+'s':type==='orbit'?Math.min(g.laps,p.score).toFixed(2)+' laps':type==='climb'?(p.height||0).toFixed(1)+' m':type==='meteor'?'♥'+Math.max(0,p.lives||0):p.score+' pts'
 const color=type==='colors'&&g.color!=null
 const rush=({honey:time>=g.duration*.72&&'Golden bloom • 3× points',climb:time>=g.duration*.72&&'Super jumps',crown:time>=g.duration*.76&&'Double crown time',orbit:order[0].score>=g.laps-1&&'Final lap'})[type]
 const text=rush||(type==='meteor'?g.left+' left':color?marks[g.color]+' '+labels[g.color]+(g.scored?' · Scored!':' · '+Math.max(0,g.check-time).toFixed(1)+'s'):hints[type])
 const champion=g.endAt?(g.winner?.username||participants[order[0].i].username):null
 return <div className={'arena festival '+type}>
 <div className="score"><b>{g.gameName}</b><span className={rush?'hot':''} style={color?{background:colors[g.color],color:'white',padding:'0 1em',borderRadius:8}:{}}>{text}</span><strong>{Math.ceil(g.duration-time)}s</strong></div>
 <div className="field">
 {color&&colors.map((c,i)=><div className="zone" key={i} style={{left:i%2*50+'%',top:Math.floor(i/2)*50+'%',background:c,opacity:g.scored&&g.color!==i?.22:1}}>{marks[i]}</div>)}
 {type==='orbit'&&<><div className="circuit"/><div className="lap">LAP {Math.min(g.laps,1+Math.floor(order[0].score))} / {g.laps}</div>{[[50,15.56],[85.26,50],[50,84.44],[14.74,50]].map(([x,y])=><i key={x+'-'+y} className="gate" style={{left:x+'%',top:y+'%'}}>»</i>)}</>}
 {type==='climb'&&Array.from({length:12},(_,i)=>{const level=Math.floor(g.camera||0)+i;return <div key={level} className="alt" style={{bottom:10+(level-(g.camera||0))*8.6+'%'}}>{level} m</div>})}
 {g.items.map(m=>type==='meteor'?<div key={m.id} className="dangerZone" style={{...pos(m),width:m.r*2+'%',height:m.r*4+'%'}}><i style={{transform:'translateY('+(-150*Math.max(0,m.at-time))+'%)'}}>☄</i></div>:<div key={m.id} className="flower" style={{...pos(m),color:m.value===3?'#ffce32':'#fff'}}>✿</div>)}
 {active.map(p=>{
 const king=type==='crown'&&g.king===p.i
 const show=active.length<=12||king||p===order[0]||p.i%Math.ceil(active.length/7)===Math.floor(time/2)%Math.ceil(active.length/7)
 return <div className={'runner '+(king?'king ':'')+(p.boost>time?'boost':'')} key={p.i} style={{...pos(p),width:size+'%',zIndex:king?5:show?3:2}}>
 {king&&<b>♛</b>}<Art pet={participants[p.i].pet}/>{show&&<span>{participants[p.i].username}</span>}
 </div>})}
 {g.effects.slice(-18).map(e=><b className="burst" key={e.id} style={pos(e)}>{e.text}</b>)}
 {champion&&<strong className="finish">{champion} wins the round!</strong>}
 </div>
 <div className="leaders">{order.slice(0,3).map((p,i)=><div key={p.i}><b>#{i+1}</b><span>{participants[p.i].username}</span><strong>{fmt(p)}</strong></div>)}</div>
 </div>
}
