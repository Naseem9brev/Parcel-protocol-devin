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
      onDebugToggle: null
    };

    this._touchStartY = null;
    this._swipeHandled = false;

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
      if (['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) {
        e.preventDefault();
      }
      this.callbacks.onAnyGesture?.();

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
    };

    bindBtn(this.touchActionBtn, () => this._pressAction(), () => this._releaseAction());
    bindBtn(this.touchDropBtn, () => this._pressDrop(), () => this._releaseDrop());
  }

  _bindCanvasPointerAndTouch() {
    if (!this.canvas) return;

    // Desktop mouse click on canvas = jump/context action
    // Ignore synthetic mousedown/mouseup emitted by mobile browsers after a touch tap
    this._lastTouchTime = -10000;
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (performance.now() - this._lastTouchTime < 650) return;
      this._pressAction();
    });
    window.addEventListener('mouseup', () => {
      if (performance.now() - this._lastTouchTime < 650) return;
      if (this.actionHeld) this._releaseAction();
    });

    // Touch tap/hold or swipe-down anywhere on canvas
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 0) return;
      this._lastTouchTime = performance.now();
      this._touchStartY = e.touches[0].clientY;
      this._swipeHandled = false;
      this._pressAction();
    }, { passive: true });

    this.canvas.addEventListener('touchmove', (e) => {
      if (this._touchStartY === null || this._swipeHandled || e.touches.length === 0) return;
      const dy = e.touches[0].clientY - this._touchStartY;
      if (dy > 32) {
        this._swipeHandled = true;
        this._releaseAction();
        this._pressDrop();
        window.setTimeout(() => this._releaseDrop(), 220);
      }
    }, { passive: true });

    this.canvas.addEventListener('touchend', () => {
      this._releaseAction();
      this._touchStartY = null;
      this._swipeHandled = false;
    }, { passive: true });
  }
}
