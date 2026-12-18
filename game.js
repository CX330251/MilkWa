'use strict';

/* ---------- 常量与固定模式参数 ---------- */

const SAVE_KEY = 'catchNaiwa.save.v1';
const BOARD_KEY = 'catchNaiwa.board.v2';

const MAX_MISSES = 3;

const MAX_NAME_LEN = 12;
const BOARD_LIMIT = 30;

/* ---------- 云端排行榜配置 ---------- */

/* 域名注意：不带 ap-shanghai，数据 API 与身份认证是两套地址 */
const API_BASE = 'https://only-for-naiwa-d3gc5t5ea5ce7fcac.api.tcloudbasegateway.com';
const API_KEY = 'eyJhbGciOiJSUzI1NiIsImtpZCI6ImYyMjhlZjBmLTY4MGQtNDJkMy04ZTkxLTVlYjhlNTYzYzUzZCJ9.eyJpc3MiOiJodHRwczovL29ubHktZm9yLW5haXdhLWQzZ2M1dDVlYTVjZTdmY2FjLmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJvbmx5LWZvci1uYWl3YS1kM2djNXQ1ZWE1Y2U3ZmNhYyIsImV4cCI6NDEwMTAxNTc3MCwiaWF0IjoxNzk3MzMyNTcwLCJub25jZSI6Ik9DMURrNWlrUXlPYnJrTW5LbGNFUEEiLCJhdF9oYXNoIjoiT0MxRGs1aWtReU9icmtNbktsY0VQQSIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJvbmx5LWZvci1uYWl3YS1kM2djNXQ1ZWE1Y2U3ZmNhYyIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJyb2xlIjoiYW5vbiIsImlzX2Fub255bW91cyI6dHJ1ZSwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiYW5vbnltb3VzIiwicHJvdmlkZXJzIjpbImFub255bW91cyJdfSwidXNlcl9tZXRhZGF0YSI6eyJuYW1lIjoiQW5vbnltb3VzIn0sInVzZXJfdHlwZSI6IiIsImNsaWVudF90eXBlIjoiY2xpZW50X3VzZXIiLCJpc19zeXN0ZW1fYWRtaW4iOmZhbHNlfQ.hYv6yIZ_s7T1kxeBrhzEYCD1SjLpNlDlJil4FCmLddcWlbEx4jQSBQxTFyrlKT53LeX8xtIkfF3__vg6S272d69cVUInbBICGRFEgaLsmROdbIh_bwD7NOaI3Q4SCueJCxDd4JQwSbFyR--41CknJ6zmqNJea9eJ5b2owTRiGn0tzbhUtXBlMWD-1gCSO0S7gmjoShzMvu4945Hwt0u-l_I4QCvnIE1U-BQGSWFf7oddDU0dknlZbBX_zQribShy5yR_hhIiWBYXI0AZsYV7RkSU8XyIoMuyFjAkB0EyXhHDMt9XVjmCCBEG6BE6k052CQIO24VjOedJn7JBDCsRXQ';
const PENDING_KEY = 'catchNaiwa.pending.v2';
/* 云端请求超时：超过就退回本地，别让结算卡住 */
const CLOUD_TIMEOUT_MS = 6000;

/* 写死的关卡参数：改手感只改这里 */
const MODE = Object.freeze({
  holes: 9,
  firstSpawnMs: 600,
  /* 节奏随存活时长和连击不断加快：真目标停留 1500ms → 250ms，间隔 850ms → 110ms */
  stayStartMs: 1500,
  stayMinMs: 250,
  gapStartMs: 850,
  gapMinMs: 110,
  /* 时间常数：每存活约 28 秒走完 63% 的加速曲线 */
  rampTauMs: 28000,
  /* 随机抖动，让每一次出现都不可预测 */
  stayJitter: 0.15,
  gapJitter: 0.22,
  /* 真目标的最低停留时长：再快也不能低于这个数 */
  minStayMs: 250,
  minGapMs: 80,
  /* 缩回宽容窗口：奶蛙开始缩回后仍可命中的时长（毫秒） */
  graceMs: 90,
  /* 出洞前的预兆时长：洞口先动一下、奶蛙探头，给玩家预判（毫秒） */
  warnMs: 130,
  /* 连击加速：连击越高难度进度越快，comboHalf 是走完 63% 连击加速所需的连击数 */
  comboHalf: 8,
  /* 连击加速在总难度里的最大占比，其余来自存活时长 */
  comboWeight: 0.45,
  /* 命中后间隔缩短：每多一次连击缩短 5%，最低缩到原来的 50% */
  hitGapStep: 0.05,
  hitGapMinFactor: 0.5,
  /* 假动作（诱饵）：只探头 120ms 就缩回，不算目标也不算失误 */
  decoyStayMs: 120,
  decoyChanceStart: 0.06,
  decoyChanceMax: 0.3
});

const MOLE_MARKUP = `
  <span class="mole">
    <span class="mole-default">
      <span class="mole-ear left"></span>
      <span class="mole-ear right"></span>
      <span class="mole-face">
        <span class="mole-eye left"></span>
        <span class="mole-eye right"></span>
        <span class="mole-snout"><span class="mole-nose"></span></span>
      </span>
      <span class="mole-mouth"></span>
    </span>
    <img class="mole-skin" alt="" draggable="false">
  </span>`;

/* ---------- 状态 ---------- */

const state = loadState();
let board = loadBoard();

let game = null;
let rafId = 0;
let currentView = 'home';
let toastTimer = 0;
let audioCtx = null;
let masterGain = null;

const ui = {};

/* ---------- 启动 ---------- */

function init() {
  cacheEls();
  bindEvents();
  renderSoundToggle();
  renderNameField();
  renderBoard();
  applySkin();
  updateRulesCurrent();
  setView('home');
  void flushPending();
}

