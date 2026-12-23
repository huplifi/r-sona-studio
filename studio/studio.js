'use strict';
const byId=id=>document.getElementById(id);
const destinations={practice:['/studio/practice/','Songs'],fretboard:['/studio/fretboard/','Fretboard'],katana:['/workbench/','Katana']};
const frames={},loaded=new Set(),pending={};
const songs=document.querySelector('[data-practice=practice]');
let songsAvailable=false;
let current='',tuning,notice,separateTuning;
const boardTitles={fretboard:'Fretboard','riff-lab':'Riff Lab',translator:'Converter'};
const defaultBoard={view:'fretboard',mode:'Notes'};
let boardRoute=defaultBoard;
// Riff Lab and Converter share Fretboard's instrument and live in the same frame.
function currentPage(){
 return current==='fretboard'?boardRoute.view:current
}
function validRoute(route){
 return route && Object.hasOwn(boardTitles,route.view) && ['Notes','Intervals','Scale','Chords','Custom'].includes(route.mode)
}
const prefs=byId('prefs');
const tuningNames=new Map([
 ["36,43,48,55,60,64","Open C"],["36,41,48,53,57,60","Open F/C"],["36,43,48,53,57,62","Drop C"],
 ["36,41,48,55,60,62","Csus4(add9)"]
]);
function workspaceTuning(){
 return (current!=='practice'&&separateTuning)||tuning||[36,43,48,55,60,64]
}
function displayTuning(){
 const shared=workspaceTuning();
 byId('tuning').hidden=current==='katana'||(current==='practice'&&!loaded.has('practice'));
 byId('tuningName').textContent=tuningNames.get(String(shared))||'';
 byId('tuningNotes').textContent=shared.map(m=>['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'][m%12]).join(' ');
}
function languageUI(){
 const about=byId('aboutStudio');
 if(about)about.href='https://hupli.fi/r-sona/'+(RS.lang==='fi'?'fi/':'');
 for(const id of ['language','prefLanguage'])byId(id).value=RS.lang;
 for(const [key,frame] of Object.entries(frames))frame.title=RS.t(key==='fretboard'?boardTitles[boardRoute.view]:destinations[key][1]);
 if(current)document.title=frames[current].title+' · R-Sona Studio';
}
for(const id of ['language','prefLanguage']){
 const selector=byId(id);
 for(const [code,label] of Object.entries(RS.languages)){
  selector.add(new Option(id==='language'?code.toUpperCase():label,code));
 }
 selector.onchange=()=>RS.use(selector.value);
}
window.addEventListener('rs-language',languageUI);
languageUI();
byId('tuning').onclick=()=>send(current,{type:'studio-open-tuning'});
function validTuning(notes){
 return Array.isArray(notes)&&notes.length===6&&notes.every((n,i)=>Number.isInteger(n)&&n>=24&&n<=76&&(i?n>notes[i-1]:n<=43))
}
try{
 const saved=JSON.parse(localStorage.getItem('studio.tuning'));
 if(validTuning(saved))tuning=saved
}catch{/* Use Open C until a tuning has been chosen. */}
function toast(text){
 const msg=byId('message');clearTimeout(notice);msg.textContent=text;msg.hidden=false;
 notice=setTimeout(()=>msg.hidden=true,4200)
}
function send(key,message){
 if(loaded.has(key)) frames[key].contentWindow.postMessage(message,location.origin);
 else (pending[key]??=new Map()).set(message.type,message)
}
function openView(page,fromHistory=false,katanaPage){
 const initial=!current;
 if(!Object.hasOwn(destinations,page)&&!Object.hasOwn(boardTitles,page))page=songsAvailable?'practice':'fretboard';
 if(page==='practice'&&!songsAvailable)page='riff-lab';
 const key=Object.hasOwn(boardTitles,page)?'fretboard':page;
 const workspace=page==='fretboard'||page==='katana'?page:'practice';
 const saved=(initial||fromHistory)&&history.state?.board;
 const mode=validRoute(saved)&&saved.view===page?saved.mode:boardRoute.mode;
 if(currentPage()===page&&mode===boardRoute.mode&&location.hash==='#'+page)return;
 if(current&&current!==key)send(current,{type:'studio-hide'});
 if(!frames[key]){
  const frame=document.createElement('iframe');
  frame.title=destinations[key][1];frame.id=key;frame.src=destinations[key][0];
  frames[key]=frame;byId('stage').append(frame)
 }
 current=key;
 displayTuning();
 for(const [id,frame] of Object.entries(frames)){
  frame.setAttribute('aria-hidden',String(id!==current));frame.inert=id!==current
 }
 byId('practiceNav').hidden=workspace!=='practice';
 for(const button of document.querySelectorAll('[data-go],[data-practice]')){
  if(button.dataset.go===workspace||button.dataset.practice===page)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')
 }
 if(key==='fretboard'){
  if(tuning&&!separateTuning)send(key,{type:'studio-tuning',notes:tuning});
  boardRoute={view:page,mode};
  send(key,{type:'studio-history',route:boardRoute})
 }
 // History owns navigation only. Riffs, tuner values and playback stay in their workspaces.
 const entry=key==='fretboard'?{workspace,board:boardRoute}:{workspace};
 // Enter a requested Katana page directly, without a phantom amplifier visit on Back.
 if(key==='katana'&&katanaPage)entry.katana={page:katanaPage};
 if(initial||fromHistory)history.replaceState({...history.state,...entry},'','#'+page);
 else history.pushState(entry,'','#'+page);
 send(key,{type:'studio-show'});
 if(key==='practice'&&history.state?.tuner)send(key,{type:'studio-open-tuning',restoring:true});
 languageUI();
 frames[current].focus({preventScroll:true})
}
function state(s){
 const device=byId('device');
 device.hidden=s==='offline';device.dataset.state=s;device.querySelector('span').textContent=({connected:'Katana USB',preview:'Preview',error:'Tarkista USB'})[s]||'Offline';
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||!e.data||typeof e.data!=='object')return;
 const key=Object.keys(frames).find(k=>frames[k].contentWindow===e.source);
 if(!key)return;
 const m=e.data;
 if(m.type==='studio-ready'){
  loaded.add(key);send(key,{type:'rs-language',lang:RS.lang});pending[key]?.forEach(message=>send(key,message));delete pending[key];
  displayTuning()
 }
 if(m.type==='studio-tuner'&&key==='practice'&&current===key){
  if(m.open&&!history.state?.tuner)history.pushState({workspace:key,tuner:true},'');
  else if(!m.open&&history.state?.tuner&&!history.state.settings)history.back()
 }
 if(m.type==='studio-device'&&key==='katana')state(m.state);
 if(m.type==='studio-route'&&key==='fretboard'&&current===key&&validRoute(m.route)){
  const {view,mode}=m.route;
  if(view===boardRoute.view&&mode!==boardRoute.mode){
   boardRoute={view,mode};
   history.pushState({workspace:history.state.workspace,board:boardRoute},'')
  }
 }
 if(m.type==='studio-tuning'&&key!=='katana'&&Array.isArray(m.notes)){
  if(validTuning(m.notes)){
   if(key==='fretboard')separateTuning=null;
   if(String(tuning)!==String(m.notes)){
    tuning=m.notes;
    try{localStorage.setItem('studio.tuning',JSON.stringify(tuning))}catch{toast('Vire säilyy tässä ikkunassa.')}
    if(key==='fretboard')send('practice',{type:'studio-tuning',notes:tuning})
   }
  }else if(key==='fretboard'&&m.notes.length>=4&&m.notes.length<=8&&m.notes.every(n=>Number.isInteger(n)&&n>=0&&n<=127)){
   if(songsAvailable&&!separateTuning)toast('Kappaleiden vire säilyy ennallaan.');
   separateTuning=m.notes
  }
  displayTuning()
 }
 if(m.type==='studio-notes'&&key==='practice'&&current===key&&m.open){
  boardRoute=defaultBoard;
  openView('fretboard');
  send(current,{type:'studio-notes',notes:m.notes||[],nextTime:m.nextTime})
 }
 if(m.type==='studio-preset'&&key==='practice'){
  openView('katana');send('katana',{type:'studio-preset',name:m.name,url:'/album/Mill - Katana Gen 3.tsl'})
 }
});
async function refresh(){
 byId('disconnect').disabled=true;
 byId('stopService').disabled=true;
 try{
  const result=await fetch('/api/v1/device/session',{cache:'no-store'});if(!result.ok)throw Error();
  const status=await result.json(),usb=status.transport.connected,active=status.transaction.writesLocked;
  state(active?(status.transaction.state==='active'?'preview':'error'):usb?'connected':'offline');
  byId('actual').textContent=active?'Viimeistele esikuuntelu tai palautus Katana-näkymässä.':usb?'USB-yhteys avattu.':'Paikallinen tila. Vahvistinta ei ole yhdistetty.';
  byId('disconnect').hidden=!usb;byId('disconnect').disabled=active||status.persistentWrite.writesLocked;
  byId('stopService').disabled=usb||active||status.persistentWrite.writesLocked;
  byId('mustDisconnect').hidden=!usb
 }catch{byId('disconnect').hidden=true;byId('mustDisconnect').hidden=true;byId('actual').textContent='Paikallinen palvelu ei vastaa. Avaa R-Sona Studio uudelleen.';state('error')}
}
document.querySelectorAll('[data-go],[data-practice]').forEach(b=>b.onclick=()=>openView(b.dataset.go||b.dataset.practice));
function showSettings(){
 byId('problem').textContent='';
 prefs.showModal();
 prefs.querySelector('.preferences').scrollTop=0;
 refresh()
}
function closeSettings(then){
 if(!prefs.open){then?.();return}
 if(history.state?.settings){
  if(then)window.addEventListener('popstate',then,{once:true});
  history.back()
 }else{prefs.close();then?.()}
}
byId('settings').onclick=()=>{
 history.pushState({...history.state,settings:true},'');
 showSettings()
};
byId('close').onclick=()=>closeSettings();
prefs.oncancel=e=>{e.preventDefault();if(!prefs.inert)closeSettings()};
byId('goAmp').onclick=byId('device').onclick=()=>closeSettings(()=>{
 const recovery=['preview','error'].includes(byId('device').dataset.state);
 if(current==='katana')send('katana',{type:recovery?'studio-amp-page':'studio-device-page'});
 else openView('katana',false,recovery?'work':'device')
});
byId('disconnect').onclick=async()=>{
 byId('disconnect').disabled=true;
 try{
  let res=await fetch('/api/v1/device/disconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  if(!res.ok)throw Error((await res.json()).error.message);
  if(frames.katana)send('katana',{type:'studio-disconnected'});
 }catch(e){byId('problem').textContent=e.message}
 await refresh()
};
window.addEventListener('rs-tuner-open',()=>{
 if(current==='practice'||current==='fretboard')send(current,{type:'studio-pause'})
});
window.addEventListener('popstate',()=>{
 if(history.state?.strobe||byId('strobe')?.open)return;
 const page=location.hash.slice(1);
 const closing=prefs.open;
 if(closing)prefs.close();
 if(currentPage()!==page||current==='fretboard')openView(page,true);
 else if(!closing&&!history.state?.settings){
  if(page==='practice')send(page,{type:history.state?.tuner?'studio-open-tuning':'studio-close-tuning',restoring:true});
  if(page==='katana')send(page,{type:'studio-history'});
 }
 if(history.state?.settings)showSettings();
});
window.addEventListener('hashchange',()=>openView(location.hash.slice(1),true));
if(location.hash&&location.hash!=='#practice')openView(location.hash.slice(1));
if(history.state?.settings)showSettings();
fetch('/api/v1/studio').then(r=>r.json()).catch(()=>({})).then(status=>{
 songsAvailable=!!songs&&!!(status.practiceAvailable??status.albumAvailable);
 if(songs)songs.hidden=!songsAvailable;
 byId('songInfo').hidden=byId('downloads').hidden=!songsAvailable;
 if(!current)openView(location.hash.slice(1))
});
refresh();

function confirmStop(on){
 byId('stopService').hidden=on;byId('confirmStop').hidden=!on;
 if(prefs.open){
  byId(on?'cancelStop':'stopService').focus({preventScroll:true});
  byId(on?'confirmStop':'stopService').scrollIntoView({block:'nearest'})
 }
}
byId('stopService').onclick=()=>confirmStop(true);
byId('cancelStop').onclick=()=>confirmStop(false);
prefs.onclose=()=>confirmStop(false);
byId('yesStop').onclick=async()=>{
 prefs.inert=true;
 try{
  const result=await fetch('/api/v1/studio/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:'stop'})});
  if(!result.ok)throw Error((await result.json()).error.message);
  history.replaceState({workspace:current},'');prefs.close();byId('stage').replaceChildren();document.querySelector('header').remove();byId('practiceNav').remove();
  byId('stage').innerHTML='<p style="margin:32px">Studio on suljettu. Käynnistä R-Sona Studio uudelleen Ohjelmat-kansiosta.</p>'
 }catch(e){prefs.inert=false;byId('problem').textContent=e.message;confirmStop(false)}
};
