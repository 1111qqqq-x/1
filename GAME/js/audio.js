/**
 * audio.js — 纯合成音频（无需任何音频素材）
 *  - sfx: 悬停 / 确认 / 返回 / 错误
 *  - bgm: 低频环境 drone（可关闭）
 * 浏览器策略要求首次用户手势后才能启动 AudioContext，这里做了懒加载。
 */

import { CONFIG } from './config.js';

let ctx = null;
let masterGain = null;
let bgmGain = null;
let bgmNodes = [];
let started = false;

const levels = { bgm: CONFIG.audio.bgm, sfx: CONFIG.audio.sfx };

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;

  ctx = new AC();
  masterGain = ctx.createGain();
  masterGain.gain.value = 0.9;
  masterGain.connect(ctx.destination);

  bgmGain = ctx.createGain();
  bgmGain.gain.value = 0;
  bgmGain.connect(masterGain);

  return ctx;
}

/** 首次交互时调用 */
export function unlock() {
  ensureContext();
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function blip({ freq = 440, type = 'sine', dur = 0.12, gain = 0.12, slide = 0, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);

  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain * levels.sfx, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(g).connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  hover() { blip({ freq: 620, type: 'triangle', dur: 0.06, gain: 0.05, slide: 120 }); },
  select() {
    blip({ freq: 520, type: 'square', dur: 0.1, gain: 0.07 });
    blip({ freq: 880, type: 'sine', dur: 0.22, gain: 0.09, delay: 0.05 });
  },
  back() { blip({ freq: 320, type: 'sine', dur: 0.14, gain: 0.07, slide: -120 }); },
  denied() { blip({ freq: 180, type: 'sawtooth', dur: 0.18, gain: 0.06, slide: -60 }); },
};

export function startBgm() {
  if (!ensureContext() || started) return;
  started = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  filter.Q.value = 3;
  filter.connect(bgmGain);

  // 两个略微失谐的低频振荡器 + 缓慢 LFO，做漂浮感
  [55, 82.5, 110].forEach((f, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 2 ? 'triangle' : 'sine';
    osc.frequency.value = f;
    osc.detune.value = i * 6 - 6;

    const g = ctx.createGain();
    g.gain.value = i === 2 ? 0.06 : 0.12;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06 + i * 0.017;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(g.gain);

    osc.connect(g).connect(filter);
    osc.start();
    lfo.start();

    bgmNodes.push(osc, lfo);
  });

  setBgmVolume(levels.bgm);
}

export function setBgmVolume(v) {
  levels.bgm = v;
  if (!bgmGain) return;
  bgmGain.gain.setTargetAtTime(v * 0.35, ctx.currentTime, 0.4);
}

export function setSfxVolume(v) {
  levels.sfx = v;
}

export function getLevels() {
  return { ...levels };
}

export function suspend() {
  if (ctx && ctx.state === 'running') ctx.suspend();
}

export function resume() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}
