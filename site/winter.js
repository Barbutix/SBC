(function () {
  'use strict';
  const key = 'sbc-christmas-decorations-v1';
  let enabled = true;
  try {enabled = localStorage.getItem(key) !== 'classic';} catch { /* The theme also works without storage. */ }
  function apply() {
    document.documentElement.classList.toggle('winter-theme',enabled);
    document.querySelectorAll('[data-season-toggle]').forEach(button=>{
      button.setAttribute('aria-pressed',String(enabled));
      button.setAttribute('aria-label',enabled?'Masquer les décorations de Noël':'Afficher les décorations de Noël');
      button.title=enabled?'Masquer les décorations de Noël':'Afficher les décorations de Noël';
    });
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
