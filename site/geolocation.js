(function (global) {
  'use strict';
  const DEFAULT_ORIGIN = Object.freeze({latitude:47.7329, longitude:2.2885});
  const KEY = 'sbc-geolocation-enabled-v1';
  function valid(point) {
    return !!point && typeof point.latitude === 'number' && typeof point.longitude === 'number' &&
      Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude)<=90 && Math.abs(point.longitude)<=180;
  }
  function distance(origin, point) {
    if (!valid(origin) || !valid(point)) return Infinity;
    const rad = Math.PI/180;
    const a = Math.sin((point.latitude-origin.latitude)*rad/2)**2 + Math.cos(origin.latitude*rad)*Math.cos(point.latitude*rad)*Math.sin((point.longitude-origin.longitude)*rad/2)**2;
    return 2*6371.0088*Math.asin(Math.sqrt(Math.min(1,a)));
  }
  function create(options = {}) {
    const nav = options.navigator || global.navigator || {};
    const secure = options.secure ?? global.isSecureContext;
    let storage;
    try {storage = options.storage || global.localStorage;} catch {}
    let state = {status:'idle', position:null}, generation = 0, permission, destroyed = false;
    const listeners = new Set();
    const snapshot = () => ({...state, position:state.position ? {...state.position} : null});
    function publish(status, position = null) {
      state = {status, position};
      for (const listener of listeners) listener(snapshot());
    }
    function remember(value) {try {if(value)storage?.setItem(KEY,'1');else storage?.removeItem(KEY);}catch{}}
    function disable(status = 'idle') {generation++;remember(false);publish(status);}
    function request() {
      if (destroyed || state.status === 'loading') return;
      if (!secure || !nav.geolocation) {publish('unsupported');return;}
      const current = ++generation;
      publish('loading');
      const fail = error => {
        if (destroyed || current !== generation) return;
        const status = error?.code === 1 ? 'denied' : error?.code === 3 ? 'timeout' : 'unavailable';
        if (status === 'denied') remember(false);
        publish(status);
      };
      try {
        nav.geolocation.getCurrentPosition(result => {
          if (destroyed || current !== generation) return;
          if (!valid(result?.coords)) {fail({});return;}
          // Coordinates live only in memory. All distance calculations stay on this device.
          remember(true);
          publish('ready',{latitude:result.coords.latitude,longitude:result.coords.longitude});
        },fail,{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
      } catch {fail({});}
    }
    async function init() {
      if (!secure || !nav.geolocation) {publish('unsupported');return;}
      if (!nav.permissions?.query) return;
      const before = generation;
      try {
        permission = await nav.permissions.query({name:'geolocation'});
        if (destroyed) return;
        permission.onchange = () => {if(permission.state !== 'granted')disable(permission.state === 'denied'?'denied':'idle');};
        // A saved preference never substitutes for the browser's permission.
        if (before === generation && permission.state === 'granted' && storage?.getItem(KEY) === '1') request();
        else if (before === generation && permission.state === 'denied') disable('denied');
      } catch { /* Explicit activation still works without the Permissions API. */ }
    }
    return {snapshot,request,disable,init,
      subscribe(listener) {listeners.add(listener);listener(snapshot());return ()=>listeners.delete(listener);},
      destroy() {destroyed=true;generation++;listeners.clear();if(permission)permission.onchange=null;}};
  }
  function mount(root, service) {
    const activate = root.querySelector('[data-location-activate]');
    const reset = root.querySelector('[data-location-reset]');
    const status = root.querySelector('[data-location-status]');
    const messages = {
      idle:'Active ta position pour retrouver les tournois et jusqu’à 10 lieux où jouer près de toi.',
      loading:'Recherche de ta position…',
      ready:'Position active pour les tournois et les lieux où jouer. Distances calculées sur ton appareil.',
      denied:'Localisation refusée. Tu peux modifier l’autorisation dans ton navigateur ou utiliser les recherches manuelles.',
      timeout:'La localisation prend trop de temps. Réessaie ou utilise les recherches manuelles.',
      unavailable:'Position indisponible. Réessaie ou utilise les recherches manuelles.',
      unsupported:'La localisation nécessite un navigateur compatible et une connexion HTTPS. Les recherches manuelles restent accessibles.'
    };
    activate.addEventListener('click',()=>service.request());
    reset.addEventListener('click',()=>service.disable());
    return service.subscribe(state=>{
      status.textContent=messages[state.status];
      activate.disabled=['loading','unsupported'].includes(state.status);
      activate.textContent=state.status==='ready'?'Actualiser ma position':'Utiliser ma position';
      reset.hidden=!['loading','ready'].includes(state.status);
    });
  }
  global.SBCGeolocation={create,mount,valid,distance,DEFAULT_ORIGIN};
})(typeof window==='undefined'?globalThis:window);
