/**
 * save-ui.js — 存档面板渲染与交互
 */

import * as Save from './save.js';
import { sfx } from './audio.js';

let listEl = null;
let noteEl = null;
let hooks = { onToast: () => {}, onLoad: () => {}, onChange: () => {} };
const pendingDelete = new Map(); // index -> timeoutId

function slotTemplate(index, save) {
  const no = String(index + 1).padStart(2, '0');
  const empty = !save;

  const actions = empty
    ? `<button class="btn btn--ghost btn--sm" data-act="create">新建存档</button>`
    : pendingDelete.has(index)
      ? `<button class="btn btn--danger btn--sm" data-act="confirm">确认删除</button>
         <button class="btn btn--ghost btn--sm" data-act="cancel">取消</button>`
      : `<button class="btn btn--primary btn--sm" data-act="load">载入</button>
         <button class="btn btn--ghost btn--sm" data-act="overwrite">覆盖</button>
         <button class="btn btn--danger btn--sm" data-act="delete">删除</button>`;

  return `
    <article class="slot${empty ? ' is-empty' : ''}" data-slot="${index}">
      <div class="slot__head">
        <span class="slot__no">SLOT ${no}</span>
        <span class="slot__badge">${empty ? 'EMPTY' : 'READY'}</span>
      </div>
      <p class="slot__title">${empty ? '空存档位' : escapeHtml(save.name)}</p>
      <dl class="slot__meta">
        <div><dt>章节</dt><dd>${empty ? '--' : escapeHtml(save.chapter)}</dd></div>
        <div><dt>时长</dt><dd>${empty ? '--' : save.playtime}</dd></div>
        <div><dt>更新</dt><dd>${empty ? '--' : Save.formatTime(save.updatedAt)}</dd></div>
      </dl>
      <div class="slot__actions">${actions}</div>
    </article>`;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function render() {
  if (!listEl) return;
  const slots = Save.list();
  listEl.innerHTML = slots.map((s, i) => slotTemplate(i, s)).join('');

  const total = Save.count();
  if (noteEl) {
    noteEl.textContent = total
      ? `已占用 ${total} / ${Save.SLOT_COUNT} 个存档位 · 存档保存在本机浏览器`
      : '暂无存档 · 存档保存在本机浏览器，清理站点数据会一并删除';
  }

  const clearBtn = document.getElementById('btn-clear-all');
  if (clearBtn) clearBtn.disabled = total === 0;

  hooks.onChange();
}

function scheduleDelete(index) {
  clearTimeout(pendingDelete.get(index));
  pendingDelete.set(index, setTimeout(() => {
    pendingDelete.delete(index);
    render();
  }, 4000));
}

function handleAction(act, index) {
  switch (act) {
    case 'create': {
      const progress = Math.floor(Math.random() * 1800) + 60;
      const ok = Save.create(index, { playtime: Save.formatDuration(progress) });
      if (!ok) { hooks.onToast('存档写入失败，浏览器存储不可用'); sfx.denied(); return; }
      sfx.select();
      hooks.onToast(`已写入 SLOT ${String(index + 1).padStart(2, '0')}`);
      break;
    }
    case 'overwrite': {
      const progress = Math.floor(Math.random() * 3600) + 120;
      Save.create(index, { playtime: Save.formatDuration(progress) });
      sfx.select();
      hooks.onToast(`已覆盖 SLOT ${String(index + 1).padStart(2, '0')}`);
      break;
    }
    case 'load':
      sfx.select();
      document.getElementById('dlg-saves')?.close();
      hooks.onLoad(index);
      return;
    case 'delete':
      clearTimeout(pendingDelete.get(index));
      pendingDelete.set(index, 0);
      render();
      return;
    case 'confirm':
      Save.remove(index);
      clearTimeout(pendingDelete.get(index));
      pendingDelete.delete(index);
      sfx.back();
      hooks.onToast(`已删除 SLOT ${String(index + 1).padStart(2, '0')}`);
      break;
    case 'cancel':
      clearTimeout(pendingDelete.get(index));
      pendingDelete.delete(index);
      sfx.back();
      break;
  }
  render();
}

export function init(options = {}) {
  hooks = { ...hooks, ...options };
  listEl = document.getElementById('slot-list');
  noteEl = document.getElementById('slot-note');

  listEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const index = Number(btn.closest('.slot')?.dataset.slot ?? -1);
    if (index < 0) return;
    handleAction(btn.dataset.act, index);
    if (btn.dataset.act === 'delete') scheduleDelete(index);
  });

  document.getElementById('btn-clear-all')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.armed === '1') {
      Save.clearAll();
      pendingDelete.clear();
      btn.dataset.armed = '';
      btn.textContent = '全部删除';
      sfx.back();
      hooks.onToast('已清空全部存档');
      render();
      return;
    }
    btn.dataset.armed = '1';
    btn.textContent = '再点一次确认';
    sfx.hover();
    setTimeout(() => {
      if (btn.dataset.armed === '1') {
        btn.dataset.armed = '';
        btn.textContent = '全部删除';
      }
    }, 4000);
  });

  document.getElementById('dlg-saves')?.addEventListener('close', () => {
    pendingDelete.forEach((t) => clearTimeout(t));
    pendingDelete.clear();
  });

  render();
  return { render };
}
