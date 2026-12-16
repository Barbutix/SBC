/* Fiches historiques Darts Explorer : indépendantes de l’actualisation des scores. */
(function () {
  'use strict';
  const root = document.querySelector('[data-sbc-scores]');
  if (!root) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize = name => String(name || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en');
  const popup = document.createElement('section');
  popup.id = 'sbc-player-popover';
  popup.className = 'sbc-player-popover';
  popup.setAttribute('role','dialog');
  popup.setAttribute('aria-label','Statistiques du joueur');
  popup.hidden = true;
  document.body.append(popup);
  let active = null, pinned = false, opening, closing, pending, loadedAt = 0, failedAt = 0;
  let profiles = new Map(), restoreFocus = false;
  const clock = value => new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
  const format = (value, decimals=0, suffix='') => Number.isFinite(value) ? new Intl.NumberFormat('fr-FR',{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(value)+suffix : '—';
  const sourceURL = value => {
    try {const url = new URL(value); return url.origin === 'https://dartsexplorer.com' && /^\/en\/player\/[a-z0-9-]+-(sp|sr)\d+$/.test(url.pathname) ? url.href : null;} catch {return null;}
  };

  function button(player, key, matchURL) {
    return `<button type="button" class="sbc-player-trigger" data-player-name="${esc(player.name)}" data-player-key="${esc(key)}" data-player-match="${esc(matchURL)}" aria-haspopup="dialog" aria-expanded="false" aria-controls="sbc-player-popover" aria-label="Statistiques de ${esc(player.name)}">${esc(player.name)}<span aria-hidden="true" class="sbc-player-info">ⓘ</span></button>`;
  }

  async function load() {
    if (loadedAt && Date.now()-loadedAt < 300000) return;
    if (failedAt && Date.now()-failedAt < 30000) return;
    if (pending) return pending;
    pending = (async () => {
      try {
        const response = await fetch('./player-profiles.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error('Profiles unavailable');
        const data = await response.json();
        if (data.schema !== 1 || !Array.isArray(data.players) || !Number.isFinite(Date.parse(data.generatedAt))) throw new Error('Invalid profiles');
        const next = new Map();
        for (const profile of data.players) {
          if (!/^(sp|sr):player:\d{1,12}$/.test(profile.id) || !sourceURL(profile.url) || !profile.name || typeof profile.stats !== 'object' || !profile.stats) continue;
          for (const name of [profile.name,...(Array.isArray(profile.aliases)?profile.aliases:[])]) {
            const key = normalize(name);
            // Ambiguous names must not silently display another player's statistics.
            next.set(key,next.has(key) && next.get(key)?.id !== profile.id ? null : profile);
          }
        }
        profiles = next; loadedAt = Date.now(); failedAt = 0;
      } catch {failedAt = Date.now();}
      finally {pending = null;}
    })();
    return pending;
  }

  function position() {
    if (!active || popup.hidden) return;
    const viewportWidth = document.documentElement.clientWidth;
    if (viewportWidth <= 650) {popup.style.left='12px';popup.style.top='auto';return;}
    const anchor = active.getBoundingClientRect();
    const box = popup.getBoundingClientRect();
    const left = Math.max(12,Math.min(anchor.left,viewportWidth-box.width-12));
    const below = anchor.bottom+8;
    const above = anchor.top-box.height-8;
    const top = below+box.height <= window.innerHeight-12 ? below : above >= 12 ? above : Math.max(12,window.innerHeight-box.height-12);
    popup.style.left=left+'px'; popup.style.top=top+'px';
  }

  function header(profile) {
    const name = profile?.name || active.dataset.playerName;
    const initials = name.split(/\s+/).slice(0,2).map(s=>s[0]).join('');
    const facts = [profile?.country,Number.isInteger(profile?.age)?profile.age+' ans':null,Number.isInteger(profile?.rank)?'PDC n° '+profile.rank:null].filter(Boolean);
    return `<header class="sbc-profile-head"><span class="sbc-profile-avatar" aria-hidden="true">${esc(initials)}${profile?`<img src="https://dartsexplorer.com/api/player-image/${encodeURIComponent(profile.id)}" alt="" decoding="async">`:''}</span><div><p>FICHE JOUEUR</p><h3 id="sbc-profile-name">${esc(name)}</h3>${facts.length?`<small>${facts.map(esc).join(' · ')}</small>`:''}</div><button type="button" data-profile-close aria-label="Fermer la fiche joueur">×</button></header>`;
  }

  function content(profile) {
    const s = profile.stats;
    const coverage = key => Number.isInteger(profile.coverage?.[key]) && profile.coverage[key] > 0 && profile.coverage[key] < profile.sample ? `${profile.coverage[key]} matchs renseignés` : '';
    const metric = (label,value,sub='') => `<div><dt>${label}</dt><dd>${value}</dd>${sub?`<small>${esc(sub)}</small>`:''}</div>`;
    const grid = [
      metric('Moy. 3 fléchettes',format(s.average,2),Number.isFinite(s.bestAverage)?'Record : '+format(s.bestAverage,2):''),
      metric('180',format(s.maximums),coverage('maximums')), metric('100+',format(s.scores100plus),coverage('scores100plus')), metric('140+',format(s.scores140plus),coverage('scores140plus')),
      metric('Doubles réussis',format(s.checkoutPercent,1,' %'),coverage('checkoutPercent')),metric('Meilleur finish',format(s.highestCheckout),coverage('highestCheckout')),
      metric('Victoires',format(s.winRate,1,' %'),Number.isInteger(s.wins)&&Number.isInteger(s.played)?`${s.wins} / ${s.played} matchs`:''),
      metric('Legs',Number.isInteger(s.legsWon)&&Number.isInteger(s.legsLost)?`${format(s.legsWon)} : ${format(s.legsLost)}`:'—',Number.isInteger(profile.legMatches)&&profile.legMatches>0?`${profile.legMatches} matchs en legs · gagnés : perdus`:'gagnés : perdus')
    ].join('');
    const trend = (Array.isArray(profile.trend)?profile.trend:[]).filter(p=>Number.isFinite(p.average)&&p.average>=0&&p.average<=180).slice(0,10);
    const form = (Array.isArray(profile.form)?profile.form:[]).filter(r=>['W','L','D'].includes(r)).slice(0,10);
    const chart = trend.length ? `<figure class="sbc-profile-trend"><figcaption>Moyennes récentes <span>ancienne → récente</span></figcaption><div class="sbc-profile-bars">${trend.map(p=>`<div class="${p.result==='W'?'won':p.result==='L'?'lost':'draw'}"><span>${format(p.average,1)}</span><i style="height:${Math.max(12,Math.min(76,(p.average-50)*1.1))}px"></i></div>`).join('')}</div></figure>`:'';
    const formRow = form.length ? `<div class="sbc-profile-form"><p>Forme <span>récente → ancienne</span></p><div>${form.map(r=>`<span class="${r==='W'?'won':r==='L'?'lost':'draw'}" title="${r==='W'?'Victoire':r==='L'?'Défaite':'Nul'}">${r==='W'?'V':r==='L'?'D':'N'}</span>`).join('')}</div></div>`:'';
    return `<p class="sbc-profile-period">${Number.isInteger(profile.sample)&&profile.sample>0?`Moyenne, scores et finishes · ${profile.sample} derniers matchs renseignés`:'Statistiques récentes · périodes selon la source'}</p><dl class="sbc-profile-metrics">${grid}</dl>${chart}${formRow}`;
  }

  function paint(loading=false) {
    if (!active) return;
    const focused = popup.contains(document.activeElement) ? document.activeElement.matches('[data-profile-close]') ? '[data-profile-close]' : 'a' : null;
    const profile = profiles.get(normalize(active.dataset.playerName));
    const available = profile && ['average','maximums','scores100plus','scores140plus','checkoutPercent','highestCheckout','winRate','legsWon','legsLost'].some(key=>Number.isFinite(profile.stats[key]));
    const fallback = (()=>{try {const u=new URL(active.dataset.playerMatch);return u.origin==='https://dartsexplorer.com'?u.href:'https://dartsexplorer.com/en/';}catch{return 'https://dartsexplorer.com/en/';}})();
    const stale = profile?.stale || (profile?.updatedAt && Date.now()-Date.parse(profile.updatedAt)>21600000) || !!failedAt;
    popup.setAttribute('aria-labelledby','sbc-profile-name');
    popup.setAttribute('aria-busy',String(loading));
    popup.innerHTML = header(profile) + (loading ? '<p class="sbc-profile-message" role="status">Chargement des statistiques…</p>' : available ? content(profile) : '<p class="sbc-profile-message" role="status">Les statistiques de ce joueur ne sont pas disponibles sur ce relevé.</p>') + `<footer class="sbc-profile-footer">${available?`<p>${stale?'Dernier relevé disponible · ':''}Relevé du ${Number.isFinite(Date.parse(profile.updatedAt))?esc(clock(profile.updatedAt)):'jour non précisé'}. Les périodes varient selon l’indicateur.</p>`:''}<a href="${esc(sourceURL(profile?.url)||fallback)}" target="_blank" rel="noopener noreferrer">${profile?'Fiche complète':'Consulter la source'} sur Darts Explorer ↗</a></footer>`;
    position();
    if (focused) popup.querySelector(focused)?.focus({preventScroll:true});
  }

  async function show(trigger) {
    clearTimeout(opening); clearTimeout(closing);
    if (active && active !== trigger) {active.setAttribute('aria-expanded','false');pinned=false;}
    active = trigger; active.setAttribute('aria-expanded','true'); popup.hidden=false;
    if (loadedAt) paint(); else paint(true);
    const key = trigger.dataset.playerKey;
    await load();
    if (active?.dataset.playerKey === key) paint();
  }

  function close(returnFocus=false) {
    clearTimeout(opening);clearTimeout(closing);
    const anchor = active;
    active=null;pinned=false;popup.hidden=true;
    anchor?.setAttribute('aria-expanded','false');
    if (returnFocus && anchor?.isConnected) {
      anchor.focus({preventScroll:true});
      // Focusing the trigger must not immediately reopen the dismissed card.
      clearTimeout(opening);
    }
  }
  function scheduleClose() {clearTimeout(opening);clearTimeout(closing);if (!pinned) closing=setTimeout(()=>close(),250);}

  root.addEventListener('pointerover',event=>{
    if (event.pointerType==='touch') return;
    const trigger=event.target.closest('[data-player-key]');
    if (!trigger || trigger.contains(event.relatedTarget) || (pinned && active!==trigger)) return;
    clearTimeout(closing);clearTimeout(opening);opening=setTimeout(()=>show(trigger),160);
  });
  root.addEventListener('pointerout',event=>{
    const trigger=event.target.closest('[data-player-key]');
    if (trigger && !trigger.contains(event.relatedTarget)) scheduleClose();
  });
  root.addEventListener('focusin',event=>{
    const trigger=event.target.closest('[data-player-key]');
    if (trigger && trigger !== active) {clearTimeout(opening);opening=setTimeout(()=>show(trigger),120);}
  });
  root.addEventListener('focusout',event=>{if(event.target.closest('[data-player-key]')&&!popup.contains(event.relatedTarget))scheduleClose();});
  root.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-player-key]');
    if (!trigger) return;
    if (active===trigger && pinned) {close();return;}
    show(trigger);pinned=true;
    if (event.detail===0) popup.querySelector('[data-profile-close]').focus();
  });
  root.addEventListener('keydown',event=>{
    const trigger=event.target.closest('[data-player-key]');
    if (trigger && event.key==='ArrowDown') {event.preventDefault();show(trigger);pinned=true;popup.querySelector('[data-profile-close]').focus();}
  });
  popup.addEventListener('pointerenter',()=>clearTimeout(closing));
  popup.addEventListener('pointerleave',scheduleClose);
  popup.addEventListener('focusin',()=>clearTimeout(closing));
  popup.addEventListener('focusout',event=>{if(!popup.contains(event.relatedTarget)&&event.relatedTarget!==active)scheduleClose();});
  popup.addEventListener('click',event=>{if(event.target.closest('[data-profile-close]'))close(true);});
  popup.addEventListener('error',event=>{if(event.target.tagName==='IMG')event.target.hidden=true;},true);
  document.addEventListener('pointerdown',event=>{if(active&&!active.contains(event.target)&&!popup.contains(event.target))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active){event.preventDefault();close(popup.contains(document.activeElement));}});
  window.addEventListener('resize',position);
  window.addEventListener('scroll',event=>{if(active&&!popup.contains(event.target)){if(pinned)position();else close();}},true);

  window.SBCPlayerProfiles = {button,
    beforeRender() {restoreFocus=!!active && document.activeElement===active;},
    afterRender() {
      if (!active) return;
      const replacement=[...root.querySelectorAll('[data-player-key]')].find(el=>el.dataset.playerKey===active.dataset.playerKey);
      if (!replacement) {close();return;}
      active=replacement;active.setAttribute('aria-expanded','true');
      if(restoreFocus)active.focus({preventScroll:true});
      position();
    }
  };
})();