function cacheEls() {
  ui.app = document.querySelector('.app');
  ui.views = Array.from(document.querySelectorAll('.view'));
  ui.grid = document.getElementById('grid');
  ui.timer = document.getElementById('timer');
  ui.timerLabel = document.querySelector('.timer-label');
  ui.hudName = document.getElementById('hud-name');
  ui.hudHits = document.getElementById('hud-hits');
  ui.hudMisses = document.getElementById('hud-misses');
  ui.toast = document.getElementById('toast');
  ui.modal = document.getElementById('modal');
  ui.modalArt = document.getElementById('modal-art');
  ui.modalKicker = document.getElementById('modal-kicker');
  ui.modalTitle = document.getElementById('modal-title');
  ui.modalBody = document.getElementById('modal-body');
  ui.modalActions = document.getElementById('modal-actions');
  ui.soundToggle = document.getElementById('sound-toggle');
  ui.soundLabel = document.getElementById('sound-label');
  ui.skinInput = document.getElementById('skin-input');
  ui.btnImportSkin = document.getElementById('btn-import-skin');
  ui.btnStart = document.getElementById('btn-start');
  ui.gameBack = document.getElementById('game-back');
  ui.rulesCurrent = document.getElementById('rules-current');
  ui.playerName = document.getElementById('player-name');
  ui.nameHint = document.getElementById('name-hint');
  ui.boardMode = document.getElementById('board-mode');
  ui.boardList = document.getElementById('board-list');
  ui.boardEmpty = document.getElementById('board-empty');
  ui.myBest = document.getElementById('my-best');
  ui.myBestValue = document.getElementById('my-best-value');
  ui.boardStatus = document.getElementById('board-status');
  ui.btnClearBoard = document.getElementById('btn-clear-board');
}

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  ui.btnStart.addEventListener('click', () => startGame());
  ui.gameBack.addEventListener('click', leaveGame);

  ui.soundToggle.addEventListener('click', toggleSound);
  ui.btnImportSkin.addEventListener('click', () => ui.skinInput.click());
  ui.skinInput.addEventListener('change', handleSkinFile);

  ui.playerName.addEventListener('input', () => {
    ui.nameHint.classList.remove('warn');
  });
  ui.playerName.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      startGame();
    }
  });
  ui.playerName.addEventListener('blur', () => {
    const clean = normalizeName(ui.playerName.value);
    if (clean && clean !== state.playerName) {
      state.playerName = clean;
      saveState();
      renderBoard();
    }
    ui.playerName.value = clean;
  });

  ui.btnClearBoard.addEventListener('click', clearBoard);

  /* 手感关键：用 pointerdown 触发命中，不等 click（移动端 click 要等手指抬起） */
  let lastPointerAt = 0;
  ui.grid.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button > 0) return;
    const hole = event.target.closest('.hole');
    if (!hole || !ui.grid.contains(hole)) return;
    event.preventDefault();
    lastPointerAt = performance.now();
    attemptHit(Number(hole.dataset.index), hitPointInHole(hole, event.clientX, event.clientY));
  });

  /* click 只留给键盘（Enter / Space 触发的 click 没有指针细节，detail 为 0） */
  ui.grid.addEventListener('click', (event) => {
    if (event.detail !== 0 || performance.now() - lastPointerAt < 600) return;
    const hole = event.target.closest('.hole');
    if (!hole || !ui.grid.contains(hole)) return;
    attemptHit(Number(hole.dataset.index), null);
  });

  document.addEventListener('pointerdown', () => ensureAudio(), { once: true });

  document.addEventListener('visibilitychange', () => {
    if (!game || !game.running) return;
    if (document.visibilityState === 'visible') {
      resumeGameClock();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    } else {
      pauseGameClock();
    }
  });
}

/* 切后台时把绝对时间戳整体平移，避免回来第一帧就判超时扣失误 */
function pauseGameClock() {
  if (!game || !game.running || game.pausedAt) return;
  game.pausedAt = performance.now();
}

function resumeGameClock() {
  if (!game || !game.running || !game.pausedAt) return;
  const paused = performance.now() - game.pausedAt;
  game.pausedAt = 0;
  if (!(paused > 0)) return;

  /* 计时从回来这一刻重新起算，后台时间不计入坚持时长 */
  game.lastTickAt = performance.now();
  game.nextSpawnAt += paused;
  if (game.moleWarnAt) game.moleWarnAt += paused;
  if (game.moleHideAt) game.moleHideAt += paused;
  if (game.moleGoneAt) game.moleGoneAt += paused;
}

function navigate(name) {
  if (currentView === 'game' && name !== 'game') stopGame();
  setView(name);
}

function setView(name) {
  ui.views.forEach((view) => {
    view.classList.toggle('is-active', view.id === 'view-' + name);
  });
  currentView = name;
  ui.app.classList.toggle('has-home-bg', name === 'home');

  const active = document.getElementById('view-' + name);
  if (active) active.scrollTop = 0;

  if (name === 'rules') updateRulesCurrent();
  if (name === 'leaderboard') {
    void refreshBoard();
    void flushPending();
  }
}

/* ---------- 玩家名 ---------- */

