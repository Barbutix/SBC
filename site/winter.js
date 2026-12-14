(function () {
  'use strict';
  const key = 'sbc-winter-theme-v1';
  let enabled = true;
  try {enabled = localStorage.getItem(key) !== 'classic';} catch { /* The theme also works without storage. */ }
  function apply() {
    document.documentElement.classList.toggle('winter-theme',enabled);
    document.querySelectorAll('[data-season-toggle]').forEach(button=>{
      button.setAttribute('aria-pressed',String(enabled));
      button.setAttribute('aria-label',enabled?'Revenir au thème classique':'Activer le thème hiver et Noël');
      button.title=enabled?'Revenir au thème classique':'Activer le thème hiver et Noël';
    });
    const color=document.querySelector('meta[name="theme-color"]');
    if(color)color.content=enabled?'#071d32':'#0d1c2f';
  }
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    apply();
    document.querySelectorAll('[data-season-toggle]').forEach(button=>button.addEventListener('click',()=>{
      enabled=!enabled;
      try {localStorage.setItem(key,enabled?'winter':'classic');} catch {}
      apply();
    }));
  });
})();
