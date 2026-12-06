export class InputController {
  constructor(canvas, touchActionBtn) {
    this.canvas = canvas;
    this.touchActionBtn = touchActionBtn;
    this.touchDropBtn = null;

    this.actionHeld = false;
    this.dropHeld = false;
    this.actionPressedQueue = false;
    this.dropPressedQueue = false;

    this.callbacks = {
      onAnyGesture: null,
      onStartOrRetry: null,
      onSkip: null,
      onPause: null,
      onMute: null,
      onDebugToggle: null,
      isPlaying: null
    };

    this._touchStartY = null;
    this._swipeHandled = false;
    this._activeTouches = new Map();

    this._bindKeyboard();
    this._bindTouchButtons();
    this._bindCanvasPointerAndTouch();
  }

  setCallbacks(cbs) {
    Object.assign(this.callbacks, cbs);
  }

  consumeActionPress() {
    const p = this.actionPressedQueue;
    this.actionPressedQueue = false;
    return p;
  }

  consumeDropPress() {
    const p = this.dropPressedQueue;
    this.dropPressedQueue = false;
    return p;
  }

  resetTransient() {
    this.actionHeld = false;
    this.dropHeld = false;
    this.actionPressedQueue = false;
    this.dropPressedQueue = false;
    this._activeTouches.clear();
    this._touchStartY = null;
    this._swipeHandled = false;
    this.touchActionBtn?.classList.remove('active');
    this.touchDropBtn?.classList.remove('active');
  }

  _pressAction() {
    if (!this.actionHeld) {
      this.actionPressedQueue = true;
    }
    this.actionHeld = true;
    this.callbacks.onAnyGesture?.();
  }

  _releaseAction() {
    this.actionHeld = false;
  }

  _pressDrop() {
    if (!this.dropHeld) {
      this.dropPressedQueue = true;
    }
    this.dropHeld = true;
    this.callbacks.onAnyGesture?.();
  }

  _releaseDrop() {
    this.dropHeld = false;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.callbacks.onAnyGesture?.();

      const focused = document.activeElement;
      if (
        e.code === 'Space' &&
        focused &&
        focused.tagName === 'BUTTON' &&
        focused.closest('#rotate-overlay:not(.hidden)')
      ) {
        return;
      }

      if (['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) {
        e.preventDefault();
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        const alreadyHeld = e.code === 'Space' && window.__SPACE_HELD__;
        if (e.code === 'Space') window.__SPACE_HELD__ = true;
        if (!e.repeat && !alreadyHeld) {
          if (e.code === 'Space') {
            if (this.callbacks.onSkip?.()) return;
            if (this.callbacks.onStartOrRetry?.()) return;
          }
          this._pressAction();
        }
        return;
      }

      if (e.code === 'Enter' && !e.repeat) {
        const focused = document.activeElement;
        const isSecondaryMenuBtn =
          focused &&
          focused.tagName === 'BUTTON' &&
          !focused.classList.contains('city-card') &&
          focused.id !== 'btn-start-run' &&
          focused.id !== 'btn-retry' &&
          focused.id !== 'btn-next-city';
        if (!isSecondaryMenuBtn) {
          if (this.callbacks.onSkip?.()) {
            e.preventDefault();
            return;
          }
          if (this.callbacks.onStartOrRetry?.()) {
            e.preventDefault();
            return;
          }
        }
      }

      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        if (!e.repeat) this._pressDrop();
        return;
      }

      if (e.code === 'Escape') {
        if (!e.repeat) {
          this.callbacks.onSkip?.();
          this.callbacks.onPause?.();
        }
        return;
      }

      if (e.code === 'KeyP' && !e.repeat) {
        this.callbacks.onPause?.();
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        this.callbacks.onMute?.();
        return;
      }

      if (e.code === 'KeyD' && !e.repeat) {
        this.callbacks.onDebugToggle?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        this._releaseAction();
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this._releaseDrop();
      }
    });

    window.addEventListener('blur', () => this.resetTransient());
  }

  _bindTouchButtons() {
    const bindBtn = (el, onDown, onUp) => {
      if (!el) return;
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._lastTouchTime = performance.now();
        el.classList.add('active');
        onDown();
      };
      const up = (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
      }, { passive: false });
    };

    bindBtn(this.touchActionBtn, () => this._pressAction(), () => this._releaseAction());
    bindBtn(this.touchDropBtn, () => this._pressDrop(), () => this._releaseDrop());
  }

  _isInteractiveTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('button, a, input, select, textarea, [role="button"], .overlay:not(.hidden)'));
  }

  _isActivePlay() {
    return typeof this.callbacks.isPlaying === 'function' ? Boolean(this.callbacks.isPlaying()) : true;
  }

  _bindCanvasPointerAndTouch() {
    if (!this.canvas) return;
    const shell = document.getElementById('app') || this.canvas;

    // Prevent browser double-tap zoom, pinch zoom, and long-press context menu
    shell.addEventListener('contextmenu', (e) => e.preventDefault());
    shell.addEventListener('dblclick', (e) => e.preventDefault());
    window.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    window.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

    // Desktop mouse click anywhere on gameplay surface = jump/context action
    // Ignore synthetic mousedown/mouseup emitted by mobile browsers after a touch tap
    this._lastTouchTime = -10000;
    shell.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (performance.now() - this._lastTouchTime < 650) return;
      if (this._isInteractiveTarget(e.target)) return;
      if (!this._isActivePlay()) return;
      this._pressAction();
    });
    window.addEventListener('mouseup', () => {
      if (performance.now() - this._lastTouchTime < 650) return;
      if (this.actionHeld) this._releaseAction();
    });

    // Full-screen touch tap/hold or swipe-down anywhere during active play
    shell.addEventListener('touchstart', (e) => {
      this._lastTouchTime = performance.now();
      this.callbacks.onAnyGesture?.();
      if (this._isInteractiveTarget(e.target)) return;
      if (!this._isActivePlay()) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        this._activeTouches.set(t.identifier, { startY: t.clientY, swipeHandled: false });
      }
      // Always queue a fresh jump press on every new finger tap (even if another thumb is still down)
      this.actionPressedQueue = true;
      this.actionHeld = true;
      this.touchActionBtn?.classList.add('active');
    }, { passive: false });

    shell.addEventListener('touchmove', (e) => {
      if (this._activeTouches.size === 0) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        const rec = this._activeTouches.get(t.identifier);
        if (!rec || rec.swipeHandled) continue;
        const dy = t.clientY - rec.startY;
        if (dy > 32) {
          rec.swipeHandled = true;
          this._releaseAction();
          this._pressDrop();
          window.setTimeout(() => this._releaseDrop(), 220);
        }
      }
    }, { passive: false });

    const onTouchEndOrCancel = (e) => {
      if (this._activeTouches.size === 0) return;
      for (const t of e.changedTouches) {
        this._activeTouches.delete(t.identifier);
      }
      if (this._activeTouches.size === 0) {
        this._releaseAction();
        this.touchActionBtn?.classList.remove('active');
      }
    };

    shell.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    shell.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
  }
}
