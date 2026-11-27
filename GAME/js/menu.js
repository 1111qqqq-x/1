/**
 * menu.js — 主菜单交互：键鼠导航、音效、动作派发
 */

import { sfx } from './audio.js';

export class Menu {
  constructor(root, onAction) {
    this.root = root;
    this.onAction = onAction;
    this.items = [...root.querySelectorAll('.menu__item')];
    this.index = this._firstEnabled();

    this._onKey = this._onKey.bind(this);
    this._onHover = this._onHover.bind(this);
    this._onClick = this._onClick.bind(this);
  }

  mount() {
    this.root.addEventListener('click', this._onClick);
    this.root.addEventListener('pointerover', this._onHover);
    document.addEventListener('keydown', this._onKey);
    this._highlight(this.index, { silent: true });
    return this;
  }

  unmount() {
    this.root.removeEventListener('click', this._onClick);
    this.root.removeEventListener('pointerover', this._onHover);
    document.removeEventListener('keydown', this._onKey);
  }

  _enabled() {
    return this.items.filter((b) => !b.disabled);
  }

  _firstEnabled() {
    return this._enabled()[0] ?? null;
  }

  _highlight(el, { silent = false } = {}) {
    if (!el) return;
    this.items.forEach((b) => b.classList.toggle('is-active', b === el));
    this.current = el;
    if (!silent) sfx.hover();
  }

  _move(step) {
    const list = this._enabled();
    if (!list.length) return;
    const at = list.indexOf(this.current);
    const next = list[(at + step + list.length) % list.length];
    this._highlight(next);
    next.focus({ preventScroll: true });
  }

  _onKey(e) {
    // 打开面板时不抢方向键
    if (document.querySelector('dialog[open]')) return;

    switch (e.key) {
      case 'ArrowDown':
      case 's':
      case 'S':
        e.preventDefault();
        this._move(1);
        break;
      case 'ArrowUp':
      case 'w':
      case 'W':
        e.preventDefault();
        this._move(-1);
        break;
      case 'Enter':
      case ' ':
        if (document.activeElement === document.body || this.root.contains(document.activeElement)) {
          e.preventDefault();
          this._trigger(this.current);
        }
        break;
      default:
        // 数字键 1-9 直达
        if (/^[1-9]$/.test(e.key)) {
          const target = this._enabled()[Number(e.key) - 1];
          if (target) this._trigger(target);
        }
    }
  }

  _onHover(e) {
    const btn = e.target.closest('.menu__item');
    if (!btn || btn.disabled || btn === this.current) return;
    this._highlight(btn);
  }

  _onClick(e) {
    const btn = e.target.closest('.menu__item');
    if (!btn) return;
    this._trigger(btn);
  }

  _trigger(btn) {
    if (!btn) return;
    if (btn.disabled) { sfx.denied(); return; }
    sfx.select();
    this.onAction(btn.dataset.action, btn);
  }
}