function normalizeName(raw) {
  const text = String(raw || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(text).slice(0, MAX_NAME_LEN).join('');
}

function currentPlayerName() {
  return normalizeName(state.playerName);
}

function renderNameField() {
  ui.playerName.value = state.playerName || '';
  ui.nameHint.textContent = '名字会记录到全服排行榜，最多 ' + MAX_NAME_LEN + ' 个字。';
  ui.nameHint.classList.remove('warn');
}

/** 读取输入框里的名字并落盘；名字为空时给出提示并返回空串 */
function commitPlayerName() {
  const clean = normalizeName(ui.playerName.value);
  ui.playerName.value = clean;

  if (!clean) {
    ui.nameHint.textContent = '先起个名字，才能记录成绩。';
    ui.nameHint.classList.add('warn');
    toast('请先输入玩家名');
    ui.playerName.focus();
    return '';
  }

  if (clean !== state.playerName) {
    state.playerName = clean;
    saveState();
  }
  renderNameFieldText();
  return clean;
}

function renderNameFieldText() {
  ui.nameHint.textContent = '名字会记录到全服排行榜，最多 ' + MAX_NAME_LEN + ' 个字。';
  ui.nameHint.classList.remove('warn');
}

/* ---------- 本地存档 ---------- */

function loadState() {
  const base = {
    skin: '',
    playerName: '',
    soundOn: true
  };

  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return base;
    return {
      skin: typeof saved.skin === 'string' ? saved.skin : '',
      playerName: typeof saved.playerName === 'string' ? normalizeName(saved.playerName) : '',
      soundOn: saved.soundOn !== false
    };
  } catch (err) {
    return base;
  }
}

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    toast('本地存储空间不足，部分数据未保存');
    return false;
  }
}

/* ---------- 排行榜 ---------- */

function loadBoard() {
  try {
    const raw = localStorage.getItem(BOARD_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return sanitizeBoard(list);
  } catch (err) {
    return [];
  }
}

function saveBoard() {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(board));
    return true;
  } catch (err) {
    toast('排行榜保存失败，本地存储可能已满');
    return false;
  }
}

/** 比一条成绩是否更好：先比坚持时长，再看命中数 */
function isBetterRun(a, b) {
  return a.durationSec > b.durationSec ||
    (a.durationSec === b.durationSec && a.hits > b.hits);
}

/** 丢掉脏数据，按时长降序、时长相同比命中数，并只保留前 30 */
function sanitizeBoard(list) {
  const seen = new Map();
  const clean = [];

  list.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const name = normalizeName(entry.name);
    const hits = Math.floor(Number(entry.hits));
    const durationSec = Math.floor(Number(entry.durationSec));
    if (!name || !Number.isFinite(hits) || hits < 1) return;
    if (!Number.isFinite(durationSec) || durationSec < 1) return;

    const key = name.toLowerCase();
    const prev = seen.get(key);
    const row = {
      key,
      name,
      hits,
      durationSec,
      at: Math.floor(Number(entry.at)) || 0
    };

    if (prev) {
      if (isBetterRun(row, prev)) {
        prev.hits = row.hits;
        prev.durationSec = row.durationSec;
        prev.at = row.at || prev.at;
      }
      return;
    }

    seen.set(key, row);
    clean.push(row);
  });

  clean.sort(compareRuns);
  return clean.slice(0, BOARD_LIMIT);
}

/** 榜单排序：坚持时长优先，时长相同比命中数，再同则先达成者在前 */
function compareRuns(a, b) {
  return b.durationSec - a.durationSec || b.hits - a.hits || (a.at || 0) - (b.at || 0);
}

/* ---------- 云端排行榜同步 ---------- */

let cloudState = 'idle'; // idle | online | offline
let lastCloudError = '';

function cloudHeaders() {
  return {
    'Authorization': 'Bearer ' + API_KEY,
    'Content-Type': 'application/json'
  };
}

/** 带超时的 fetch，避免断网时结算卡死 */
async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function markOnline() {
  cloudState = 'online';
  lastCloudError = '';
  updateCloudFlag();
}

function markOffline(reason) {
  cloudState = 'offline';
  lastCloudError = String(reason || '');
  updateCloudFlag();
}

function updateCloudFlag() {
  if (!ui.boardStatus) return;

  if (cloudState === 'offline') {
    ui.boardStatus.hidden = false;
    ui.boardStatus.textContent = '离线中 · 显示本机记录，成绩会在联网后补交';
    ui.boardStatus.classList.add('is-offline');
  } else if (cloudState === 'online') {
    ui.boardStatus.hidden = true;
    ui.boardStatus.classList.remove('is-offline');
  } else {
    ui.boardStatus.hidden = true;
    ui.boardStatus.classList.remove('is-offline');
  }
}

/** 提交一局成绩到云端。成功返回 { hits, duration_sec, isBest, rank } */
async function submitScoreToCloud(name, hits, durationSec) {
  const res = await fetchWithTimeout(API_BASE + '/v1/rdb/rest/rpc/rpc_submit_score_v2', {
    method: 'POST',
    headers: cloudHeaders(),
    body: JSON.stringify({
      p_name: name,
      p_hits: hits,
      p_duration_sec: Math.floor(durationSec)
    })
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = null;
  }

  if (!res.ok) {
    const msg = (data && (data.message || data.error_description)) || ('HTTP ' + res.status);
    throw new Error(msg);
  }
  if (!data || typeof data.hits !== 'number') {
    throw new Error('bad response');
  }
  return data;
}

/** 拉取云端前 30 名：坚持时长降序，时长相同比命中数 */
async function loadRemoteBoard() {
  const url =
    API_BASE +
    '/v1/rdb/rest/scores_v2' +
    '?select=name_display,hits,duration_sec' +
    '&order=duration_sec.desc,hits.desc,updated_at.asc' +
    '&limit=' +
    BOARD_LIMIT;

  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + API_KEY }
  });

  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
  }

  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('bad response');

  return rows
    .filter((row) => row && typeof row.name_display === 'string' && Number.isFinite(Number(row.hits)))
    .map((row) => {
      const name = normalizeName(row.name_display);
      return {
        key: name.toLowerCase(),
        name,
        hits: Math.floor(Number(row.hits)),
        durationSec: Math.floor(Number(row.duration_sec)) || 0
      };
    })
    .filter((row) => row.name && row.hits > 0 && row.durationSec > 0);
}

/* ---------- 离线待发队列 ---------- */

