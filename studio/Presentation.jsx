import React,{useEffect,useState} from 'react'

export function usePresentation(){
 const [full,setFull]=useState(false)
 useEffect(()=>{
  const changed=()=>{if(!document.fullscreenElement)setFull(false)}
  const escape=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))setFull(false)}
  document.addEventListener('fullscreenchange',changed)
  window.addEventListener('keydown',escape)
  return ()=>{document.removeEventListener('fullscreenchange',changed);window.removeEventListener('keydown',escape)}
 },[])
 function enter(){
  setFull(true)
  document.documentElement.requestFullscreen?.().catch(()=>{})
 }
 function exit(){
  setFull(false)
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
 }
 return {full,enter,exit}
}
export function ScreenTools({exit,g,mode,modes,n,online,play,send}){
 const [visible,show]=useState(true)
 const busy=g&&!g.done
 useEffect(()=>{
  let timer
  function wake(){
   show(true);clearTimeout(timer)
   timer=setTimeout(()=>show(false),2700)
  }
  wake()
  const events=['pointerdown','pointermove','keydown']
  events.forEach(e=>window.addEventListener(e,wake))
  return ()=>{clearTimeout(timer);events.forEach(e=>window.removeEventListener(e,wake))}
 },[busy])
 return <div className={'screenTools '+(visible?'':'quiet')}>
 {!busy&&<><select aria-label="Choose game" disabled={!online} value={mode} onChange={e=>{
 if(g)send('game.stop')
 send('settings.update',{selectedGame:e.target.value})
 }}>{Object.entries(modes).map(([k,[name]])=><option key={k} value={k}>{name}</option>)}</select>
 <button className="primary" disabled={!online||n<2} onClick={play}>{g?'Play again':'Start round'}</button></>}
 <button onClick={exit} aria-label="Exit fullscreen">Exit fullscreen</button>
 </div>
}
