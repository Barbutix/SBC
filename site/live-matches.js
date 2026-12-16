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

  function row(match) {
    const done = match.status === 'finished';
    const headline = hasScore(match) ? `${match.homeScore} – ${match.awayScore}` : time(match.start);
    const label = done ? `Terminé · ${match.scoreUnit}` : hasScore(match) ? match.scoreUnit : 'Heure de Paris';
    return `<li><div class="sbc-fixture${done ? ' sbc-fixture-finished' : ''}">
      <div class="sbc-fixture-info"><span class="sbc-fixture-event">${esc(match.competition)}${match.round === 'Final' ? ' · Finale' : ''}</span><strong>${playerName(match,'home')} <span>–</span> ${playerName(match,'away')}</strong></div>
      <a class="sbc-fixture-score" href="${esc(link(match))}" target="_blank" rel="noopener noreferrer" aria-label="Détail du match ${esc(match.home.name)} contre ${esc(match.away.name)}"><strong>${esc(headline)}</strong><span>${esc(label)}</span></a>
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
