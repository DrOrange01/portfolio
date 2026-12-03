// SR / EN switch. Remembers the choice; first visit follows the browser language.
(function () {
  const root = document.documentElement;
  const btn = document.getElementById('lang');

  function apply(lang) {
    root.dataset.lang = lang;
    root.lang = lang;
    btn.textContent = lang === 'sr' ? 'EN' : 'SR';
    try { localStorage.setItem('lang', lang); } catch (e) {}
    document.dispatchEvent(new Event('langchange'));
  }

  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch (e) {}
  const fromUrl = new URLSearchParams(location.search).get('lang');
  const browser = (navigator.language || '').toLowerCase();
  const isSerbian = /^(sr|hr|bs|me|sh)/.test(browser);
  apply(fromUrl || saved || (isSerbian ? 'sr' : 'en'));

  btn.addEventListener('click', () => apply(root.dataset.lang === 'sr' ? 'en' : 'sr'));
})();
