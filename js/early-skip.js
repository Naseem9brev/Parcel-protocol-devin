(function () {
  window.__EARLY_SKIP_REQUESTED__ = false;
  window.__EARLY_START_REQUESTED__ = false;

  function triggerEarlySkip() {
    if (window.__GAME_BOOTED__) return;
    window.__EARLY_SKIP_REQUESTED__ = true;
    var cin = document.getElementById('cinematic-ui');
    var card = document.getElementById('delivery-card-ui');
    if (cin) cin.classList.add('hidden');
    if (card) card.classList.remove('hidden');
  }

  function triggerEarlyStart() {
    if (window.__GAME_BOOTED__) return;
    window.__EARLY_SKIP_REQUESTED__ = true;
    window.__EARLY_START_REQUESTED__ = true;
    var cin = document.getElementById('cinematic-ui');
    var card = document.getElementById('delivery-card-ui');
    var startBtn = document.getElementById('btn-start-run');
    if (cin) cin.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    if (startBtn) startBtn.textContent = 'Loading rooftops...';
  }

  var btn = document.getElementById('btn-skip-cinematic');
  if (btn) {
    btn.addEventListener('click', triggerEarlySkip);
  }
  var startBtn = document.getElementById('btn-start-run');
  if (startBtn) {
    startBtn.addEventListener('click', triggerEarlyStart);
  }
  window.addEventListener('keydown', function (e) {
    if (window.__GAME_BOOTED__) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (window.__EARLY_SKIP_REQUESTED__) {
        triggerEarlyStart();
      } else {
        triggerEarlySkip();
      }
    } else if (e.code === 'Escape') {
      e.preventDefault();
      triggerEarlySkip();
    }
  });
})();