function readPending() {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function writePending(list) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-50)));
  } catch (err) {
    // 存不下就算了，不打扰玩家
  }
}

function enqueuePending(name, hits, durationSec) {
  const list = readPending();
  list.push({
    name: normalizeName(name),
    hits: Math.floor(hits),
    durationSec: Math.max(0, Math.floor(durationSec)),
    at: Date.now()
  });
  writePending(list);
}

let flushing = false;

/** 把排队的成绩补交，成功的移除 */
async function flushPending() {
  if (flushing) return;
  const list = readPending();
  if (!list.length) return;

  flushing = true;
  const rest = [];
  try {
    for (const item of list) {
      if (!item || !item.name || !(Number(item.durationSec) > 0)) continue;
      try {
        await submitScoreToCloud(item.name, item.hits, item.durationSec);
      } catch (err) {
        rest.push(item);
      }
    }
    writePending(rest);
  } finally {
    flushing = false;
  }

  if (!rest.length && readPending().length === 0) {
    markOnline();
  }
}

/** 本地记录一局成绩。同名只保留更好的一局（时长久者优先，再比命中数）。 */
function recordScore(name, hits, durationSec) {
  const clean = normalizeName(name);
  if (!clean || hits <= 0 || durationSec <= 0) {
    return { rank: 0, isBest: false, bestDurationSec: 0, bestHits: 0 };
  }

  const key = clean.toLowerCase();
  const existing = board.find((item) => item.key === key);
  const previous = existing
    ? { durationSec: existing.durationSec, hits: existing.hits }
    : null;
  const now = Date.now();
  const row = { key, name: clean, hits, durationSec, at: now };

  if (existing) {
    if (isBetterRun(row, existing)) {
      existing.name = clean;
      existing.hits = hits;
      existing.durationSec = durationSec;
      existing.at = now;
    }
  } else {
    board.push(row);
  }

  board.sort(compareRuns);
  board = board.slice(0, BOARD_LIMIT);
  saveBoard();

  const index = board.findIndex((item) => item.key === key);
  const best = index >= 0 ? board[index] : row;
  return {
    rank: index >= 0 ? index + 1 : 0,
    isBest: !previous || isBetterRun(row, previous),
    bestDurationSec: best.durationSec,
    bestHits: best.hits
  };
}

function bestOf(name) {
  const key = normalizeName(name).toLowerCase();
  if (!key) return null;
  const found = board.find((item) => item.key === key);
  return found ? { durationSec: found.durationSec, hits: found.hits } : null;
}

/** 排行榜页：优先云端，失败退回本机缓存 */
async function refreshBoard() {
  renderBoard();

  try {
    const remote = await loadRemoteBoard();
    board = remote;
    saveBoard();
    markOnline();
    renderBoard();
  } catch (err) {
    markOffline(err && err.message ? err.message : 'network');
    renderBoard();
  }
}

function renderBoard() {
  if (!ui.boardList) return;

  ui.boardList.innerHTML = '';

  const me = currentPlayerName();
  const meKey = me.toLowerCase();

  board.forEach((entry, index) => {
    const row = document.createElement('li');
    row.className = 'board-row';
    if (index < 3) row.classList.add('is-top', 'is-top-' + (index + 1));
    if (meKey && entry.key === meKey) row.classList.add('is-me');

    const rank = document.createElement('span');
    rank.className = 'board-rank';
    rank.textContent = String(index + 1);

    const name = document.createElement('span');
    name.className = 'board-name';
    name.textContent = entry.name;
    if (meKey && entry.key === meKey) {
      const tag = document.createElement('em');
      tag.className = 'board-tag';
      tag.textContent = '我';
      name.appendChild(tag);
    }

    const score = document.createElement('strong');
    score.className = 'board-score';
    score.textContent = formatDuration(entry.durationSec);
    const unit = document.createElement('small');
    unit.textContent = ' · ' + entry.hits + ' 只';
    score.appendChild(unit);

    row.append(rank, name, score);
    ui.boardList.appendChild(row);
  });

  const isEmpty = board.length === 0;
  ui.boardEmpty.hidden = !isEmpty;
  ui.boardList.hidden = isEmpty;

  if (ui.myBest) {
    const best = bestOf(me);
    ui.myBest.hidden = !me || !best;
    if (!ui.myBest.hidden && ui.myBestValue) {
      ui.myBestValue.textContent = formatDuration(best.durationSec) + ' · ' + best.hits + ' 只';
    }
  }

  if (ui.btnClearBoard) ui.btnClearBoard.disabled = isEmpty;
  updateBoardModeLine();
  updateCloudFlag();
}

function updateBoardModeLine() {
  if (!ui.boardMode) return;
  ui.boardMode.textContent =
    '无尽模式 · ' +
    MODE.holes +
    ' 个地洞 · 全服先比坚持时长，再比命中数，只留前 ' +
    BOARD_LIMIT +
    ' 名';
}

function clearBoard() {
  if (!board.length) return;
  if (!window.confirm('清空只会清掉本机缓存的榜单，云端成绩仍然保留。继续吗？')) return;
  board = [];
  saveBoard();
  renderBoard();
  void refreshBoard();
  toast('本机缓存已清空');
}

/* ---------- 规则页固定参数 ---------- */

function updateRulesCurrent() {
  if (!ui.rulesCurrent) return;
  ui.rulesCurrent.textContent =
    '无尽模式：' +
    MODE.holes +
    ' 个洞 · 漏三次结束 · 地鼠越打越快 · 排行榜先比坚持时长，再比命中数';
}

/* ---------- 游戏主流程 ---------- */

