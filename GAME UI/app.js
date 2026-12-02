// app.js —— 蛊道芳媛 薄前端：只负责发请求与渲染，一条数值判定都不写
'use strict';

const SID_KEY = 'gu_sid';

let SID  = '';
let META = { gu: {}, enemies: {} };
let CUR  = { scene_id: '', mini: '', choices: [] };
let BUSY = false;

// ---------------- 请求封装（JSON 收发 + 统一错误兜底）----------------
async function request(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (e) {
    throw new Error('连不上服务端，确认 gu_daemon 是否在 8080 端口运行');
  }
  let j = null;
  try {
    j = await res.json();          // 一定要 await res.json()，直接读 res 拿到的是 Response 对象
  } catch (e) {
    throw new Error('返回不是 JSON（HTTP ' + res.status + '）');
  }
  if (!res.ok || !j.ok) throw new Error(j && j.msg ? j.msg : '服务异常 ' + res.status);
  return j;
}

function post(url, body) {
  return request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
}

function get(url) {
  return request(url, { method: 'GET' });
}

// 任何失败都要可见：写一条 bad 日志并锁住按钮，禁止静默失败
async function guard(fn) {
  if (BUSY) return;
  BUSY = true;
  setBusy(true);
  try {
    await fn();
  } catch (err) {
    log(err.message || '请求失败', 'bad');
  } finally {
    BUSY = false;
    setBusy(false);
  }
}

function setBusy(on) {
  document.querySelectorAll('button').forEach(b => { b.disabled = on; });
}

// ---------------- 战报 ----------------
function log(text, type) {
  const box = document.getElementById('logBox');
  if (!box) return;
  const p = document.createElement('p');
  p.className = type || 'info';
  p.textContent = text;
  box.appendChild(p);
  box.scrollTop = box.scrollHeight;
}

function pushLogs(logs) {
  if (Array.isArray(logs)) logs.forEach(l => log(l.text, l.type));
}

// ---------------- 渲染：输入全部来自服务端 JSON ----------------
function pct(a, b) {
  return b > 0 ? Math.max(0, Math.min(100, Math.round(a * 100 / b))) + '%' : '0%';
}

function renderState(st) {
  if (!st) return;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const bar = (id, v)  => { const el = document.getElementById(id); if (el) el.style.width = v; };

  set('topStone', st.stone);
  set('topStage', st.stage);
  set('topHp', st.hp + '/' + st.max_hp);
  set('hpText', st.hp + '/' + st.max_hp);
  set('mpText', st.mp + '/' + st.max_mp);
  set('expText', st.exp + '/' + st.max_exp);
  bar('hpBar', pct(st.hp, st.max_hp));
  bar('mpBar', pct(st.mp, st.max_mp));
  bar('expBar', pct(st.exp, st.max_exp));
  set('aptitudeText', st.aptitude);
  set('homeText', st.home);
  set('guLimit', st.gu_limit);
  set('shieldText', st.shield || 0);

  const list = document.getElementById('guList');
  if (list) {
    list.innerHTML = '';
    const gu = Array.isArray(st.gu) ? st.gu : [];
    if (!gu.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = '尚未炼蛊';
      list.appendChild(e);
    }
    gu.forEach(k => {
      const d = META.gu[k] || { name: k, desc: '' };
      const it = document.createElement('div');
      it.className = 'item';
      const strong = document.createElement('strong');
      strong.textContent = d.name;
      it.appendChild(strong);
      it.appendChild(document.createTextNode(' ' + d.desc));
      list.appendChild(it);
    });
  }

  const events = Array.isArray(st.events) ? st.events : [];
  for (let i = 0; i < 3; i++) {
    const el = document.getElementById('event' + i);
    if (el && events[i]) el.textContent = events[i];
  }
}

function battleBoard(sc) {
  const wrap = document.createElement('div');
  wrap.className = 'battle';

  const b = sc.battle || {};
  const board = document.createElement('div');
  board.className = 'enemy-board';
  board.innerHTML =
    '<div class="enemy-head"><span class="enemy-name"></span><span class="enemy-tag"></span></div>' +
    '<div class="enemy-art"></div>' +
    '<div class="bar hp"><i></i></div>';
  board.querySelector('.enemy-name').textContent = b.enemy_name || '对手';
  board.querySelector('.enemy-tag').textContent = (b.hp || 0) + ' / ' + (b.max_hp || 0) + ' 精力';
  board.querySelector('.enemy-art').textContent = b.art || '敌';
  board.querySelector('.bar i').style.width = pct(b.hp || 0, b.max_hp || 1);
  wrap.appendChild(board);

  const act = document.createElement('div');
  act.className = 'action-board';
  const h = document.createElement('h3');
  h.textContent = '出手';
  act.appendChild(h);
  const grid = document.createElement('div');
  grid.className = 'actions';

  const state = window.__STATE__ || { gu: [], mp: 0 };
  (Array.isArray(state.gu) ? state.gu : []).forEach(k => {
    const d = META.gu[k];
    if (!d) return;
    const btn = document.createElement('button');
    btn.className = 'choice';
    btn.textContent = d.name + '｜' + d.cost + ' 元海';
    btn.title = d.desc;
    btn.onclick = () => guard(() => actSkill(k));
    grid.appendChild(btn);
  });

  const def = document.createElement('button');
  def.className = 'choice';
  def.textContent = '运功护身';
  def.onclick = () => guard(() => actSkill(null, 'defend'));
  grid.appendChild(def);

  const flee = document.createElement('button');
  flee.className = 'choice';
  flee.textContent = '退出战斗';
  flee.onclick = () => guard(() => actSkill(null, 'flee'));
  grid.appendChild(flee);

  act.appendChild(grid);
  wrap.appendChild(act);
  return wrap;
}

