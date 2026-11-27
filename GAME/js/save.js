/**
 * save.js — 存档管理（localStorage 三槽位）
 * 数据形状：
 *   { slots: [ null | Save, ... ] }
 *   Save = { name, chapter, playtime, updatedAt }
 */

const KEY = 'nebula.saves.v2';
export const SLOT_COUNT = 3;

function blank() {
  return { slots: Array.from({ length: SLOT_COUNT }, () => null) };
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const data = JSON.parse(raw);
    const slots = Array.isArray(data?.slots) ? data.slots.slice(0, SLOT_COUNT) : [];
    while (slots.length < SLOT_COUNT) slots.push(null);
    return { slots };
  } catch {
    return blank();
  }
}

function write(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function list() {
  return read().slots;
}

export function get(index) {
  return read().slots[index] ?? null;
}

export function count() {
  return read().slots.filter(Boolean).length;
}

export function hasAny() {
  return count() > 0;
}

/** 最近更新的一条 */
export function latest() {
  const slots = read().slots;
  let best = null;
  let bestIdx = -1;
  slots.forEach((s, i) => {
    if (s && (!best || s.updatedAt > best.updatedAt)) { best = s; bestIdx = i; }
  });
  return best ? { index: bestIdx, save: best } : null;
}

/** 第一个空槽，没有就返回 -1 */
export function firstEmpty() {
  return read().slots.findIndex((s) => !s);
}

export function create(index, payload = {}) {
  const data = read();
  if (index < 0 || index >= SLOT_COUNT) return false;

  const now = Date.now();
  data.slots[index] = {
    name: payload.name ?? `PILOT-${String(index + 1).padStart(2, '0')}`,
    chapter: payload.chapter ?? '序章 · 坍缩边缘',
    playtime: payload.playtime ?? '00:00:00',
    updatedAt: now,
  };
  return write(data) ? data.slots[index] : false;
}

export function remove(index) {
  const data = read();
  if (index < 0 || index >= SLOT_COUNT || !data.slots[index]) return false;
  data.slots[index] = null;
  return write(data);
}

export function clearAll() {
  return write(blank());
}

/** 秒数 → HH:MM:SS */
export function formatDuration(seed) {
  const total = Math.max(0, Math.floor((seed ?? 0) % (3600 * 24)));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function formatTime(ts) {
  if (!ts) return '--';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