function startGame() {
  const name = commitPlayerName();
  if (!name) return;

  hideModal();
  stopGame();

  const now = performance.now();

  game = {
    running: true,
    playerName: name,
    lastTickAt: now,
    /* 正计时：按真实帧累计，切后台时自动停住，避免挂机刷时长 */
    elapsedMs: 0,
    /* 实际参与难度爬坡的时间 */
    rampMs: 0,
    hits: 0,
    misses: 0,
    lastHole: -1,
    nextSpawnAt: now + MODE.firstSpawnMs,
    moleState: 'hidden',
    moleHole: -1,
    /* 出洞预兆的结束时间 */
    moleWarnAt: 0,
    moleHideAt: 0,
    /* 缩回宽容窗口的截止时间 */
    moleGoneAt: 0,
    /* 下一次探头是不是假动作 */
    nextIsDecoy: false,
    /* 当前正在洞口的这一只是不是假动作 */
    moleIsDecoy: false,
    /* 上一只是不是假动作：避免连续出两次 */
    lastWasDecoy: false,
    /* 连续命中数：给音效升调、加快节奏 */
    combo: 0,
    pausedAt: 0,
    recorded: false
  };

  ui.playerName.blur();
  buildGrid();
  updateHud();
  ui.timer.textContent = formatDuration(0);
  ui.timer.classList.remove('urgent');
  if (ui.timerLabel) ui.timerLabel.textContent = '坚持时间';
  setView('game');
  ensureAudio();

  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);

  /* 开局顺手把上次没交上的成绩补交 */
  void flushPending();
}

function stopGame() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  if (game) game.running = false;
  game = null;
  clearField();
  if (window.MoleFX) window.MoleFX.detach();
  if (ui.grid) ui.grid.innerHTML = '';
  if (ui.timer) ui.timer.classList.remove('urgent');
  if (ui.timerLabel) ui.timerLabel.textContent = '坚持时间';
  updateHud();
}

function leaveGame() {
  if (game && game.running && !window.confirm('本局还没结束，确定退出吗？')) {
    return;
  }
  hideModal();
  stopGame();
  setView('home');
}

function tick(now) {
  rafId = 0;
  if (!game || !game.running) return;

  /* 暂停期间不推进任何计时（有些浏览器切后台后还会漏一两帧） */
  if (game.pausedAt) {
    rafId = requestAnimationFrame(tick);
    return;
  }

  /* 单帧夹住，避免切后台回来一次跳很多 */
  const delta = Math.min(Math.max(0, now - game.lastTickAt), 500);
  game.lastTickAt = now;
  game.elapsedMs += delta;
  ui.timer.textContent = formatDuration(game.elapsedMs / 1000);

  game.rampMs += delta;

  if (window.MoleFX) window.MoleFX.update(delta);

  if (game.moleState === 'hidden' && now >= game.nextSpawnAt) {
    beginWarn(now);
  } else if (game.moleState === 'warn' && now >= game.moleWarnAt) {
    spawnMole(now);
  } else if (game.moleState === 'up' && now >= game.moleHideAt) {
    beginRetract(now);
  } else if (game.moleState === 'retract' && now >= game.moleGoneAt) {
    escapeMole(now);
  }

  if (!game || !game.running) return;
  rafId = requestAnimationFrame(tick);
}

function buildGrid() {
  ui.grid.innerHTML = '';
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < MODE.holes; i += 1) {
    const hole = document.createElement('button');
    hole.type = 'button';
    hole.className = 'hole';
    hole.dataset.index = String(i);
    hole.setAttribute('aria-label', '地洞 ' + (i + 1));
    hole.innerHTML = MOLE_MARKUP;
    fragment.appendChild(hole);
  }

  ui.grid.appendChild(fragment);
  applySkin();
  if (window.MoleFX) window.MoleFX.attachGrid(ui.grid);
}

/** 出洞前预兆：洞口先晃一下、冒点土，告诉玩家下一个目标在哪个洞 */
function beginWarn(now) {
  const total = MODE.holes;
  let index = 0;

  if (total > 1) {
    do {
      index = Math.floor(Math.random() * total);
    } while (index === game.lastHole);
  }

  game.lastHole = index;
  game.moleHole = index;
  game.moleState = 'warn';
  game.moleWarnAt = now + MODE.warnMs;
  game.nextIsDecoy = shouldSpawnDecoy(game.rampMs, game.combo);

  const hole = ui.grid.children[index];
  if (hole) hole.classList.add('warn');
}

/** 假动作概率：越到后期、连击越高越常见，但不会连续出两次 */
function shouldSpawnDecoy(rampMs, combo) {
  /* 开局几秒和低连击阶段不出假动作，先把真目标的节奏打出来 */
  if (rampMs < 6000 || combo < 2) return false;
  if (game.lastWasDecoy) return false;
  const p = difficultyProgress(rampMs, combo);
  const chance = MODE.decoyChanceStart + (MODE.decoyChanceMax - MODE.decoyChanceStart) * p;
  return Math.random() < chance;
}

function spawnMole(now) {
  const index = game.moleHole;
  const isDecoy = !!game.nextIsDecoy;
  game.moleState = 'up';
  game.moleWarnAt = 0;
  game.moleIsDecoy = isDecoy;
  game.lastWasDecoy = isDecoy;
  /* 假动作只探头 120ms；真目标停留随难度曲线缩短，但不低于 minStayMs */
  game.moleHideAt = now + (isDecoy ? MODE.decoyStayMs : currentStayMs(game.rampMs, game.combo));

  const hole = ui.grid.children[index];
  if (hole) {
    hole.classList.remove('warn');
    hole.classList.toggle('decoy', isDecoy);
    hole.classList.add('up');
  }
  if (window.MoleFX) window.MoleFX.spawn(index, isDecoy);
}

/** 奶蛙到点开始缩回：视觉上立刻缩回，但判定上再留 graceMs 宽容窗口 */
function beginRetract(now) {
  const hole = ui.grid.children[game.moleHole];
  if (hole) {
    hole.classList.remove('up');
    hole.classList.add('retract');
  }

  game.moleState = 'retract';
  game.moleHideAt = 0;
  game.moleGoneAt = now + MODE.graceMs;
}