function renderScene(sc) {
  const host = document.getElementById('scene');
  host.innerHTML = '';
  if (!sc || !sc.scene_id) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = '服务端未下发场景。';
    host.appendChild(p);
    return;
  }
  CUR = { scene_id: sc.scene_id, mini: sc.mini || '', choices: sc.choices || [] };

  const set2 = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set2('chapterTitle', sc.chapter || '章节');
  set2('chapterDesc', sc.title || '');

  const card = document.createElement('div');
  card.className = 'scene-card';
  const h = document.createElement('h2');
  h.textContent = sc.title || '';
  const p = document.createElement('p');
  p.textContent = sc.text || '';
  card.appendChild(h);
  card.appendChild(p);

  if (CUR.mini === 'end' && sc.end) {
    const banner = document.createElement('div');
    banner.className = 'end-banner';
    banner.innerHTML = '<h3></h3><p></p>';
    banner.querySelector('h3').textContent = sc.end.title || '结局';
    banner.querySelector('p').textContent = sc.end.text || '';
    card.appendChild(banner);
  }

  host.appendChild(card);

  if (CUR.mini === 'battle') {
    host.appendChild(battleBoard(sc));
  } else if (CUR.choices.length) {
    const grid = document.createElement('div');
    grid.className = 'choices';
    CUR.choices.forEach(ch => {
      const btn = document.createElement('button');
      btn.className = 'choice';
      btn.textContent = ch.label;
      btn.onclick = () => guard(() => pick(ch.id));
      grid.appendChild(btn);
    });
    host.appendChild(grid);
  }

  // 战报框每次换场景重建，避免日志无限堆积
  const box = document.createElement('div');
  box.className = 'log-box';
  box.id = 'logBox';
  host.appendChild(box);
}

function renderAll(st, sc) {
  window.__STATE__ = st;
  renderState(st);
  renderScene(sc);
}

// ---------------- 动作：全部走服务端 ----------------
async function loadMeta() {
  const r = await get('/api/meta');
  META = r.data;
}

async function newGame() {
  const r = await post('/api/session/new', { name: '李芳媛' });
  SID = r.data.session_id;
  localStorage.setItem(SID_KEY, SID);
  renderAll(r.data.state, r.data.scene);
  pushLogs(r.data.logs);
  log('已开局，会话 ' + SID.slice(0, 8) + '……', 'info');
}

async function pick(choiceId) {
  const r = await post('/api/choice', { sid: SID, scene: CUR.scene_id, choice: choiceId });
  renderAll(r.data.state, r.data.scene);
  pushLogs(r.data.logs);
}

async function actSkill(key, type) {
  const payload = type ? { type: type } : { type: 'skill', key: key };
  const r = await post('/api/battle/action', { sid: SID, action: payload });
  renderAll(r.data.state, r.data.scene);
  pushLogs(r.data.logs);
  if (r.data.over) log('本场结束：' + (r.data.result === 'win' ? '胜' : r.data.result === 'lose' ? '败' : '已撤出'), 'info');
}

async function saveGame() {
  const r = await post('/api/save', { sid: SID });
  log('已存档 ' + r.data.saved_at, 'good');
}

// 刷新页面恢复：服务端没有这个 sid 就自动重新开局
async function boot() {
  try {
    await loadMeta();
  } catch (e) {
    log('图鉴读取失败：' + e.message, 'bad');
  }
  const saved = localStorage.getItem(SID_KEY);
  if (saved) {
    try {
      const r = await get('/api/scene?sid=' + encodeURIComponent(saved));
      SID = saved;
      renderAll(r.data.state, r.data.scene);
      log('已恢复上次进度。', 'info');
      return;
    } catch (e) {
      localStorage.removeItem(SID_KEY);
    }
  }
  await guard(newGame);
}

document.getElementById('btnReset').addEventListener('click', () => guard(newGame));
document.getElementById('btnSave').addEventListener('click', () => guard(saveGame));

window.App = { newGame, pick, actSkill, saveGame, boot };
boot();
