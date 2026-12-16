import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const scope = 'https://barbutix.github.io/SBC/';
const current = 'sullias-bull-club-shell-v32';
function worker({keys=[current],windows=[],fetcher=async()=>new Response('fresh')}={}) {
  const handlers={},cached=new Map(),log=[],stored=[];
  const self={location:{origin:'https://barbutix.github.io'},registration:{scope},addEventListener:(type,fn)=>{handlers[type]=fn;},skipWaiting:()=>{log.push('skip');},clients:{claim:async()=>log.push('claim'),matchAll:async()=>windows}};
  const cache={addAll:async requests=>stored.push(...requests),put:async(request,response)=>{cached.set(request.url,await response.text());}};
  const caches={keys:async()=>keys,delete:async key=>{log.push(key);keys=keys.filter(k=>k!==key);},open:async()=>cache,match:async request=>{const value=cached.get(request.url||request);return value===undefined?undefined:new Response(value);}};
  vm.runInNewContext(read('site/sw.js'),{self,caches,fetch:fetcher,Request,Response,URL,AbortController,setTimeout:()=>1,clearTimeout(){}});
  return {log,cached,stored,
    async event(type){let pending;handlers[type]({waitUntil(value){pending=value;}});await pending;},
    async request(path,options={}){let response;handlers.fetch({request:{method:'GET',mode:'cors',destination:'',url:new URL(path,scope).href,...options},respondWith(value){response=value;}});return response;}};
}
test('Un ancien cache déclenche un seul rafraîchissement des fenêtres SBC, avec leur URL complète',async()=>{
  const navigated=[];
  const env=worker({keys:['sullias-bull-club-shell-v29',current,'another-app-cache'],windows:[{url:scope+'#jouer',navigate:async url=>navigated.push(url)},{url:'https://barbutix.github.io/other/',navigate:async()=>assert.fail('Other application reloaded')}]});
  await env.event('activate');assert.deepEqual(navigated,[scope+'#jouer']);assert.deepEqual(env.log,['sullias-bull-club-shell-v29','claim']);
  await env.event('activate');assert.equal(navigated.length,1);
});
test('La première installation ne recharge pas une fenêtre déjà à jour et précache des fichiers frais',async()=>{
  const env=worker({windows:[{url:scope,navigate:async()=>assert.fail('First install reloaded')}]});
  await env.event('install');assert.ok(env.stored.length>20);assert.ok(env.stored.every(request=>request.cache==='reload'));
  assert.ok(env.stored.some(request=>request.url===scope+'pwa-update.js'));
  await env.event('activate');assert.deepEqual(env.log,['skip','claim']);
});
test('Les navigations et feuilles de style récupèrent la nouvelle version même si une ancienne est en cache',async()=>{
  const requests=[];const env=worker({fetcher:async(request,options)=>{requests.push({request,options});return new Response('new version');}});
  env.cached.set(scope,'old HTML');env.cached.set(scope+'winter.css','old CSS');
  assert.equal(await (await env.request('./',{mode:'navigate'})).text(),'new version');
  assert.equal(await (await env.request('winter.css',{destination:'style'})).text(),'new version');
  assert.ok(requests.every(entry=>entry.options.cache==='no-store'));assert.equal(env.cached.get(scope+'winter.css'),'new version');
});
test('Hors ligne, documents et styles restent disponibles ; un script absent ne reçoit pas du HTML',async()=>{
  const env=worker({fetcher:async()=>{throw Error('offline');}});
  env.cached.set('./index.html','offline HTML');env.cached.set(scope+'winter.css','offline CSS');
  assert.equal(await (await env.request('./',{mode:'navigate'})).text(),'offline HTML');
  assert.equal(await (await env.request('winter.css',{destination:'style'})).text(),'offline CSS');
  assert.equal((await env.request('absent.js',{destination:'script'})).type,'error');
  assert.equal(await env.request('https://another.example/app.js',{destination:'script'}),undefined);
});
test('L’application recherche les mises à jour à l’ouverture et au retour au premier plan, sans multiplier les appels',async()=>{
  let time=0,updates=0,registrations=0;const docEvents={},windowEvents={};
  const document={hidden:false,addEventListener:(name,fn)=>{docEvents[name]=fn;}};
  const registration={update:async()=>{updates++;}};
  const navigator={serviceWorker:{register:async(url,options)=>{registrations++;assert.equal(url,'./sw.js');assert.equal(options.updateViaCache,'none');return registration;}}};
  vm.runInNewContext(read('site/pwa-update.js'),{navigator,document,window:{addEventListener:(name,fn)=>{windowEvents[name]=fn;}},location:{protocol:'https:'},Date:{now:()=>time}});
  for(let i=0;i<8;i++)await Promise.resolve();assert.equal(updates,1);assert.equal(registrations,1);
  await windowEvents.pageshow();assert.equal(updates,1);
  time=61000;document.hidden=true;await docEvents.visibilitychange();assert.equal(updates,1);
  document.hidden=false;await docEvents.visibilitychange();assert.equal(updates,2);
  time=122000;await windowEvents.online();assert.equal(updates,3);assert.equal(registrations,1);
});