function escapeMole(now) {
  const index = game.moleHole;
  const hole = ui.grid.children[index];
  const isDecoy = !!game.moleIsDecoy;

  if (hole) {
    hole.classList.remove('retract', 'decoy');
    if (!isDecoy) {
      hole.classList.add('escaped');
      window.setTimeout(() => hole.classList.remove('escaped'), 360);
      showFloat(hole, '溜走了', 'miss');
    }
  }

  game.moleState = 'hidden';
  game.moleHole = -1;
  game.moleHideAt = 0;
  game.moleGoneAt = 0;
  game.moleIsDecoy = false;

  /* 假动作自己缩回去不算漏，也不打断连击 */
  if (isDecoy) {
    game.nextSpawnAt = now + currentGapMs(game.rampMs, game.combo, false);
    return;
  }

  game.combo = 0;
  game.misses += 1;

  playMiss();
  updateHud();

  if (game.misses >= MAX_MISSES) {
    endGame('miss');
    return;
  }

  /* 下一次出现间隔也随难度曲线缩短 */
  game.nextSpawnAt = now + currentGapMs(game.rampMs, 0, false);
}

/** 把点击的屏幕坐标换算成奶蛙局部坐标（0~1），没有有效点击时按中心处理 */
function hitPointInHole(hole, clientX, clientY) {
  const moleEl = hole.querySelector('.mole');
  if (!moleEl) return null;
  const rect = moleEl.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  return {
    u: (clientX - rect.left) / rect.width,
    v: (clientY - rect.top) / rect.height
  };
}

function attemptHit(index, point) {
  if (!game || !game.running) return;

  const hittable =
    (game.moleState === 'up' || game.moleState === 'retract') && index === game.moleHole;
  if (hittable) {
    if (game.moleIsDecoy) hitDecoy(point);
    else hitMole(point);
    return;
  }

  const hole = ui.grid.children[index];
  if (hole) {
    hole.classList.add('tapped');
    window.setTimeout(() => hole.classList.remove('tapped'), 230);
  }
  playEmpty();
}

/** 打到假动作：不算命中也不算漏，但会打断连击 */
function hitDecoy(point) {
  const index = game.moleHole;
  const hole = ui.grid.children[index];
  const now = performance.now();

  game.moleState = 'hidden';
  game.moleHole = -1;
  game.moleHideAt = 0;
  game.moleGoneAt = 0;
  game.moleIsDecoy = false;
  game.combo = 0;
  game.nextSpawnAt = now + currentGapMs(game.rampMs, 0, false);

  if (hole) {
    hole.classList.remove('up', 'retract', 'warn', 'decoy');
    hole.classList.add('hit');
    spawnDust(hole);
    showFloat(hole, '假动作', 'decoy');
    window.setTimeout(() => hole.classList.remove('hit'), 280);
  }

  if (window.MoleFX) window.MoleFX.hit(index, point);

  playEmpty();
  updateHud();
}

function hitMole(point) {
  const index = game.moleHole;
  const hole = ui.grid.children[index];
  const now = performance.now();

  game.moleState = 'hidden';
  game.moleHole = -1;
  game.moleHideAt = 0;
  game.moleGoneAt = 0;
  game.moleIsDecoy = false;
  game.hits += 1;
  game.combo += 1;
  /* 命中后间隔按连击缩短，连击越高下一只来得越快 */
  game.nextSpawnAt = now + currentGapMs(game.rampMs, game.combo, true);

  if (hole) {
    hole.classList.remove('up', 'retract', 'warn', 'decoy');
    hole.classList.add('hit');
    spawnDust(hole);
    showFloat(hole, game.combo >= 3 ? '+1 ×' + game.combo : '+1', 'hit');
    window.setTimeout(() => hole.classList.remove('hit'), 280);
  }

  /* 手机轻震一下；不支持的浏览器静默跳过 */
  if (typeof navigator.vibrate === 'function') navigator.vibrate(10);

  if (window.MoleFX) window.MoleFX.hit(index, point);

  playHit(game.combo);
  popHudHits();
  updateHud();
}

/** 命中时从洞口溅出几颗土粒 */
function spawnDust(hole) {
  for (let i = 0; i < 4; i += 1) {
    const dust = document.createElement('span');
    dust.className = 'dust';
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
    const dist = 22 + Math.random() * 18;
    dust.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
    dust.style.setProperty('--dy', Math.round(Math.sin(angle) * dist) + 'px');
    dust.style.setProperty('--dr', Math.round(Math.random() * 180 - 90) + 'deg');
    hole.appendChild(dust);
    dust.addEventListener('animationend', () => dust.remove(), { once: true });
    /* 兜底：页面被节流时 animationend 可能不触发，避免土粒残留 */
    window.setTimeout(() => dust.remove(), 600);
  }
}

function popHudHits() {
  if (!ui.hudHits) return;
  ui.hudHits.classList.remove('pop');
  /* 强制重排，让连续命中也能重新触发动画 */
  void ui.hudHits.offsetWidth;
  ui.hudHits.classList.add('pop');
}

