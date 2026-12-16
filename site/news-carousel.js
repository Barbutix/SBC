(function(global){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const INTERVAL=1800000;
  const stamp=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(value)):'';
  const checked=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'';
  function safeURL(value,base,external=false){
    try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&(external||url.hostname.replace(/^www\./,'')===new URL(base).hostname.replace(/^www\./,''))?url.href:null;}catch{return null;}
  }
  function validate(data,sources){
    if(data?.schema!==1||!Array.isArray(data.sources)||!Number.isFinite(Date.parse(data.generatedAt)))throw Error('Invalid news');
    return sources.map(source=>{
      const row=data.sources.find(s=>s.id===source.id);
      if(!row||!Array.isArray(row.items)||row.items.length>10)throw Error('Invalid source');
      const seen=new Set();
      const items=row.items.filter(item=>{
        if(typeof item?.title!=='string'||!item.title.trim()||!safeURL(item.url,source.url)||seen.has(item.url))return false;
        seen.add(item.url);return true;
      }).map(item=>({...item,image:safeURL(item.image,source.url,true)}));
      return {...source,items,updatedAt:row.updatedAt,error:!!row.error};
    });
  }
  function matches(source,filter,formats){return(source.format==='Média'||formats.includes(source.format))&&(filter==='Tout'||source.format===filter);}
  function mount(root,sources,status){
    const reduced=global.matchMedia('(prefers-reduced-motion: reduce)');
    let rows=sources.map(s=>({...s,items:[],loading:true})),filter='Tout',formats=['Acier','Soft-tip'],controllers=new Map(),cleanups=[],pending=null;
    let renderedRows=rows;
    let loading=false,attempted=-Infinity,offline=false,timer,stopped=false;
    function listen(target,name,fn){target.addEventListener(name,fn);cleanups.push(()=>target.removeEventListener(name,fn));}
    function report(){
      status.textContent=offline?'Actualisation indisponible : les derniers relevés disponibles sont conservés.':rows.some(s=>s.loading)?'Chargement des publications…':`${rows.reduce((n,s)=>n+s.items.length,0)} publications et pages de résultats · ${rows.filter(s=>s.items.length).length} sources disponibles sur ${sources.length}.`;
    }
    function applyFilters(){
      let visible=0;
      root.querySelectorAll('[data-news-source]').forEach(card=>{const show=matches(rows.find(s=>s.id===card.dataset.newsSource),filter,formats);card.hidden=!show;controllers.get(card.dataset.newsSource)?.hold('filter',!show);if(show)visible++;});
      root.querySelector('.news-no-results').hidden=visible>0;
    }
    function render(){
      const saved=new Map([...controllers].map(([id,c])=>[id,{...c.state(),url:renderedRows.find(s=>s.id===id)?.items[c.state().index]?.url}]));
      cleanups.forEach(fn=>fn());cleanups=[];controllers.forEach(c=>c.destroy());controllers=new Map();
      root.innerHTML=rows.map(source=>`<section class="news-carousel" data-news-source="${esc(source.id)}" role="region" aria-roledescription="carrousel" aria-labelledby="news-source-${esc(source.id)}">
        <header class="news-carousel-heading"><div><span class="news-source-kind">${esc(source.format)} · ${source.items.length} publication${source.items.length===1?'':'s'}</span><h3 id="news-source-${esc(source.id)}">${esc(source.name)}</h3></div><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer" aria-label="Visiter ${esc(source.name)}">Source ↗</a></header>
        <div class="news-slides" aria-live="off">${source.items.length?source.items.map((item,index)=>`<article class="news-slide" role="group" aria-roledescription="diapositive" aria-label="${index+1} sur ${source.items.length}" ${index?'hidden':''}><a class="news-image" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="Lire ${esc(item.title)}"><span aria-hidden="true">◎<small>${esc(source.name)}</small></span>${item.image?`<img src="${esc(item.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</a><div class="news-content"><p class="news-date">${esc(item.kind||'Actualité')}${stamp(item.publishedAt)?' · '+esc(stamp(item.publishedAt)):''}${item.titleOrigin==='url'?' · Intitulé abrégé du lien':''}</p><h4><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></h4><a class="news-read" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${item.kind==='Résultats & calendriers'?'Consulter':'Lire la publication'} ↗</a></div></article>`).join(''):`<p class="news-empty">${source.loading?'Chargement des publications…':'Aucune publication récupérable sur ce relevé. Retrouve les informations directement chez la source.'}</p>`}</div>
        <p class="news-checked">${source.error?'Collecte indisponible · ':''}${checked(source.updatedAt)?'Relevé du '+esc(checked(source.updatedAt)):source.loading?'Connexion aux sources…':'Consultation directe disponible'}</p>
        <div class="carousel-controls news-controls" ${source.items.length<2?'hidden':''}><button type="button" data-news-action="previous" aria-label="Publication précédente chez ${esc(source.name)}">←</button><button type="button" data-news-action="pause" aria-pressed="false">Pause</button><span class="news-counter" aria-label="Publication affichée"></span><button type="button" data-news-action="next" aria-label="Publication suivante chez ${esc(source.name)}">→</button></div>
      </section>`).join('')+'<p class="news-no-results no-results" hidden>Aucune source dans cette sélection.</p>';
      root.querySelectorAll('[data-news-source]').forEach(card=>{
        const source=rows.find(s=>s.id===card.dataset.newsSource),slides=[...card.querySelectorAll('.news-slide')],pause=card.querySelector('[data-news-action="pause"]');
        const previous=saved.get(source.id);
        const controller=global.SBCProductCarousel.createController({count:slides.length,paused:previous?.userPaused??reduced.matches,initialIndex:Math.max(0,source.items.findIndex(i=>i.url===previous?.url)),onChange({index,userPaused}){
          slides.forEach((s,i)=>s.hidden=i!==index);card.querySelector('.news-counter').textContent=`${slides.length?index+1:0} / ${slides.length}`;
          pause.textContent=userPaused?'Lecture':'Pause';pause.setAttribute('aria-pressed',String(userPaused));pause.setAttribute('aria-label',`${userPaused?'Lancer':'Mettre en pause'} le défilement chez ${source.name}`);
        }});
        controllers.set(source.id,controller);
        listen(card.querySelector('[data-news-action="previous"]'),'click',controller.previous);listen(card.querySelector('[data-news-action="next"]'),'click',controller.next);listen(pause,'click',controller.toggle);
        listen(card,'mouseenter',()=>controller.hold('hover',true));listen(card,'mouseleave',()=>controller.hold('hover',false));
        listen(card,'focusin',()=>controller.hold('focus',true));listen(card,'focusout',e=>{if(!card.contains(e.relatedTarget))controller.hold('focus',false);});
        listen(card,'click',e=>{if(e.target.closest('a'))controller.pause();});
        listen(card,'keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();e.key==='ArrowRight'?controller.next():controller.previous();}});
        card.querySelectorAll('img').forEach(img=>listen(img,'error',()=>{img.hidden=true;}));
        if(card.matches(':hover'))controller.hold('hover',true);
        controller.hold('document',document.hidden);
        if('IntersectionObserver' in global){controller.hold('viewport',true);const observer=new IntersectionObserver(entries=>controller.hold('viewport',!entries[0].isIntersecting));observer.observe(card);cleanups.push(()=>observer.disconnect());}
      });
      renderedRows=rows;applyFilters();report();
    }
    function applyPending(){if(pending&&!root.contains(document.activeElement)&&!root.matches(':hover')){rows=pending;pending=null;render();}}
    async function refresh(){
      if(stopped||loading||document.hidden)return;
      loading=true;attempted=Date.now();
      try{const response=await fetch('./news.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Unavailable');const next=validate(await response.json(),sources);offline=false;
        if(root.contains(document.activeElement)||root.matches(':hover'))pending=next;else{rows=next;render();}
      }catch{offline=true;rows=rows.map(s=>({...s,loading:false}));if(!root.contains(document.activeElement))render();}finally{loading=false;report();}
    }
    const visibility=()=>{controllers.forEach(c=>c.hold('document',document.hidden));if(!document.hidden&&Date.now()-attempted>=INTERVAL)refresh();};
    const motion=()=>{if(reduced.matches)controllers.forEach(c=>c.pause());};
    const pagehide=()=>{clearInterval(timer);controllers.forEach(c=>c.hold('page',true));};
    const pageshow=e=>{if(e.persisted){controllers.forEach(c=>c.hold('page',false));timer=setInterval(refresh,INTERVAL);visibility();}};
    const focusPending=()=>queueMicrotask(applyPending);
    root.addEventListener('focusout',focusPending);root.addEventListener('mouseleave',applyPending);document.addEventListener('visibilitychange',visibility);reduced.addEventListener('change',motion);global.addEventListener('pagehide',pagehide);global.addEventListener('pageshow',pageshow);
    render();refresh();timer=setInterval(refresh,INTERVAL);
    return{setFilters(nextFilter,nextFormats){filter=nextFilter;formats=nextFormats;applyFilters();},refresh,destroy(){stopped=true;clearInterval(timer);cleanups.forEach(fn=>fn());controllers.forEach(c=>c.destroy());root.removeEventListener('focusout',focusPending);root.removeEventListener('mouseleave',applyPending);document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',motion);global.removeEventListener('pagehide',pagehide);global.removeEventListener('pageshow',pageshow);}};
  }
  global.SBCNewsCarousel={mount,validate,matches};
})(typeof window==='undefined'?globalThis:window);
