/**
 * settings.js — 设置持久化 + 表单双向绑定
 */

import { CONFIG } from './config.js';
import * as audio from './audio.js';

const DEFAULTS = {
  bgm: CONFIG.audio.bgm,
  sfx: CONFIG.audio.sfx,
  motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  scanlines: true,
};

let state = { ...DEFAULTS };
const listeners = new Set();

function read() {
  try {
    const raw = localStorage.getItem(CONFIG.storageKey);
    if (raw) state = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* 存储不可用时静默使用默认值 */
  }
  return state;
}

function persist() {
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(state));
  } catch {
    /* 无痕模式等场景忽略 */
  }
}

function apply() {
  document.documentElement.classList.toggle('no-motion', !state.motion);
  const scan = document.querySelector('[data-fx="scanlines"]');
  if (scan) scan.hidden = !state.scanlines;

  audio.setBgmVolume(state.bgm);
  audio.setSfxVolume(state.sfx);

  for (const fn of listeners) fn(state);
}

export function init() {
  read();

  const el = {
    bgm: document.getElementById('vol-bgm'),
    sfx: document.getElementById('vol-sfx'),
    motion: document.getElementById('opt-motion'),
    scan: document.getElementById('opt-scan'),
    outBgm: document.getElementById('out-bgm'),
    outSfx: document.getElementById('out-sfx'),
  };

  const sync = () => {
    if (el.bgm) { el.bgm.value = Math.round(state.bgm * 100); el.outBgm.value = `${Math.round(state.bgm * 100)}%`; }
    if (el.sfx) { el.sfx.value = Math.round(state.sfx * 100); el.outSfx.value = `${Math.round(state.sfx * 100)}%`; }
    if (el.motion) el.motion.checked = state.motion;
    if (el.scan) el.scan.checked = state.scanlines;
  };

  el.bgm?.addEventListener('input', () => {
    state.bgm = Number(el.bgm.value) / 100;
    el.outBgm.value = `${el.bgm.value}%`;
    audio.setBgmVolume(state.bgm);
    persist();
  });

  el.sfx?.addEventListener('input', () => {
    state.sfx = Number(el.sfx.value) / 100;
    el.outSfx.value = `${el.sfx.value}%`;
    audio.setSfxVolume(state.sfx);
    persist();
  });

  el.motion?.addEventListener('change', () => {
    state.motion = el.motion.checked;
    apply();
    persist();
  });

  el.scan?.addEventListener('change', () => {
    state.scanlines = el.scan.checked;
    apply();
    persist();
  });

  document.getElementById('btn-reset')?.addEventListener('click', () => {
    state = { ...DEFAULTS };
    sync();
    apply();
    persist();
  });

  sync();
  apply();
  return state;
}

export function get() { return { ...state }; }

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