/** 三次打空，本局结束；结算并上榜（先比坚持时长，再比命中数） */
function endGame(reason) {
  if (!game || !game.running) return;

  game.running = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  clearField();
  playEnd();

  const durationSec = Math.floor(game.elapsedMs / 1000);
  const hits = game.hits;
  const name = game.playerName;

  ui.timer.textContent = formatDuration(durationSec);
  ui.timer.classList.remove('urgent');
  if (ui.timerLabel) ui.timerLabel.textContent = '坚持时间';

  const result = recordOnce(name, hits, durationSec);
  renderBoard();

  showModal({
    kicker: 'MISSED ×' + MAX_MISSES,
    title: '游戏结束',
    art: hits > 0 ? 'assets/result-success.png' : 'assets/result-fail.png',
    artAlt: '结算表情插图',
    body:
      '<div class="stat-row"><span>玩家</span><b class="stat-name">' + escapeHtml(name) + '</b></div>' +
      '<div class="stat-row"><span>坚持时间</span><b>' + formatDuration(durationSec) + '</b></div>' +
      '<div class="stat-row"><span>本局命中</span><b>' + hits + ' 次</b></div>' +
      '<p class="board-result" id="board-result">' + boardResultText(result, hits, durationSec) + '</p>',
    actions: [
      {
        label: '再来一局',
        style: 'solid',
        onClick: () => {
          hideModal();
          startGame();
        }
      },
      {
        label: '查看排行榜',
        style: 'ghost',
        onClick: () => {
          hideModal();
          stopGame();
          setView('leaderboard');
        }
      }
    ]
  });

  if (hits > 0) void syncScore(name, hits, durationSec);
}

/**
 * 把本局成绩同步到云端。
 * 结算弹窗已经弹出来了，这里只负责异步改写那一行文案，失败就排队。
 */
async function syncScore(name, hits, durationSec) {
  const line = document.getElementById('board-result');
  if (hits <= 0 || durationSec <= 0) return;

  if (line) line.textContent = '正在同步到全服榜单…';

  try {
    const remote = await submitScoreToCloud(name, hits, durationSec);
    markOnline();

    if (line && line.isConnected) {
      line.textContent = cloudResultText(remote, hits, durationSec);
    }

    void flushPending();
    if (currentView === 'leaderboard') void refreshBoard();
  } catch (err) {
    enqueuePending(name, hits, durationSec);
    markOffline(err && err.message ? err.message : 'network');

    if (line && line.isConnected) {
      line.textContent = '暂时连不上榜单，成绩已存在本机，下次开局会自动补交。';
    }
  }
}

function cloudResultText(remote, hits, durationSec) {
  if (!remote.rank || remote.rank > BOARD_LIMIT) {
    return '坚持 ' + formatDuration(durationSec) + ' · 命中 ' + hits + ' 次，暂未进入前 ' + BOARD_LIMIT + ' 名。';
  }
  if (remote.isBest) return '新纪录！全服第 ' + remote.rank + ' 名。';
  return '本局没刷新纪录，个人最佳 ' + formatDuration(remote.duration_sec) + ' · ' + remote.hits + ' 次，目前全服第 ' + remote.rank + ' 名。';
}

/** 一局只记一次分，避免重复写入 */
function recordOnce(name, hits, durationSec) {
  if (!game) return { rank: 0, isBest: false, best: bestOf(name) };
  if (game.recorded) {
    return { rank: 0, isBest: false, best: bestOf(name) };
  }
  game.recorded = true;
  return recordScore(name, hits, durationSec);
}

function boardResultText(result, hits, durationSec) {
  if (hits <= 0) return '本局没有命中，未记入排行榜。';
  if (!result.rank) {
    return '坚持 ' + formatDuration(durationSec) + ' · 命中 ' + hits + ' 次，暂未进入前 ' + BOARD_LIMIT + ' 名。';
  }
  if (result.isBest) return '新纪录！本局排在第 ' + result.rank + ' 名。';
  return '本局没刷新纪录，个人最佳 ' + formatDuration(result.bestDurationSec) + ' · ' + result.bestHits + ' 次目前排第 ' + result.rank + ' 名。';
}

function clearField() {
  if (!ui.grid) return;
  ui.grid.querySelectorAll('.hole').forEach((hole) => {
    hole.classList.remove('up', 'hit', 'tapped', 'warn', 'retract', 'escaped', 'decoy');
    hole.querySelectorAll('.float-text, .dust').forEach((el) => el.remove());
  });
}

function showFloat(hole, text, kind) {
  const float = document.createElement('span');
  float.className = 'float-text ' + kind;
  float.textContent = text;
  /* 随机横向偏移和旋转，避免每次都一模一样 */
  float.style.setProperty('--fx', Math.round(Math.random() * 18 - 9) + 'px');
  float.style.setProperty('--fr', Math.round(Math.random() * 14 - 7) + 'deg');
  hole.appendChild(float);
  float.addEventListener('animationend', () => float.remove(), { once: true });
  window.setTimeout(() => float.remove(), 900);
}

function updateHud() {
  ui.hudHits.textContent = String(game ? game.hits : 0);
  ui.hudMisses.textContent = String(game ? game.misses : 0);
  ui.hudName.textContent = game ? game.playerName : currentPlayerName() || '—';
  /* 只剩最后一次机会时，计时器转为警戒色 */
  if (ui.timer) {
    ui.timer.classList.toggle('urgent', !!game && game.running && game.misses >= MAX_MISSES - 1);
  }
}

/** 把秒数格式化成 mm:ss */
function formatDuration(sec) {
  const totalSeconds = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}

/** 难度进度：0 → 1，由存活时间 + 连击共同推进，连击越高加速越明显 */
function difficultyProgress(rampMs, combo) {
  const timeP = rampMs > 0 ? 1 - Math.exp(-rampMs / MODE.rampTauMs) : 0;
  const comboP = combo > 0 ? 1 - Math.exp(-combo / MODE.comboHalf) : 0;
  return Math.min(1, timeP + MODE.comboWeight * comboP * (1 - timeP));
}

/** 当前停留时长：越打越短，并带一点随机抖动；真目标不低于 minStayMs */
function currentStayMs(rampMs, combo) {
  const p = difficultyProgress(rampMs, combo);
  const base = MODE.stayStartMs + (MODE.stayMinMs - MODE.stayStartMs) * p;
  const jitter = 1 + (Math.random() * 2 - 1) * MODE.stayJitter;
  return Math.max(MODE.minStayMs, Math.round(base * jitter));
}

