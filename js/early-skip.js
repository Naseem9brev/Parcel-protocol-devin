(function () {
  if (window.__EARLY_SKIP_BOUND__) return;
  window.__EARLY_SKIP_BOUND__ = true;
  window.__EARLY_SKIP_REQUESTED__ = false;
  window.__EARLY_START_REQUESTED__ = false;
  window.__SPACE_HELD__ = false;

  function triggerEarlySkip() {
    if (window.__GAME_BOOTED__) return;
    window.__EARLY_SKIP_REQUESTED__ = true;
    var cin = document.getElementById('cinematic-ui');
    var card = document.getElementById('delivery-card-ui');
    if (cin) cin.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    if (typeof window.__ON_EARLY_SKIP__ === 'function') window.__ON_EARLY_SKIP__();
  }

  function triggerEarlyStart() {
    if (window.__GAME_BOOTED__) return;
    window.__EARLY_SKIP_REQUESTED__ = true;
    window.__EARLY_START_REQUESTED__ = true;
    var cin = document.getElementById('cinematic-ui');
    var card = document.getElementById('delivery-card-ui');
    var startBtn = document.getElementById('btn-start-run');
    var loadWrap = document.getElementById('rooftop-load-wrap');
    var loadBar = document.getElementById('rooftop-load-bar');
    if (cin) cin.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    if (startBtn) startBtn.textContent = 'Loading rooftops...';
    if (loadWrap) loadWrap.classList.remove('hidden');
    if (loadBar) loadBar.style.width = '6%';
    if (typeof window.__ON_EARLY_SKIP__ === 'function') window.__ON_EARLY_SKIP__();
  }

  document.addEventListener('click', function (e) {
    if (window.__GAME_BOOTED__) return;
    var target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest('#btn-skip-cinematic')) {
      triggerEarlySkip();
    } else if (target.closest('#btn-start-run')) {
      triggerEarlyStart();
    }
  });
  window.addEventListener('keydown', function (e) {
    if (window.__GAME_BOOTED__) return;
    if (e.code === 'Space') {
      if (e.repeat || window.__SPACE_HELD__) {
        e.preventDefault();
        return;
      }
      window.__SPACE_HELD__ = true;
      e.preventDefault();
      if (window.__EARLY_SKIP_REQUESTED__) {
        triggerEarlyStart();
      } else {
        triggerEarlySkip();
      }
    } else if (e.code === 'Enter') {
      if (e.repeat) return;
      var focused = document.activeElement;
      if (
        focused &&
        focused.tagName === 'BUTTON' &&
        focused.id !== 'btn-skip-cinematic' &&
        focused.id !== 'btn-start-run' &&
        !focused.classList.contains('city-card')
      ) {
        return;
      }
      e.preventDefault();
      if (window.__EARLY_SKIP_REQUESTED__) {
        triggerEarlyStart();
      } else {
        triggerEarlySkip();
      }
    } else if (e.code === 'Escape') {
      if (e.repeat) return;
      e.preventDefault();
      triggerEarlySkip();
    }
  });
  window.addEventListener('keyup', function (e) {
    if (e.code === 'Space') window.__SPACE_HELD__ = false;
  });
  window.addEventListener('blur', function () {
    window.__SPACE_HELD__ = false;
  });
})();
