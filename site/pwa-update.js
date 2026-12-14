(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const registration = navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
  let lastCheck = -Infinity, checking = false;
  async function check() {
    if (document.hidden || checking || Date.now()-lastCheck<60000) return;
    checking=true;lastCheck=Date.now();
    try {await (await registration).update();} catch { /* Continue with the offline version. */ }
    finally {checking=false;}
  }
  registration.then(check).catch(()=>{});
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pageshow',check);
  window.addEventListener('online',check);
})();
