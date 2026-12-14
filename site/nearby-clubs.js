(function (global) {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const locationKey = club => `${club.department}|${normalize(club.city)}`;
  function select(clubs, locations, origin, limit = 10) {
    if (!global.SBCGeolocation.valid(origin)) return [];
    const seen=new Set();
    return clubs.flatMap(club=>{
      const point=locations[locationKey(club)];
      const km=global.SBCGeolocation.distance(origin,point);
      const key=[normalize(club.name),locationKey(club)].join('|');
      if (!Number.isFinite(km) || seen.has(key)) return [];
      seen.add(key);
      return [{...club,distanceKm:km}];
    }).sort((a,b)=>a.distanceKm-b.distanceKm || a.name.localeCompare(b.name,'fr')).slice(0,limit);
  }
  function renderCard(club,index,count) {
    const contact = /^https:\/\//i.test(club.contact || '') ? `<a href="${escape(club.contact)}" target="_blank" rel="noopener noreferrer">Fiche / contact ↗</a>` : '';
    // The destination is the club address; the visitor's coordinates are never placed in the link.
    const map = new URL('https://www.google.com/maps/search/');
    map.searchParams.set('api','1');map.searchParams.set('query',[club.name,club.address,club.postalCode,club.city,'France'].filter(Boolean).join(', '));
    return `<article class="nearby-club-slide" role="group" aria-roledescription="diapositive" aria-label="${index+1} sur ${count}" ${index?'hidden':''}>
      <div class="nearby-tags"><span>${escape(club.discipline || 'Discipline à confirmer')}</span><span>≈ ${new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(club.distanceKm)} km · centre de commune</span></div>
      <h4>${escape(club.name)}</h4><p class="nearby-place">${escape([club.address,club.postalCode,club.city].filter(Boolean).join(' · '))}</p>
      <p class="nearby-details">${escape(club.type)}${club.department?` · ${escape(club.department)}`:''}</p>
      <div class="nearby-source"><span>Sources : ${escape((club.sources || []).map(s=>s.name).join(', '))}</span><div class="nearby-club-links">${contact}<a href="${escape(map.href)}" target="_blank" rel="noopener noreferrer">Voir le lieu ↗</a></div></div>
    </article>`;
  }
  function mount(root, service, options = {}) {
    const doc=root.ownerDocument, reduced=global.matchMedia('(prefers-reduced-motion: reduce)');
    const status=root.querySelector('[data-clubs-status]'), slidesRoot=root.querySelector('[data-clubs-slides]');
    const controls=root.querySelector('[data-clubs-controls]'), counter=root.querySelector('[data-clubs-count]'), pause=root.querySelector('[data-clubs-pause]');
    const get=options.fetch || global.fetch.bind(global);
    let clubs=[], locations={}, loaded=false, failed=false, controller, stopped=false, origin=null;
    let inViewport=!('IntersectionObserver' in global), userPaused=reduced.matches;
    const cleanups=[];
    function listen(target,type,callback) {target.addEventListener(type,callback);cleanups.push(()=>target.removeEventListener(type,callback));}
    function redraw() {
      if(stopped)return;
      root.hidden=!origin;
      if(controller){userPaused=controller.state().userPaused;controller.destroy();controller=null;}
      if(!origin){slidesRoot.innerHTML='';controls.hidden=true;return;}
      if(!loaded){status.textContent='Chargement des lieux à proximité…';return;}
      const rows=select(clubs,locations,origin);
      status.textContent=failed?'Le classement par proximité est momentanément indisponible. Utilise la recherche ci-dessous.':rows.length?`${rows.length} lieux les plus proches parmi les lieux localisés de l’annuaire. Distances approximatives à vol d’oiseau, depuis le centre des communes.`:'Aucun lieu localisé disponible. Utilise la recherche ci-dessous.';
      slidesRoot.innerHTML=rows.map((club,i)=>renderCard(club,i,rows.length)).join('');
      controls.hidden=rows.length<2;
      const slides=[...slidesRoot.querySelectorAll('.nearby-club-slide')];
      controller=global.SBCProductCarousel.createController({count:rows.length,paused:userPaused,onChange(state){
        slides.forEach((slide,i)=>{slide.hidden=i!==state.index;});counter.textContent=rows.length?`${state.index+1} / ${rows.length}`:'';
        pause.textContent=state.userPaused?'Lecture':'Pause';pause.setAttribute('aria-pressed',String(state.userPaused));
        pause.setAttribute('aria-label',state.userPaused?'Lancer le défilement des lieux':'Mettre en pause le défilement des lieux');
      }});
      controller.hold('document',doc.hidden);controller.hold('hover',root.matches(':hover'));controller.hold('focus',root.contains(doc.activeElement));controller.hold('viewport',!inViewport);
    }
    let loading;
    function load() {
      if(loading || loaded)return;
      const abort=new AbortController(), timeout=setTimeout(()=>abort.abort(),15000);
      loading=Promise.all(['./clubs.json','./club-locations.json'].map(url=>get(url,{signal:abort.signal}).then(response=>{if(!response.ok)throw Error('Unavailable');return response.json();})))
        .then(([listing,geo])=>{if(!Array.isArray(listing) || geo.schemaVersion!==1 || !geo.locations || typeof geo.locations!=='object')throw Error('Invalid listing');clubs=listing;locations=geo.locations;})
        .catch(()=>{failed=true;}).finally(()=>{clearTimeout(timeout);loaded=true;redraw();});
    }
    listen(root.querySelector('[data-clubs-previous]'),'click',()=>controller?.previous());
    listen(root.querySelector('[data-clubs-next]'),'click',()=>controller?.next());
    listen(pause,'click',()=>controller?.toggle());
    listen(root,'mouseenter',()=>controller?.hold('hover',true));listen(root,'mouseleave',()=>controller?.hold('hover',false));
    listen(root,'focusin',()=>controller?.hold('focus',true));listen(root,'focusout',event=>{if(!root.contains(event.relatedTarget))controller?.hold('focus',false);});
    listen(doc,'visibilitychange',()=>controller?.hold('document',doc.hidden));listen(reduced,'change',event=>{if(event.matches)controller?.pause();});
    if('IntersectionObserver' in global){const observer=new global.IntersectionObserver(entries=>{inViewport=entries[0].isIntersecting;controller?.hold('viewport',!inViewport);},{threshold:.15});observer.observe(root);cleanups.push(()=>observer.disconnect());}
    cleanups.push(service.subscribe(state=>{
      origin=state.status==='ready'?state.position:null;
      if(origin){if(failed){loaded=false;failed=false;loading=null;}load();}
      redraw();
    }));
    return {destroy(){stopped=true;controller?.destroy();cleanups.forEach(remove=>remove());}};
  }
  global.SBCNearbyClubs={mount,select,renderCard,locationKey};
})(typeof window==='undefined'?globalThis:window);
