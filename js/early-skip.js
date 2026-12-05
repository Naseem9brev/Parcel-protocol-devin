(function () {
  window.__EARLY_SKIP_REQUESTED__ = false;

  function triggerEarlySkip() {
    if (window.__GAME_BOOTED__) return;
    window.__EARLY_SKIP_REQUESTED__ = true;
    var cin = document.getElementById('cinematic-ui');
    var card = document.getElementById('delivery-card-ui');
    if (cin) cin.classList.add('hidden');
    if (card) card.classList.remove('hidden');
  }

  var btn = document.getElementById('btn-skip-cinematic');
  if (btn) {
    btn.addEventListener('click', triggerEarlySkip);
  }
  window.addEventListener('keydown', function (e) {
    if (window.__GAME_BOOTED__) return;
    if (e.code === 'Space' || e.code === 'Escape') {
      e.preventDefault();
      triggerEarlySkip();
    }
  });
})();
