import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const code=readFileSync(new URL('../site/player-profiles.js',import.meta.url),'utf8');
const profile=(name='Niko Springer',id='sp:player:409104')=>({id,name,aliases:[name],url:'https://dartsexplorer.com/en/player/niko-springer-sp409104',updatedAt:new Date().toISOString(),sample:10,stats:{average:95.16,maximums:0,played:30,wins:13,winRate:43.3},form:['W','L'],trend:[{average:95.2,result:'W'}]});
const tick=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
function setup(fetcher=async()=>({ok:true,json:async()=>({schema:1,generatedAt:new Date().toISOString(),players:[profile(),profile('Tom Bissell','sp:player:1077236')]})})) {
  const timers=new Map();let seq=0,requests=0;
  const document={listeners:{},documentElement:{clientWidth:1280},activeElement:null,querySelector:()=>root,createElement:()=>popup,body:{append(){}},addEventListener(name,fn){this.listeners[name]=fn;}};
  function element(dataset={}) {return {dataset,attrs:{},listeners:{},hidden:false,style:{},isConnected:true,
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.listeners[k]=v;},
    contains(other){return other===this||other?.parent===this;},
    closest(selector){return selector==='[data-player-key]'&&this.dataset.playerKey?this:selector==='[data-profile-close]'&&this===closeButton?this:null;},
    matches(selector){return selector==='[data-profile-close]'&&this===closeButton;},
    focus(){document.activeElement=this;},getBoundingClientRect:()=>({left:110,top:100,bottom:130,width:440,height:540})};}
  const root=element(),popup=element(),closeButton=element(),source=element();
  closeButton.parent=popup;source.parent=popup;popup.querySelector=selector=>selector==='a'?source:closeButton;
  const trigger=(name,key)=>element({playerName:name,playerKey:key,playerMatch:'https://dartsexplorer.com/en/match/sp123'});
  const home=trigger('Niko Springer','123/home'),away=trigger('Tom Bissell','123/away');
  let buttons=[home,away];root.querySelectorAll=()=>buttons;
  const window={innerWidth:1280,innerHeight:900,listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}};
  vm.runInNewContext(code,{document,window,URL,Intl,Date,Map,Number,AbortSignal,fetch:async(...args)=>{requests++;return fetcher(...args);},setTimeout(fn){const id=++seq;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);}});
  const event=(type,target,extra={})=>root.listeners[type]({target,detail:1,...extra});
  return {root,popup,home,away,document,window,closeButton,event,get requests(){return requests;},
    runTimers(){const pending=[...timers.values()];timers.clear();for(const fn of pending)fn();},
    replace(){const next=trigger('Niko Springer','123/home');home.isConnected=false;buttons=[next,away];return next;}};
}

test('Un chargement partagé garde le bon joueur quand on passe rapidement au suivant',async()=>{
  let resolve;
  const env=setup(()=>new Promise(r=>resolve=r));
  env.event('click',env.home);env.event('click',env.away);
  assert.equal(env.requests,1);
  resolve({ok:true,json:async()=>({schema:1,generatedAt:new Date().toISOString(),players:[profile(),profile('Tom Bissell','sp:player:1077236')]})});await tick();
  assert.match(env.popup.innerHTML,/Tom Bissell/);assert.doesNotMatch(env.popup.innerHTML,/Niko Springer/);
  assert.equal(env.home.attrs['aria-expanded'],'false');assert.equal(env.away.attrs['aria-expanded'],'true');
});

test('La fiche conserve les vrais zéros et les périodes distinctes, sans inventer les champs absents',async()=>{
  const env=setup();env.event('click',env.home);await tick();
  assert.match(env.popup.innerHTML,/95,16/);assert.match(env.popup.innerHTML,/13 \/ 30 matchs/);
  assert.match(env.popup.innerHTML,/10 derniers matchs/);assert.match(env.popup.innerHTML,/<dt>180<\/dt><dd>0<\/dd>/);
  assert.match(env.popup.innerHTML,/<dt>Meilleur finish<\/dt><dd>—<\/dd>/);
});

test('La mise à jour des scores conserve la fiche ouverte et le focus du clavier',async()=>{
  const env=setup();env.event('click',env.home);await tick();env.home.focus();
  env.window.SBCPlayerProfiles.beforeRender();const next=env.replace();env.window.SBCPlayerProfiles.afterRender();
  assert.equal(env.popup.hidden,false);assert.equal(next.attrs['aria-expanded'],'true');assert.equal(env.document.activeElement,next);
  env.document.listeners.keydown({key:'Escape',preventDefault(){}});
  assert.equal(env.popup.hidden,true);assert.equal(next.attrs['aria-expanded'],'false');
});

test('Le focus reste dans la fiche après le chargement ; fermer ne la rouvre pas',async()=>{
  const env=setup();env.event('click',env.home,{detail:0});assert.equal(env.document.activeElement,env.closeButton);
  await tick();assert.equal(env.document.activeElement,env.closeButton);
  env.popup.listeners.click({target:env.closeButton});env.runTimers();await tick();
  assert.equal(env.popup.hidden,true);assert.equal(env.document.activeElement,env.home);
});

test('Une panne de données ne masque pas les scores et reste signalée dans la fiche',async()=>{
  const env=setup(async()=>{throw Error('offline');});env.event('click',env.home);await tick();
  assert.equal(env.popup.hidden,false);assert.match(env.popup.innerHTML,/ne sont pas disponibles/);
  assert.match(env.popup.innerHTML,/Consulter la source/);assert.doesNotMatch(env.popup.innerHTML,/Moy\. 3/);
});

test('Le survol ouvre la fiche sans clic et laisse le temps de rejoindre son contenu',async()=>{
  const env=setup();env.event('pointerover',env.home,{pointerType:'mouse'});
  assert.equal(env.popup.hidden,true);env.runTimers();await tick();assert.equal(env.popup.hidden,false);
  env.event('pointerout',env.home,{relatedTarget:null});env.popup.listeners.pointerenter();env.runTimers();
  assert.equal(env.popup.hidden,false);
  env.popup.listeners.pointerleave();env.runTimers();assert.equal(env.popup.hidden,true);
});

test('Un profil sans historique ne présente pas un tableau de faux zéros',async()=>{
  const env=setup(async()=>({ok:true,json:async()=>({schema:1,generatedAt:new Date().toISOString(),players:[{...profile(),stats:{played:0,wins:null},sample:0}]})}));
  env.event('click',env.home);await tick();assert.match(env.popup.innerHTML,/ne sont pas disponibles/);
  assert.doesNotMatch(env.popup.innerHTML,/Moy\. 3/);
});

test('Les noms ambigus et les liens étrangers ne permettent pas une fausse attribution',async()=>{
  const env=setup(async()=>({ok:true,json:async()=>({schema:1,generatedAt:new Date().toISOString(),players:[profile(),{...profile(),id:'sp:player:999'},profile('Niko Springer','sp:player:888')]})}));
  env.event('click',env.home);await tick();assert.match(env.popup.innerHTML,/ne sont pas disponibles/);
  const markup=env.window.SBCPlayerProfiles.button({name:'<img onerror="x">'},'123/home','https://dartsexplorer.com/en/');
  assert.doesNotMatch(markup,/<img/);assert.match(markup,/&lt;img/);
});