/** 当前出现间隔：越打越短，并带一点随机抖动；命中后按连击再缩短 */
function currentGapMs(rampMs, combo, afterHit) {
  const p = difficultyProgress(rampMs, combo);
  let base = MODE.gapStartMs + (MODE.gapMinMs - MODE.gapStartMs) * p;
  if (afterHit) {
    const factor = Math.max(MODE.hitGapMinFactor, 1 - Math.max(0, combo - 1) * MODE.hitGapStep);
    base *= factor;
  }
  const jitter = 1 + (Math.random() * 2 - 1) * MODE.gapJitter;
  return Math.max(MODE.minGapMs, Math.round(base * jitter));
}

/* ---------- 皮肤 ---------- */

function handleSkinFile() {
  const file = ui.skinInput.files && ui.skinInput.files[0];
  ui.skinInput.value = '';
  if (!file) return;

  if (!file.type || !file.type.startsWith('image/')) {
    toast('请选择一张图片文件');
    return;
  }

  compressImage(file, 320)
    .then((dataUrl) => {
      const previous = state.skin;
      state.skin = dataUrl;
      if (!saveState()) {
        state.skin = previous;
        applySkin();
        return;
      }
      applySkin();
      toast('皮肤已更新');
    })
    .catch(() => {
      toast('图片处理失败，请换一张试试');
    });
}

function compressImage(file, maxSize) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      try {
        const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', 0.82);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('image load failed'));
    };

    image.src = objectUrl;
  });
}

function applySkin() {
  document.querySelectorAll('.mole').forEach((mole) => {
    const image = mole.querySelector('.mole-skin');
    if (!image) return;
    if (state.skin) {
      image.src = state.skin;
      mole.classList.add('has-skin');
    } else {
      image.removeAttribute('src');
      mole.classList.remove('has-skin');
    }
  });
  if (window.MoleFX) window.MoleFX.setSkin(state.skin || '');
}

/* ---------- 音效 ---------- */

function ensureAudio() {
  if (!state.soundOn) return;
  try {
    if (!audioCtx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      audioCtx = new AudioCtor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.55;
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  } catch (err) {
    audioCtx = null;
    masterGain = null;
  }
}

function playTone(options) {
  if (!state.soundOn) return;
  ensureAudio();
  if (!audioCtx || !masterGain) return;

  const start = options.start || 0;
  const duration = options.duration || 0.12;
  const volume = options.volume || 0.08;
  const t0 = audioCtx.currentTime + start;

  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.type = options.type || 'sine';
  oscillator.frequency.setValueAtTime(options.freq, t0);
  if (options.to) {
    oscillator.frequency.exponentialRampToValueAtTime(options.to, t0 + duration);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(t0);
  oscillator.stop(t0 + duration + 0.02);
}

/** 命中音：连击越高音越高，最多升 7 个半音，避免刺耳 */
function playHit(combo) {
  const steps = Math.min(Math.max(0, (combo || 1) - 1), 7);
  const pitch = Math.pow(2, steps / 12);
  playTone({ freq: 880 * pitch, to: 1320 * pitch, duration: 0.09, type: 'square', volume: 0.055 });
  playTone({ freq: 1320 * pitch, start: 0.055, duration: 0.11, type: 'triangle', volume: 0.075 });
}

function playMiss() {
  playTone({ freq: 300, to: 140, duration: 0.28, type: 'sawtooth', volume: 0.035 });
  playTone({ freq: 190, to: 90, start: 0.07, duration: 0.3, type: 'sine', volume: 0.06 });
}

/** 点空：短促的“噗”，不扣分但要让人知道这一下点到了 */
function playEmpty() {
  playTone({ freq: 170, to: 110, duration: 0.07, type: 'sine', volume: 0.05 });
}

function playEnd() {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
    playTone({ freq, start: index * 0.13, duration: 0.22, type: 'triangle', volume: 0.07 });
  });
}

function playUse() {
  playTone({ freq: 660, to: 990, duration: 0.12, type: 'triangle', volume: 0.055 });
}

function toggleSound() {
  state.soundOn = !state.soundOn;
  saveState();
  renderSoundToggle();
  if (state.soundOn) {
    ensureAudio();
    playUse();
  }
}

function renderSoundToggle() {
  ui.soundToggle.classList.toggle('off', !state.soundOn);
  ui.soundToggle.setAttribute('aria-pressed', String(state.soundOn));
  ui.soundLabel.textContent = state.soundOn ? '音效 开' : '音效 关';
}

/* ---------- 弹窗与提示 ---------- */

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function showModal(options) {
  if (options.art) {
    ui.modalArt.src = options.art;
    ui.modalArt.alt = options.artAlt || '';
    ui.modalArt.hidden = false;
  } else {
    ui.modalArt.removeAttribute('src');
    ui.modalArt.hidden = true;
  }

  ui.modalKicker.textContent = options.kicker || '';
  ui.modalTitle.textContent = options.title || '';
  ui.modalBody.innerHTML = options.body || '';
  ui.modalActions.innerHTML = '';

  (options.actions || []).forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'modal-btn ' + (action.style === 'solid' ? 'btn-solid' : 'btn-ghost');
    button.textContent = action.label;
    button.addEventListener('click', action.onClick);
    ui.modalActions.appendChild(button);
  });

  ui.modal.hidden = false;
  const first = ui.modalActions.querySelector('button');
  if (first) {
    window.setTimeout(() => first.focus({ preventScroll: true }), 40);
  }
}

function hideModal() {
  ui.modal.hidden = true;
}

function toast(message) {
  if (!ui.toast) return;
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    ui.toast.classList.remove('show');
  }, 1900);
}

/* ---------- 启动 ---------- */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
