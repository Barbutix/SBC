(function () {
  'use strict';
  const root = document.querySelector('[data-sbc-scores]');
  if (!root) return;
  const el = name => root.querySelector(`[data-scores-${name}]`);
  const config = window.SBC_LIVE_CONFIG || {};
  const preview = window.SBC_LIVE_PREVIEW || null;
  const source = 'https://dartsexplorer.com/en/';
  const REFRESH_MS = 15000;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const time = date => date ? new Intl.DateTimeFormat('fr-FR', {timeZone:'Europe/Paris', hour:'2-digit', minute:'2-digit'}).format(new Date(date)) : 'À confirmer';
  const dayLabel = date => new Intl.DateTimeFormat('fr-FR', {timeZone:'Europe/Paris', weekday:'long', day:'numeric', month:'long'}).format(new Date(`${date}T12:00:00Z`));
  const hasScore = match => Number.isInteger(match.homeScore) && Number.isInteger(match.awayScore);
  const link = match => {
    try { const url = new URL(match.url); return url.origin === 'https://dartsexplorer.com' ? url.href : source; }
    catch { return source; }
  };
  let data = null;
  let selected = 'today';
  let expanded = false;
  let pending = false;
  let onscreen = true;
  let timer;
  let stale = false;
  const playerName = (match, side) => window.SBCPlayerProfiles
    ? window.SBCPlayerProfiles.button(match[side], `${match.id}/${side}`, link(match))
    : esc(match[side].name);

  function statistics(match) {
    const home = match.stats?.home || {};
    const away = match.stats?.away || {};
    const definitions = [
      ['average','Moy. 3 fléchettes','average'],
      ['maximums','180','count'],
      ['checkoutPercent','Doubles réussis','percent'],
      ['highestCheckout','Meilleur finish','count'],
      ['scores140plus','140+','count'],
      ['scores100plus','100+','count'],
      ['checkouts100plus','Finishes 100+','count']
    ];
    const format = (value, kind) => {
      if (!Number.isFinite(value)) return '—';
      const decimals = kind === 'average' ? 2 : kind === 'percent' ? 1 : 0;
      const output = new Intl.NumberFormat('fr-FR',{minimumFractionDigits:kind==='average'?2:0,maximumFractionDigits:decimals}).format(value);
      return output + (kind === 'percent' ? ' %' : '');
    };
    const rows = definitions.filter(([key])=>Number.isFinite(home[key])||Number.isFinite(away[key]));
    if (!rows.length) return '<p class="sbc-stats-unavailable">Statistiques non disponibles sur ce relevé.</p>';
    return `<table class="sbc-match-stats"><caption>Statistiques du match</caption><thead><tr><th scope="col">${esc(match.home.name)}</th><th scope="col"><span class="sbc-stats-label">Statistique</span></th><th scope="col">${esc(match.away.name)}</th></tr></thead><tbody>${rows.map(([key,label,kind])=>`<tr><td>${format(home[key],kind)}</td><th scope="row">${label}</th><td>${format(away[key],kind)}</td></tr>`).join('')}</tbody></table>`;
  }

  function card(match) {
    const scores = hasScore(match) ? [match.homeScore, match.awayScore] : ['—', '—'];
    const player = (side, value) => {
      const rest = match.rest?.[side];
      const metadata = [];
      if (!stale && match.throwing === side) metadata.push('<b class="sbc-turn-indicator">Au lancer</b>');
      if (Number.isInteger(rest) && rest >= 0) metadata.push(`Reste ${rest}`);
      return `<div class="sbc-scorecard-player"><span>${playerName(match,side)}${metadata.length?`<small class="sbc-player-meta">${metadata.join(' · ')}</small>`:''}</span><strong>${value}</strong></div>`;
    };
    return `<article class="sbc-scorecard" aria-label="${esc(match.home.name)} contre ${esc(match.away.name)}, ${scores[0]} à ${scores[1]} ${esc(match.scoreUnit)}">
      <div class="sbc-scorecard-top"><span class="sbc-live-tag">${preview ? 'Relevé' : stale ? 'Dernier relevé' : 'En direct'}</span><span>${esc(match.scoreUnit)}</span></div>
      <p class="sbc-scorecard-event">${esc(match.competition)}${match.round === 'Final' ? ' · Finale' : ''}</p>
      ${player('home',scores[0])}${player('away',scores[1])}
      ${statistics(match)}<a class="sbc-scorecard-detail" href="${esc(link(match))}" target="_blank" rel="noopener noreferrer">Détail du match sur Darts Explorer</a>
    </article>`;
  }


function initMatchInsights(options){
 const doc=document,dialog=doc.createElement('dialog');dialog.className='match-insights';dialog.setAttribute('aria-label','Analyse du match');doc.body.append(dialog);
 let generation=0,profiles=null,loaded=0,pending=null;
 const add=(tag,txt,parent,cls)=>{const n=doc.createElement(tag);if(txt!==null)n.textContent=txt;if(cls)n.className=cls;parent.append(n);return n;};
 const fmt=(v,d=0,s='')=>Number.isFinite(v)?v.toLocaleString('fr-FR',{minimumFractionDigits:d===2?2:0,maximumFractionDigits:d})+s:'—';
 const key=v=>String(v||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 const form=p=>{const f=Array.isArray(p?.form)?p.form.filter(x=>['W','L','D'].includes(x)).slice(0,10):[];return f.length>=3?100*f.reduce((s,x)=>s+(x==='W'?1:x==='D'?.5:0),0)/f.length:null;};
 function forecast(a,b){
  if(!a?.stats||!b?.stats)return null;
  const x=a.stats,y=b.stats;
  const metrics=[['average',.45,8],['checkoutPercent',.25,15],['winRate',.20,25]];
  if(!Number.isFinite(x.average)||!Number.isFinite(y.average))return null;
  let sum=0,weight=0,n=0;
  for(const [k,w,scale] of metrics){if(Number.isFinite(x[k])&&Number.isFinite(y[k])){sum+=w*Math.max(-2,Math.min(2,(x[k]-y[k])/scale));weight+=w;n++;}}
  const fa=form(a),fb=form(b);if(fa!==null&&fb!==null){sum+=.10*Math.max(-2,Math.min(2,(fa-fb)/30));weight+=.10;n++;}
  if(n<3)return null;
  const p=Math.round(100/(1+Math.exp(-2*sum/weight)));return {home:Math.max(5,Math.min(95,p)),n};
 }
 async function getProfiles(){
  if(profiles&&Date.now()-loaded<300000)return profiles;
  if(!pending)pending=(async()=>{const r=await fetch(options.profiles,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Profils indisponibles');const j=await r.json();if(!Array.isArray(j.players))throw Error('Format');const map=new Map();for(const p of j.players){if(!p?.name||!p.stats)continue;for(const name of [p.name,...(Array.isArray(p.aliases)?p.aliases:[])]){const k=key(name);map.set(k,map.has(k)&&map.get(k)?.id!==p.id?null:p);}}profiles=map;loaded=Date.now();return map;})().finally(()=>pending=null);
  return pending;
 }
 function table(parent,names,rows){
  const t=add('table',null,parent,'mi-table'),head=add('thead',null,t),hr=add('tr',null,head);
  for(const n of [names[0],'Critère',names[1]]){const th=add('th',n,hr);th.scope='col';}
  const body=add('tbody',null,t);for(const [a,label,b] of rows){const r=add('tr',null,body);add('td',a,r);const th=add('th',label,r);th.scope='row';add('td',b,r);}
 }
 function sourceLink(parent,m){let u;try{u=new URL(m.url);if(u.origin!=='https://dartsexplorer.com')throw Error();}catch{u=new URL('https://dartsexplorer.com/en/');}const a=add('a','Détail sur Darts Explorer ↗',parent,'mi-source');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';}
 async function open(m){
  if(!m?.home?.name||!m?.away?.name)return;
  const seq=++generation;dialog.replaceChildren();const head=add('div',null,dialog,'mi-head'),done=m.status==='finished';
  add('h3',done?'Statistiques finales':'Pronostic du match',head);const close=add('button','×',head);close.type='button';close.setAttribute('aria-label','Fermer');close.onclick=()=>dialog.close();
  add('p',m.competition||'Fléchettes',dialog,'mi-caption');const names=[m.home.name,m.away.name];
  const versus=add('div',null,dialog,'mi-versus');add('strong',names[0],versus);const center=add('strong',done&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore)?m.homeScore+' – '+m.awayScore:'VS',versus,'mi-score');add('strong',names[1],versus);
  const body=add('div',null,dialog);add('p','Chargement…',body,'mi-caption');sourceLink(dialog,m);
  if(!dialog.open)dialog.showModal();
  try{
   if(done){
    let detail=m;
    try{const u=new URL(options.endpoint);u.pathname='/match';u.search='';u.searchParams.set('id',m.id);const r=await fetch(u,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Détail indisponible');const j=await r.json();if(j.match?.id!==m.id||j.match.status!=='finished')throw Error('Détail non final');detail=j.match;}catch{}
    if(seq!==generation||!dialog.open)return;body.replaceChildren();
    const a=detail.stats?.home||{},b=detail.stats?.away||{};
    const defs=[['average','Moy. 3 fléchettes',2,''],['maximums','180',0,''],['checkoutPercent','Doubles réussis',1,' %'],['highestCheckout','Meilleur finish',0,''],['scores140plus','140+',0,''],['scores100plus','100+',0,''],['checkouts100plus','Finishes 100+',0,'']];
    add('p','Terminé · '+(detail.scoreUnit||m.scoreUnit||'score'),body,'mi-caption');
    if(defs.some(([k])=>Number.isFinite(a[k])||Number.isFinite(b[k]))){table(body,names,defs.map(([k,l,d,s])=>[fmt(a[k],d,s),l,fmt(b[k],d,s)]));if(detail===m)add('p','Statistiques du dernier relevé du calendrier ; détail final non confirmé.',body,'mi-caption');}
    else add('p','Statistiques finales indisponibles sur la source actuellement.',body,'mi-caption');
   }else{
    const p=await getProfiles();if(seq!==generation||!dialog.open)return;body.replaceChildren();const a=p.get(key(names[0])),b=p.get(key(names[1])),f=forecast(a,b);
    if(!f){add('p','Données insuffisantes pour calculer un pronostic fiable.',body,'mi-caption');return;}
    const percentages=add('div',null,body,'mi-percentages');add('strong',f.home+' %',percentages);add('strong',(100-f.home)+' %',percentages);
    const bar=add('div',null,body,'mi-bar'),fill=add('i',null,bar);fill.style.width=f.home+'%';
    table(body,names,[[fmt(a.stats.average,2),'Moyenne',fmt(b.stats.average,2)],[fmt(a.stats.checkoutPercent,1,' %'),'Doubles',fmt(b.stats.checkoutPercent,1,' %')],[fmt(a.stats.winRate,1,' %'),'Victoires',fmt(b.stats.winRate,1,' %')],[fmt(a.rank),'Classement PDC',fmt(b.rank)],[fmt(form(a),0,' %'),'Forme récente',fmt(form(b),0,' %')]]);
    const forms=add('div',null,body,'mi-forms');for(const p of [a,b]){const group=add('div',null,forms);for(const x of (p.form||[]).filter(v=>['W','L','D'].includes(v)).slice(0,10))add('span',x==='W'?'V':x==='L'?'D':'N',group,x==='W'?'won':x==='L'?'lost':'draw');}
    add('p','Forme : récente → ancienne. Modèle indicatif non calibré, '+f.n+'/4 critères disponibles. Les périodes statistiques peuvent différer.',body,'mi-caption');
    if(a.stale||b.stale||[a,b].some(p=>!Number.isFinite(Date.parse(p.updatedAt))||Date.now()-Date.parse(p.updatedAt)>21600000))add('p','Attention : au moins un profil provient d’un relevé ancien.',body,'mi-caption');
    add('p','Les statistiques ne lancent pas les fléchettes !',body,'mi-caption');
   }
  }catch{if(seq===generation&&dialog.open){body.replaceChildren();add('p','Données momentanément indisponibles. Consulte Darts Explorer.',body,'mi-caption');}}
 }
 dialog.addEventListener('close',()=>generation++);dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 return {open,destroy(){generation++;if(dialog.open)dialog.close();dialog.remove();}};
}

  const insights=initMatchInsights({endpoint:config.endpoint,profiles:'./player-profiles.json'});
  const insightStyle=document.createElement('style');insightStyle.textContent="\n.match-insights{box-sizing:border-box;background:#102139;color:#edf2f8;border:1px solid #71819a;border-top:3px solid #e4bd66;border-radius:12px;padding:16px;width:min(540px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;font:14px/1.45 Arial,sans-serif}\n.match-insights::backdrop{background:#000a}.match-insights *{box-sizing:border-box}.mi-head,.mi-versus,.mi-percentages,.mi-forms{display:flex;align-items:center;justify-content:space-between;gap:8px}.mi-head h3{margin:0;color:#ffe3a4;font-size:19px}.mi-head button{border:1px solid #71819a;color:#fff;background:transparent;border-radius:50%;width:34px;height:34px;font-size:23px;cursor:pointer}.mi-caption{color:#b9c9dc;font-size:12px;margin:12px 0}.mi-versus{margin:14px 0}.mi-versus>strong{flex:1;text-align:center;overflow-wrap:anywhere}.mi-versus .mi-score{flex:0 0 auto;color:#ffe3a4;font-size:26px}.mi-table{border-collapse:collapse;width:100%;table-layout:fixed;margin:14px 0;font-size:13px}.mi-table th,.mi-table td{border-bottom:1px solid #34465e;padding:8px 3px;text-align:center;overflow-wrap:anywhere}.mi-table th{color:#bac9dc;font-weight:400}.mi-table td{color:#ffe3a4;font-weight:700}.mi-table :first-child{text-align:left}.mi-table :last-child{text-align:right}.mi-table th:nth-child(2){text-align:center}.mi-percentages{font-size:27px;color:#8ce3c1}.mi-percentages strong:last-child{color:#f3a5a0}.mi-bar{height:10px;background:#b67770;border-radius:8px;overflow:hidden}.mi-bar i{display:block;height:100%;background:#419f84}.mi-forms{flex-wrap:wrap}.mi-forms>div{display:flex;gap:3px;flex-wrap:wrap}.mi-forms span{padding:3px 6px;border-radius:4px;background:#354a62}.mi-forms .won{background:#245d50}.mi-forms .lost{background:#6f3a3b}.mi-source{display:block;color:#ffe3a4;margin-top:12px}.mi-trigger{cursor:pointer;text-decoration:none}.mi-trigger:hover{text-decoration:underline}\n";document.head.append(insightStyle);
  root.addEventListener('click',event=>{const trigger=event.target.closest('[data-match-insights]');if(!trigger||!data)return;const m=[...data.live,...(data.days[data.today]||[]),...(data.days[data.tomorrow]||[])].find(x=>x.id===trigger.dataset.matchInsights);if(!m)return;event.preventDefault();insights.open(m);});
  function row(match) {
    const done = match.status === 'finished';
    const headline = hasScore(match) ? `${match.homeScore} – ${match.awayScore}` : time(match.start);
    const label = done ? `Terminé · ${match.scoreUnit}` : hasScore(match) ? match.scoreUnit : 'Heure de Paris';
    return `<li><div class="sbc-fixture${done ? ' sbc-fixture-finished' : ''}">
      <div class="sbc-fixture-info"><span class="sbc-fixture-event">${esc(match.competition)}${match.round === 'Final' ? ' · Finale' : ''}</span><strong>${playerName(match,'home')} <span>–</span> ${playerName(match,'away')}</strong></div>
      <a class="sbc-fixture-score mi-trigger" data-match-insights="${esc(match.id)}" href="${esc(link(match))}" aria-haspopup="dialog" aria-label="${done?'Statistiques finales':'Pronostic'} : ${esc(match.home.name)} contre ${esc(match.away.name)}"><strong>${esc(headline)}</strong><span>${esc(label)} · ${done?'Stats ↗':'Pronostic ↗'}</span></a>
    </div></li>`;
  }

  function render() {
    if (!data) return;
    window.SBCPlayerProfiles?.beforeRender();
    el('program').hidden = false;
    root.dataset.scoresState = stale ? 'stale' : preview ? 'preview' : 'ready';
    el('live-count').textContent = data.live.length;
    el('live-grid').innerHTML = data.live.map(card).join('');
    el('empty').hidden = data.live.length > 0;
    el('empty').textContent = stale ? 'Le direct est temporairement indisponible.' : 'Aucun match en direct à ce relevé. Le programme est juste en dessous.';
    const chosen = data[selected];
    el('date').textContent = dayLabel(chosen);
    const all = data.days[chosen] || [];
    const fixtures = all.filter(match => match.status !== 'live' && match.status !== 'cancelled').sort((a,b) => {
      if (a.status !== b.status) return a.status === 'upcoming' ? -1 : 1;
      return a.status === 'finished' ? Date.parse(b.start || 0) - Date.parse(a.start || 0) : Date.parse(a.start || 0) - Date.parse(b.start || 0);
    });
    el('list').innerHTML = fixtures.length ? (expanded ? fixtures : fixtures.slice(0,4)).map(row).join('') : '<li class="sbc-fixture-empty">Aucune autre rencontre annoncée pour cette journée.</li>';
    el('more').hidden = fixtures.length <= 4;
    el('more').textContent = expanded ? 'Réduire la liste' : `Voir les ${fixtures.length} rencontres`;
    el('more').setAttribute('aria-expanded', String(expanded));
    for (const button of root.querySelectorAll('[data-scores-day]')) {
      const key = button.dataset.scoresDay;
      button.setAttribute('aria-pressed', String(key === selected));
      button.querySelector('span').textContent = (data.days[data[key]] || []).length;
    }
    if (preview) {
      el('status').textContent = `Aperçu figé · relevé du ${new Intl.DateTimeFormat('fr-FR', {timeZone:'Europe/Paris', day:'numeric', month:'long', hour:'2-digit', minute:'2-digit'}).format(new Date(data.fetchedAt))}. Les scores ne se mettent pas à jour dans cet aperçu.`;
    } else {
      el('status').textContent = stale ? `Actualisation indisponible · derniers scores reçus à ${time(data.fetchedAt)}.` : `Dernier relevé à ${time(data.fetchedAt)} · actualisation toutes les 15 s.`;
    }
    window.SBCPlayerProfiles?.afterRender();
  }

  function validate(body) {
    if (!body || !Array.isArray(body.live) || !body.days || !/^\d{4}-\d{2}-\d{2}$/.test(body.today) || !/^\d{4}-\d{2}-\d{2}$/.test(body.tomorrow) || !Number.isFinite(Date.parse(body.fetchedAt))) throw new Error('Réponse invalide');
    for (const matches of [body.live, body.days[body.today], body.days[body.tomorrow]]) {
      if (!Array.isArray(matches) || matches.some(match => !match?.id || !match.home?.name || !match.away?.name)) throw new Error('Rencontres invalides');
    }
    return body;
  }

  async function refresh() {
    if (pending || preview || document.hidden) return;
    pending = true;
    el('refresh').disabled = true;
    try {
      const response = await fetch(config.endpoint, {cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw new Error('Source indisponible');
      data = validate(await response.json());
      // Une réponse ancienne n'est jamais présentée comme un direct frais.
      stale = Date.now() - Date.parse(data.fetchedAt) > 120000;
      render();
    } catch {
      stale = true;
      if (data) render();
      else {
        root.dataset.scoresState = 'error';
        el('empty').hidden = false;
        el('empty').textContent = 'Les scores sont momentanément indisponibles. Tu peux consulter Darts Explorer.';
        el('status').textContent = 'Nouvel essai automatique dans 15 secondes.';
      }
    } finally {
      pending = false;
      el('refresh').disabled = false;
    }
  }

  for (const button of root.querySelectorAll('[data-scores-day]')) button.addEventListener('click', () => {
    selected = button.dataset.scoresDay; expanded = false; render();
  });
  el('more').addEventListener('click', () => {expanded = !expanded; render();});
  el('refresh').addEventListener('click', refresh);

  if (preview) {
    data = validate(preview); el('refresh').hidden = true; render(); return;
  }
  if (!config.endpoint) {
    root.dataset.scoresState = 'unconfigured';
    el('program').hidden = true;
    el('empty').textContent = 'Retrouve les rencontres et les scores sur Darts Explorer.';
    el('status').textContent = 'Consulter le programme et les matchs en direct chez notre source.';
    el('refresh').hidden = true;
    return;
  }
  refresh();
  timer = setInterval(() => {if (!document.hidden && onscreen) refresh();}, REFRESH_MS);
  if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
    const wasOnscreen = onscreen;
    onscreen = entries[0].isIntersecting;
    if (onscreen && !wasOnscreen) refresh();
  }).observe(root);
  document.addEventListener('visibilitychange', () => {if (!document.hidden && onscreen) refresh();});
  window.addEventListener('pagehide', () => clearInterval(timer));
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      timer = setInterval(() => {if (!document.hidden && onscreen) refresh();}, REFRESH_MS);
      refresh();
    }
  });
})();
