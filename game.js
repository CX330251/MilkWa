'use strict';

/* ---------- 常量与默认值 ---------- */

const SAVE_KEY = 'catchNaiwa.save.v1';
const MAX_HOLES = 12;
const MAX_MISSES = 3;
const GOLD_PER_HIT = 10;
const INITIAL_GOLD = 50;
const FREEZE_BONUS_MS = 10000;
const DEFAULT_SKIN = 'assets/default-look.png';

const DEFAULT_SETTINGS = Object.freeze({
  holes: 9,
  stayMs: 2000,
  gapMs: 2000,
  durationSec: 60
});

const TOOL_EFFECTS = {
  '天罗地网': 'net',
  '复活药': 'revive',
  '时间冻结': 'freeze'
};

const TOOL_SHORT = {
  net: '必中一次',
  revive: '回满 3 次',
  freeze: '+10 秒'
};

const FALLBACK_TOOLS_CSV = `tool_name,price,usage
天罗地网,30,"下一次命中判定必然成功"
复活药,30,"重新获得 3 次机会"
时间冻结,30,"当前倒计时 +10 秒"`;
// 上面的副本用于 file:// 直接双击打开时回退（浏览器禁止本地 fetch），
// 使用 HTTP 打开时商店会读取 data/tools.csv。修改 CSV 时请同步这里。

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
    </span>
    <img class="mole-skin" alt="" draggable="false">
  </span>`;

/* ---------- 状态 ---------- */

const state = loadState();

let tools = parseToolsCsv(FALLBACK_TOOLS_CSV);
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
  renderShop();
  renderSoundToggle();
  syncSettingsUI();
  updateGoldUI();
  applySkin();
  updateRulesCurrent();
  setView('home');
  void loadTools();
}

function cacheEls() {
  ui.app = document.querySelector('.app');
  ui.views = Array.from(document.querySelectorAll('.view'));
  ui.homeGold = document.getElementById('home-gold');
  ui.shopGold = document.getElementById('shop-gold');
  ui.shopList = document.getElementById('shop-list');
  ui.grid = document.getElementById('grid');
  ui.itemBar = document.getElementById('item-bar');
  ui.timer = document.getElementById('timer');
  ui.hudHits = document.getElementById('hud-hits');
  ui.hudMisses = document.getElementById('hud-misses');
  ui.hudEarned = document.getElementById('hud-earned');
  ui.netFlag = document.getElementById('net-flag');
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
  ui.gameShop = document.getElementById('game-shop');
  ui.rangeHoles = document.getElementById('set-holes');
  ui.rangeStay = document.getElementById('set-stay');
  ui.rangeGap = document.getElementById('set-gap');
  ui.rangeDuration = document.getElementById('set-duration');
  ui.outHoles = document.getElementById('out-holes');
  ui.outStay = document.getElementById('out-stay');
  ui.outGap = document.getElementById('out-gap');
  ui.outDuration = document.getElementById('out-duration');
  ui.rulesCurrent = document.getElementById('rules-current');
  ui.btnResetSettings = document.getElementById('btn-reset-settings');
}

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  ui.btnStart.addEventListener('click', startGame);
  ui.gameBack.addEventListener('click', leaveGame);
  ui.gameShop.addEventListener('click', () => {
    hideModal();
    stopGame();
    setView('shop');
  });

  ui.soundToggle.addEventListener('click', toggleSound);
  ui.btnImportSkin.addEventListener('click', () => ui.skinInput.click());
  ui.skinInput.addEventListener('change', handleSkinFile);

  ui.grid.addEventListener('click', (event) => {
    const hole = event.target.closest('.hole');
    if (!hole || !ui.grid.contains(hole)) return;
    attemptHit(Number(hole.dataset.index));
  });

  [ui.rangeHoles, ui.rangeStay, ui.rangeGap, ui.rangeDuration].forEach((input) => {
    input.addEventListener('input', handleSettingsInput);
    input.addEventListener('change', () => toast('关卡设置已保存'));
  });

  ui.btnResetSettings.addEventListener('click', () => {
    state.settings = { ...DEFAULT_SETTINGS };
    saveState();
    syncSettingsUI();
    toast('已恢复默认关卡设置');
  });

  document.addEventListener('pointerdown', () => ensureAudio(), { once: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && game && game.running) {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    }
  });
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

  if (name === 'home' || name === 'shop') updateGoldUI();
  if (name === 'shop') renderShop();
  if (name === 'settings') syncSettingsUI();
  if (name === 'rules') updateRulesCurrent();
}

/* ---------- 本地存档 ---------- */

function loadState() {
  const base = {
    gold: INITIAL_GOLD,
    inventory: {},
    skin: '',
    settings: { ...DEFAULT_SETTINGS },
    soundOn: true
  };

  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return base;
    return {
      gold: Number.isFinite(saved.gold) ? Math.max(0, Math.floor(saved.gold)) : INITIAL_GOLD,
      inventory: saved.inventory && typeof saved.inventory === 'object' ? { ...saved.inventory } : {},
      skin: typeof saved.skin === 'string' ? saved.skin : '',
      settings: normalizeSettings(saved.settings),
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

function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    holes: Math.round(clamp(numberOr(source.holes, DEFAULT_SETTINGS.holes), 1, MAX_HOLES)),
    stayMs: Math.round(clamp(numberOr(source.stayMs, DEFAULT_SETTINGS.stayMs), 300, 8000)),
    gapMs: Math.round(clamp(numberOr(source.gapMs, DEFAULT_SETTINGS.gapMs), 300, 8000)),
    durationSec: Math.round(clamp(numberOr(source.durationSec, DEFAULT_SETTINGS.durationSec), 10, 300))
  };
}

function numberOr(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ---------- CSV 道具读取 ---------- */

async function loadTools() {
  let text = '';
  try {
    const response = await fetch('data/tools.csv', { cache: 'no-store' });
    if (response.ok) text = await response.text();
  } catch (err) {
    // file:// 直接双击打开时浏览器会拦截 fetch，此处回退到内置副本。
  }

  const parsed = parseToolsCsv(text);
  if (!parsed.length) return;

  tools = parsed;
  if (currentView === 'shop') renderShop();
  if (currentView === 'game' && game) renderItems();
}

function parseToolsCsv(text) {
  if (!text) return [];
  const rows = parseCsvRows(text);
  if (!rows.length) return [];

  const header = rows[0].map((cell) => cell.replace(/^\uFEFF/, '').trim());
  const nameIndex = header.indexOf('tool_name');
  const priceIndex = header.indexOf('price');
  const usageIndex = header.indexOf('usage');
  if (nameIndex < 0 || priceIndex < 0) return [];

  return rows
    .slice(1)
    .filter((row) => row.some((cell) => cell.trim() !== ''))
    .map((row) => {
      const name = (row[nameIndex] || '').trim();
      return {
        name,
        price: Math.max(0, Math.floor(Number(row[priceIndex]) || 0)),
        usage: usageIndex >= 0 ? (row[usageIndex] || '').trim() : '',
        effect: TOOL_EFFECTS[name] || null
      };
    })
    .filter((tool) => tool.name);
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }

  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/* ---------- 商店 ---------- */

function renderShop() {
  if (!ui.shopList) return;
  ui.shopList.innerHTML = '';

  tools.forEach((tool) => {
    const count = state.inventory[tool.name] || 0;
    const card = document.createElement('article');
    card.className = 'shop-card';

    const icon = document.createElement('span');
    icon.className = 'shop-icon icon-' + (tool.effect || 'unknown');
    icon.textContent = tool.name.slice(0, 1);
    icon.setAttribute('aria-hidden', 'true');

    const info = document.createElement('div');
    info.className = 'shop-info';
    const title = document.createElement('h3');
    title.textContent = tool.name;
    const owned = document.createElement('span');
    owned.className = 'owned';
    owned.textContent = '持有 ' + count;
    title.appendChild(owned);
    const usage = document.createElement('p');
    usage.textContent = tool.usage || '暂无说明';
    info.append(title, usage);

    const buy = document.createElement('button');
    buy.type = 'button';
    buy.className = 'buy-btn';
    buy.textContent = tool.price + ' 金币';
    buy.disabled = state.gold < tool.price;
    buy.addEventListener('click', () => buyTool(tool));

    card.append(icon, info, buy);
    ui.shopList.appendChild(card);
  });

  updateGoldUI();
}

function buyTool(tool) {
  if (state.gold < tool.price) {
    toast('金币不足');
    return;
  }

  state.gold -= tool.price;
  state.inventory[tool.name] = (state.inventory[tool.name] || 0) + 1;
  saveState();
  playPurchase();
  renderShop();
  toast('已购买 ' + tool.name);
}

function updateGoldUI() {
  if (ui.homeGold) ui.homeGold.textContent = String(state.gold);
  if (ui.shopGold) ui.shopGold.textContent = String(state.gold);
}

/* ---------- 关卡设置 ---------- */

function handleSettingsInput() {
  state.settings = normalizeSettings({
    holes: Number(ui.rangeHoles.value),
    stayMs: Number(ui.rangeStay.value) * 1000,
    gapMs: Number(ui.rangeGap.value) * 1000,
    durationSec: Number(ui.rangeDuration.value)
  });
  saveState();
  syncSettingsUI();
}

function syncSettingsUI() {
  const settings = state.settings;
  ui.rangeHoles.value = String(settings.holes);
  ui.rangeStay.value = String(settings.stayMs / 1000);
  ui.rangeGap.value = String(settings.gapMs / 1000);
  ui.rangeDuration.value = String(settings.durationSec);

  ui.outHoles.textContent = settings.holes + ' 个';
  ui.outStay.textContent = (settings.stayMs / 1000).toFixed(1) + ' 秒';
  ui.outGap.textContent = (settings.gapMs / 1000).toFixed(1) + ' 秒';
  ui.outDuration.textContent = settings.durationSec + ' 秒';

  [ui.rangeHoles, ui.rangeStay, ui.rangeGap, ui.rangeDuration].forEach(setRangeFill);
  updateRulesCurrent();
}

function setRangeFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--fill', percent + '%');
}

function updateRulesCurrent() {
  if (!ui.rulesCurrent) return;
  const settings = state.settings;
  ui.rulesCurrent.textContent =
    '当前关卡：' +
    settings.holes +
    ' 个洞 · 停留 ' +
    (settings.stayMs / 1000).toFixed(1) +
    ' 秒 · 间隔 ' +
    (settings.gapMs / 1000).toFixed(1) +
    ' 秒 · 倒计时 ' +
    settings.durationSec +
    ' 秒';
}

/* ---------- 游戏主流程 ---------- */

function startGame() {
  hideModal();
  stopGame();

  const now = performance.now();
  const settings = state.settings;

  game = {
    running: true,
    endAt: now + settings.durationSec * 1000,
    hits: 0,
    misses: 0,
    earned: 0,
    lastHole: -1,
    nextSpawnAt: now + Math.min(600, settings.gapMs),
    moleState: 'hidden',
    moleHole: -1,
    moleHideAt: 0,
    netArmed: false
  };

  buildGrid();
  renderItems();
  updateHud();
  updateNetFlag();
  ui.timer.textContent = formatTime(game.endAt - now);
  ui.timer.classList.remove('urgent');
  setView('game');
  ensureAudio();

  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);
}

function stopGame() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  if (game) game.running = false;
  game = null;
  clearField();
  if (ui.grid) ui.grid.innerHTML = '';
  if (ui.netFlag) ui.netFlag.hidden = true;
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

  const remain = Math.max(0, game.endAt - now);
  ui.timer.textContent = formatTime(remain);
  ui.timer.classList.toggle('urgent', remain <= 10000);

  if (remain <= 0) {
    finishGame();
    return;
  }

  if (game.moleState === 'hidden' && now >= game.nextSpawnAt) {
    spawnMole(now);
  } else if (game.moleState === 'up' && now >= game.moleHideAt) {
    escapeMole(now);
  }

  if (!game || !game.running) return;
  rafId = requestAnimationFrame(tick);
}

function buildGrid() {
  ui.grid.innerHTML = '';
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < state.settings.holes; i += 1) {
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
}

function spawnMole(now) {
  const total = state.settings.holes;
  let index = 0;

  if (total > 1) {
    do {
      index = Math.floor(Math.random() * total);
    } while (index === game.lastHole);
  }

  game.lastHole = index;
  game.moleState = 'up';
  game.moleHole = index;
  game.moleHideAt = now + state.settings.stayMs;

  const hole = ui.grid.children[index];
  if (hole) hole.classList.add('up');
}

function escapeMole(now) {
  const index = game.moleHole;
  const hole = ui.grid.children[index];

  if (hole) {
    hole.classList.remove('up');
    showFloat(hole, '溜走了', 'miss');
  }

  game.moleState = 'hidden';
  game.moleHole = -1;
  game.moleHideAt = 0;
  game.misses += 1;

  playMiss();
  updateHud();

  if (game.misses >= MAX_MISSES) {
    failGame();
    return;
  }

  game.nextSpawnAt = now + state.settings.gapMs;
}

function attemptHit(index) {
  if (!game || !game.running) return;

  const now = performance.now();
  if (now >= game.endAt) {
    finishGame();
    return;
  }

  if (game.moleState === 'up' && (index === game.moleHole || game.netArmed)) {
    hitMole();
    return;
  }

  const hole = ui.grid.children[index];
  if (hole) {
    hole.classList.add('tapped');
    window.setTimeout(() => hole.classList.remove('tapped'), 230);
  }
}

function hitMole() {
  const index = game.moleHole;
  const hole = ui.grid.children[index];
  const now = performance.now();

  game.moleState = 'hidden';
  game.moleHole = -1;
  game.moleHideAt = 0;
  game.netArmed = false;
  game.hits += 1;
  game.earned += GOLD_PER_HIT;
  game.nextSpawnAt = now + state.settings.gapMs;

  state.gold += GOLD_PER_HIT;
  saveState();

  if (hole) {
    hole.classList.remove('up');
    hole.classList.add('hit');
    showFloat(hole, '+' + GOLD_PER_HIT, 'gold');
    window.setTimeout(() => hole.classList.remove('hit'), 280);
  }

  playHit();
  updateHud();
  updateGoldUI();
  updateNetFlag();
  renderItems();
}

function finishGame() {
  if (!game || !game.running) return;

  game.running = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  ui.timer.textContent = '00:00';
  ui.timer.classList.remove('urgent');
  clearField();
  updateNetFlag();
  renderItems();
  playEnd();

  const hits = game.hits;
  const earned = game.earned;

  showModal({
    kicker: 'TIME UP',
    title: '时间到',
    art: 'assets/result-success.png',
    artAlt: '结算表情插图',
    body:
      '<div class="stat-row"><span>本局命中</span><b>' + hits + ' 次</b></div>' +
      '<div class="stat-row"><span>金币收入</span><b>+' + earned + '</b></div>',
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
        label: '返回主界面',
        style: 'ghost',
        onClick: () => {
          hideModal();
          stopGame();
          setView('home');
        }
      }
    ]
  });
}

function failGame() {
  if (!game) return;

  game.running = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  clearField();
  updateNetFlag();
  renderItems();

  const hits = game.hits;
  const earned = game.earned;

  showModal({
    kicker: 'MISSED ×3',
    title: '挑战失败',
    art: 'assets/result-fail.png',
    artAlt: '失败表情插图',
    body:
      '<p>累计 3 次打空，奶蛙溜走了。</p>' +
      '<div class="stat-row"><span>本局命中</span><b>' + hits + ' 次</b></div>' +
      '<div class="stat-row"><span>金币收入</span><b>+' + earned + '</b></div>',
    actions: [
      {
        label: '去商店',
        style: 'solid',
        onClick: () => {
          hideModal();
          stopGame();
          setView('shop');
        }
      },
      {
        label: '返回主界面',
        style: 'ghost',
        onClick: () => {
          hideModal();
          stopGame();
          setView('home');
        }
      }
    ]
  });
}

function clearField() {
  if (!ui.grid) return;
  ui.grid.querySelectorAll('.hole').forEach((hole) => {
    hole.classList.remove('up', 'hit', 'tapped');
    hole.querySelectorAll('.float-text').forEach((float) => float.remove());
  });
}

function showFloat(hole, text, kind) {
  const float = document.createElement('span');
  float.className = 'float-text ' + kind;
  float.textContent = text;
  hole.appendChild(float);
  float.addEventListener('animationend', () => float.remove(), { once: true });
}

function updateHud() {
  ui.hudHits.textContent = String(game ? game.hits : 0);
  ui.hudMisses.textContent = String(game ? game.misses : 0);
  ui.hudEarned.textContent = String(game ? game.earned : 0);
}

function updateNetFlag() {
  if (!ui.netFlag) return;
  ui.netFlag.hidden = !(game && game.running && game.netArmed);
}

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}

/* ---------- 道具 ---------- */

function renderItems() {
  if (!ui.itemBar) return;
  ui.itemBar.innerHTML = '';

  tools.forEach((tool) => {
    const count = state.inventory[tool.name] || 0;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'item-btn';
    button.dataset.tool = tool.name;
    button.disabled = !game || !game.running || count <= 0;
    if (count <= 0) button.classList.add('is-empty');
    if (game && game.running && game.netArmed && tool.effect === 'net') {
      button.classList.add('armed');
    }

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = String(count);

    const name = document.createElement('strong');
    name.textContent = tool.name;

    const sub = document.createElement('small');
    sub.textContent = TOOL_SHORT[tool.effect] || '道具';

    button.append(badge, name, sub);
    button.addEventListener('click', () => useTool(tool));
    ui.itemBar.appendChild(button);
  });
}

function useTool(tool) {
  if (!game || !game.running) return;

  const now = performance.now();
  if (now >= game.endAt) {
    finishGame();
    return;
  }

  const count = state.inventory[tool.name] || 0;
  if (count <= 0) return;

  if (tool.effect === 'net') {
    if (game.netArmed) {
      toast('天罗地网已经待命');
      return;
    }
  } else if (tool.effect === 'revive') {
    if (game.misses === 0) {
      toast('还有 3 次机会，暂时不用复活');
      return;
    }
  } else if (tool.effect !== 'freeze') {
    toast('该道具暂不可用');
    return;
  }

  state.inventory[tool.name] = count - 1;
  saveState();

  if (tool.effect === 'net') {
    game.netArmed = true;
    toast('天罗地网已布下：下一次命中必中');
    playUse();
  } else if (tool.effect === 'revive') {
    game.misses = 0;
    toast('已重新获得 3 次机会');
    playUse();
  } else {
    game.endAt += FREEZE_BONUS_MS;
    ui.timer.textContent = formatTime(game.endAt - now);
    ui.timer.classList.remove('urgent');
    toast('倒计时 +10 秒');
    playUse();
  }

  updateHud();
  updateNetFlag();
  renderItems();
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
  const skin = state.skin || DEFAULT_SKIN;
  document.querySelectorAll('.mole').forEach((mole) => {
    const image = mole.querySelector('.mole-skin');
    if (!image) return;
    if (image.getAttribute('src') !== skin) image.src = skin;
    mole.classList.add('has-skin');
  });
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

function playHit() {
  playTone({ freq: 880, to: 1320, duration: 0.09, type: 'square', volume: 0.055 });
  playTone({ freq: 1320, start: 0.055, duration: 0.11, type: 'triangle', volume: 0.075 });
}

function playMiss() {
  playTone({ freq: 300, to: 140, duration: 0.28, type: 'sawtooth', volume: 0.035 });
  playTone({ freq: 190, to: 90, start: 0.07, duration: 0.3, type: 'sine', volume: 0.06 });
}

function playEnd() {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
    playTone({ freq, start: index * 0.13, duration: 0.22, type: 'triangle', volume: 0.07 });
  });
}

function playPurchase() {
  playTone({ freq: 988, duration: 0.07, type: 'square', volume: 0.05 });
  playTone({ freq: 1319, start: 0.07, duration: 0.13, type: 'square', volume: 0.05 });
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
