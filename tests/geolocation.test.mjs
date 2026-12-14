import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
function target(){
  const handlers=new Map();
  return {hidden:false,textContent:'',attrs:{},addEventListener(e,fn){if(!handlers.has(e))handlers.set(e,new Set());handlers.get(e).add(fn);},removeEventListener(e,fn){handlers.get(e)?.delete(fn);},emit(e,arg={}){for(const fn of handlers.get(e)||[])fn(arg);},setAttribute(k,v){this.attrs[k]=v;}};
}
function environment(){
  const win=target(),timers=new Map();let id=0;
  const setTimer=(fn,ms)=>{timers.set(++id,{fn,ms});return id;};
  win.matchMedia=()=>({...target(),matches:false});
  const context=vm.createContext({window:win,Intl,Date,URL,AbortController,queueMicrotask,setTimeout:setTimer,clearTimeout:i=>timers.delete(i)});
  for(const name of ['geolocation','product-carousel','nearby-clubs','tournament-carousel'])vm.runInContext(read('site/'+name+'.js'),context);
  return {win,timers};
}
function service(env,permissionState='prompt',saved=null){
  let success,failure,calls=0;
  const memory=new Map(saved?[['sbc-geolocation-enabled-v1',saved]]:[]);
  const permission={state:permissionState};
  const storage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  const navigator={geolocation:{getCurrentPosition(ok,fail,options){success=ok;failure=fail;calls++;assert.equal(options.timeout,12000);}},permissions:{query:async()=>permission}};
  const location=env.win.SBCGeolocation.create({navigator,storage,secure:true});
  return {location,memory,permission,calls:()=>calls,accept:(latitude=47.73,longitude=2.28)=>success({coords:{latitude,longitude}}),reject:code=>failure({code})};
}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
test('Un accord natif partagé, aucune demande au chargement, aucune coordonnée enregistrée',async()=>{
  const env=environment(),s=service(env);await s.location.init();assert.equal(s.calls(),0);
  const updates=[[],[]];updates.forEach(list=>s.location.subscribe(state=>list.push(state)));
  s.location.request();s.location.request();assert.equal(s.calls(),1);s.accept();
  assert.equal(updates[0].at(-1).status,'ready');assert.deepEqual(updates[0].at(-1),updates[1].at(-1));
  assert.deepEqual([...s.memory],[['sbc-geolocation-enabled-v1','1']]);
  const snapshot=s.location.snapshot();snapshot.position.latitude=0;assert.equal(s.location.snapshot().position.latitude,47.73);
  s.location.disable();assert.equal(s.location.snapshot().position,null);assert.equal(s.memory.size,0);
});
test('Un choix mémorisé exige toujours une permission native déjà accordée',async()=>{
  const env=environment();for(const permission of ['prompt','denied','granted']){
    const s=service(env,permission,'1');await s.location.init();assert.equal(s.calls(),permission==='granted'?1:0);
  }
  const s=service(env,'granted');await s.location.init();assert.equal(s.calls(),0);
});
test('Révocation, refus, délai dépassé et annulation pendant la demande effacent la position',async()=>{
  const env=environment(),s=service(env);await s.location.init();s.location.request();s.location.disable();s.accept();assert.equal(s.location.snapshot().status,'idle');
  s.location.request();s.reject(1);assert.equal(s.location.snapshot().status,'denied');assert.equal(s.memory.size,0);
  s.location.request();s.reject(3);assert.equal(s.location.snapshot().status,'timeout');
  s.location.request();s.accept();s.permission.state='denied';s.permission.onchange();assert.equal(s.location.snapshot().position,null);
});
test('HTTPS et coordonnées valides sont nécessaires, le stockage reste facultatif',()=>{
  const env=environment();let calls=0;
  const unsupported=env.win.SBCGeolocation.create({navigator:{geolocation:{getCurrentPosition(){calls++;}}},secure:false});unsupported.request();assert.equal(calls,0);assert.equal(unsupported.snapshot().status,'unsupported');
  const s=service(env);s.location.request();s.accept(91,0);assert.equal(s.location.snapshot().status,'unavailable');
  const noStorage=env.win.SBCGeolocation.create({secure:true,storage:{getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}},navigator:{geolocation:{getCurrentPosition(ok){ok({coords:{latitude:0,longitude:0}});}}}});noStorage.request();assert.equal(noStorage.snapshot().status,'ready');
});
test('Classement réel : dix lieux localisés, ordre de distance et aucune coordonnée absente substituée',()=>{
  const {win}=environment();const clubs=JSON.parse(read('site/clubs.json')),geo=JSON.parse(read('site/club-locations.json'));
  const rows=win.SBCNearbyClubs.select(clubs,geo.locations,win.SBCGeolocation.DEFAULT_ORIGIN);
  assert.equal(rows.length,10);assert.ok(rows.every((r,i)=>!i||r.distanceKm>=rows[i-1].distanceKm));
  assert.equal(clubs.filter(c=>geo.locations[win.SBCNearbyClubs.locationKey(c)]).length,507);
  assert.equal(win.SBCNearbyClubs.select(clubs,geo.locations,null).length,0);
  assert.equal(win.SBCNearbyClubs.select([{name:'Absent',city:'Absent',department:'45'}],geo.locations,win.SBCGeolocation.DEFAULT_ORIGIN).length,0);
  const nearParis=win.SBCNearbyClubs.select(clubs,geo.locations,{latitude:48.86,longitude:2.35});assert.notEqual(rows[0].name,nearParis[0].name);
});
test('Cartes échappées, liens sûrs, distance explicitement approximative',()=>{
  const {win}=environment();const html=win.SBCNearbyClubs.renderCard({name:'<script>bad</script>',city:'Paris',contact:'javascript:alert(1)',distanceKm:12,sources:[]},0,1);
  assert.ok(!html.includes('<script>'));assert.ok(!html.includes('href="javascript:'));assert.match(html,/centre de commune/);
  const map=new URL(html.match(/href="([^"]*maps[^"]*)"/)[1].replace(/&amp;/g,'&'));assert.equal(map.searchParams.get('origin'),null);
});
function clubUI(env,s,fetcher){
  const doc={...target(),hidden:false,activeElement:null};const fields=new Map();
  for(const name of ['slides','status','controls','count','pause','previous','next'])fields.set(`[data-clubs-${name}]`,target());
  const slides=fields.get('[data-clubs-slides]');let items=[];
  Object.defineProperty(slides,'innerHTML',{get(){return this.html||'';},set(v){this.html=v;items=Array.from({length:(v.match(/class="nearby-club-slide"/g)||[]).length},()=>({hidden:false}));}});
  slides.querySelectorAll=()=>items;
  const root={...target(),ownerDocument:doc,contains:()=>false,matches:()=>false,querySelector:q=>fields.get(q)};
  const ui=env.win.SBCNearbyClubs.mount(root,s.location,{fetch:fetcher});
  return {root,doc,fields,slides,items:()=>items,ui};
}
test('Le carrousel attend l’accord, affiche dix cartes, navigue, se met en pause et disparaît à la désactivation',async()=>{
  const env=environment(),s=service(env);let calls=0;
  const ui=clubUI(env,s,async url=>{calls++;return {ok:true,json:async()=>JSON.parse(read('site/'+url.slice(2)))}});
  assert.equal(ui.root.hidden,true);assert.equal(calls,0);
  s.location.request();assert.equal(ui.root.hidden,true);s.accept();await flush();assert.equal(ui.root.hidden,false);assert.equal(calls,2);assert.equal(ui.items().length,10);
  assert.equal(ui.fields.get('[data-clubs-count]').textContent,'1 / 10');assert.equal(ui.items().filter(i=>!i.hidden).length,1);
  ui.fields.get('[data-clubs-next]').emit('click');assert.equal(ui.fields.get('[data-clubs-count]').textContent,'2 / 10');
  ui.fields.get('[data-clubs-pause]').emit('click');assert.equal(ui.fields.get('[data-clubs-pause]').attrs['aria-pressed'],'true');
  s.location.disable();assert.equal(ui.root.hidden,true);assert.equal(ui.slides.innerHTML,'');ui.ui.destroy();assert.equal(env.timers.size,0);
});
test('Panne de l’annuaire : message utile et recherche manuelle préservée',async()=>{
  const env=environment(),s=service(env);const ui=clubUI(env,s,async()=>{throw Error('offline');});s.location.request();s.accept();await flush();assert.match(ui.fields.get('[data-clubs-status]').textContent,/indisponible/);assert.equal(ui.fields.get('[data-clubs-controls]').hidden,true);ui.ui.destroy();
});
test('Le rayon des tournois utilise la même position et revient à Viglain sans position',()=>{
  const {win}=environment();const events=[{name:'Paris',date:'2027-01-01',status:'published',source:'Club',url:'https://example.org/paris',countryCode:'FR',latitude:48.86,longitude:2.35},{name:'Viglain',date:'2027-01-01',status:'published',source:'Club',url:'https://example.org/viglain',countryCode:'FR',latitude:47.73,longitude:2.28}];
  assert.equal(win.SBCTournamentCarousel.select(events,'2026-12-14','50')[0].name,'Viglain');
  assert.equal(win.SBCTournamentCarousel.select(events,'2026-12-14','50',10,{latitude:48.86,longitude:2.35})[0].name,'Paris');
});
