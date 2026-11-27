/**
 * main.js — 入口：启动流程、模块装配、菜单动作
 */

import { CONFIG } from './config.js';
import { Starfield } from './background.js';
import { Menu } from './menu.js';
import * as audio from './audio.js';
import * as settings from './settings.js';
import * as Save from './save.js';
import * as saveUI from './save-ui.js';

const $ = (sel) => document.querySelector(sel);

/* ---------------- 轻提示 ---------------- */
let toastTimer = 0;
let toastHideTimer = 0;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;

  // popover 让它进入顶层，能浮在已打开的 <dialog> 之上
  try {
    if (el.showPopover && !el.matches(':popover-open')) el.showPopover();
  } catch { /* 不支持时降级为普通定位 */ }

  clearTimeout(toastHideTimer);
  requestAnimationFrame(() => el.classList.add('is-visible'));

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
    toastHideTimer = setTimeout(() => {
      try { if (el.matches(':popover-open')) el.hidePopover(); } catch { /* ignore */ }
    }, 240);
  }, ms);
}

/* ---------------- 启动加载 ---------------- */
function runBoot() {
  const boot = $('#boot');
  const fill = $('#boot-fill');
  const pct = $('#boot-pct');
  const label = $('#boot-label');
  const { durationMs, steps } = CONFIG.boot;

  return new Promise((resolve) => {
    const t0 = performance.now();
    let stepIdx = 0;

    const tick = (now) => {
      const p = Math.min(1, (now - t0) / durationMs);
      // 前 90% 匀速，最后 10% 收尾，避免生硬
      const eased = p < 0.9 ? p : 0.9 + (p - 0.9) * 0.9;
      fill.style.width = `${(eased * 100).toFixed(1)}%`;
      pct.textContent = String(Math.round(eased * 100));

      const nextStep = Math.min(steps.length - 1, Math.floor(p * steps.length));
      if (nextStep !== stepIdx) {
        stepIdx = nextStep;
        label.textContent = steps[stepIdx];
      }

      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        fill.style.width = '100%';
        pct.textContent = '100';
        label.textContent = steps[steps.length - 1];
        setTimeout(() => {
          boot.classList.add('is-done');
          $('#screen')?.classList.add('is-ready');
          resolve();
        }, 260);
      }
    };

    requestAnimationFrame(tick);
  });
}

/* ---------------- 面板 ---------------- */
function openDialog(id) {
  const dlg = document.getElementById(id);
  if (!dlg) return;
  dlg.showModal();
  dlg.addEventListener('close', () => audio.sfx.back(), { once: true });
}

/* ---------------- 进入游戏过渡 ---------------- */
function launchGame({ slot, message }) {
  const screen = $('#screen');
  screen.style.transition = 'opacity 420ms ease, filter 420ms ease';
  screen.style.opacity = '0';
  screen.style.filter = 'blur(6px)';

  setTimeout(() => {
    toast(message, 3200);
    screen.style.opacity = '1';
    screen.style.filter = 'none';
    syncSaveState();
    if (slot != null) saveUI.render();
  }, 460);
}

/* ---------------- 存档状态 ---------------- */
function syncSaveState() {
  const btn = document.querySelector('[data-action="continue"]');
  const label = $('#save-state');
  const saved = Save.hasAny();
  if (btn) btn.disabled = !saved;
  if (label) label.textContent = saved ? `${Save.count()}/${Save.SLOT_COUNT}` : 'EMPTY';
}

/** 开始新游戏：写入第一个空槽，满则覆盖最旧的一格 */
function startNewGame() {
  let index = Save.firstEmpty();
  let overwrite = false;

  if (index < 0) {
    const slots = Save.list();
    index = slots
      .map((s, i) => ({ i, t: s?.updatedAt ?? 0 }))
      .sort((a, b) => a.t - b.t)[0].i;
    overwrite = true;
  }

  const playtime = Save.formatDuration(Math.floor(Math.random() * 600) + 30);
  const save = Save.create(index, { playtime });
  if (!save) { toast('存档写入失败，浏览器存储不可用'); return; }

  launchGame({
    slot: index,
    message: overwrite
      ? `SLOT ${String(index + 1).padStart(2, '0')} 已满，覆盖旧存档并进入`
      : `已创建 SLOT ${String(index + 1).padStart(2, '0')}`,
  });
}

function continueGame() {
  const latest = Save.latest();
  if (!latest) { toast('没有可读取的存档'); return; }
  launchGame({
    slot: latest.index,
    message: `读取 SLOT ${String(latest.index + 1).padStart(2, '0')} · ${latest.save.chapter}`,
  });
}

function loadSlot(index) {
  const save = Save.get(index);
  if (!save) { toast('该存档位是空的'); return; }
  launchGame({
    slot: index,
    message: `读取 SLOT ${String(index + 1).padStart(2, '0')} · ${save.chapter}`,
  });
}

/* ---------------- 动作派发 ---------------- */
function handleAction(action) {
  switch (CONFIG.actions[action]) {
    case 'new-game':
      startNewGame();
      break;
    case 'load-game':
      continueGame();
      break;
    case 'open-saves':
      saveUI.render();
      openDialog('dlg-saves');
      break;
    case 'open-settings':
      openDialog('dlg-settings');
      break;
    case 'open-credits':
      openDialog('dlg-credits');
      break;
    case 'quit':
      if (window.opener || window.history.length <= 1) window.close();
      toast('网页版无法自行关闭，请关闭当前标签页', 3000);
      break;
    default:
      toast('未绑定的动作：' + action);
  }
}

/* ---------------- 底栏 ---------------- */
function startClock() {
  const el = $('#clock');
  const fmt = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const tick = () => { el.textContent = fmt.format(new Date()); };
  tick();
  setInterval(tick, 1000);
}

/* ---------------- 装配 ---------------- */
async function main() {
  const state = settings.init();

  $('#ver').textContent = CONFIG.version;
  $('#build-id').textContent = CONFIG.build;

  saveUI.init({ onToast: toast, onLoad: loadSlot, onChange: syncSaveState });
  syncSaveState();

  const bg = new Starfield($('#bg'), {
    motion: state.motion,
    onFps: (fps) => { const el = $('#fps'); if (el) el.textContent = String(fps); },
  });
  bg.start();

  settings.onChange((s) => bg.setMotion(s.motion));

  // 任何首次手势后解锁音频
  const unlock = () => {
    audio.unlock();
    audio.startBgm();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  new Menu($('#menu-list'), (action) => handleAction(action)).mount();

  document.querySelectorAll('dialog').forEach((dlg) => {
    // 点击遮罩关闭
    dlg.addEventListener('click', (e) => {
      const rect = dlg.getBoundingClientRect();
      const outside = e.clientX < rect.left || e.clientX > rect.right
        || e.clientY < rect.top || e.clientY > rect.bottom;
      if (outside) dlg.close();
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else audio.resume();
  });

  startClock();
  await runBoot();

  // 首屏就绪后把焦点交给菜单，键盘可直接操作
  document.querySelector('.menu__item.is-active')?.focus({ preventScroll: true });
}

main();
