'use strict';

/* ---------- 奶蛙软体形变：2D Verlet 轮廓 + 气压约束 ---------- */

(function () {
  const SEGMENTS = 32;
  const STEP_MS = 1000 / 120;

  const DEFAULTS = {
    gravity: 1200,
    damping: 0.99,
    pressure: 1.0,
    edgeStiffness: 1.0,
    shapeStiffness: 0.12,
    iterations: 3,
    spawnImpulse: 200,
    spawnPuff: 120,
    hitImpulse: 420,
    dentDepth: 0.24,
    dentRadius: 0.34,
    dentStrength: 1.0,
    floor: 0.99
  };

  const params = Object.assign({}, DEFAULTS);

  const SLIDERS = [
    ['gravity', '重力', 0, 4000, 50],
    ['damping', '阻尼', 0.9, 1, 0.001],
    ['pressure', '气压', 0, 3, 0.05],
    ['edgeStiffness', '边缘刚度', 0, 1, 0.05],
    ['shapeStiffness', '形状记忆', 0, 0.5, 0.01],
    ['iterations', '迭代次数', 1, 8, 1],
    ['spawnImpulse', '弹出冲量', 0, 800, 10],
    ['spawnPuff', '弹出膨胀', 0, 600, 10],
    ['hitImpulse', '打击冲量', 0, 1200, 10],
    ['dentDepth', '凹陷深度', 0, 0.6, 0.01],
    ['dentRadius', '凹陷半径', 0.1, 0.8, 0.01],
    ['dentStrength', '凹陷强度', 0, 2, 0.05],
    ['floor', '地面位置', 0.8, 1.01, 0.01]
  ];

  let shapes = [];
  let skinSrc = '';
  let skinImg = null;
  let skinReady = false;
  let acc = 0;
  let panel = null;

  /* ---------- 小工具 ---------- */

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function clonePoint(p) {
    return { x: p.x, y: p.y };
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  /* ---------- 几何：基础椭圆轮廓与静止形态 ---------- */

  function buildBase(W, H) {
    const pts = [];
    const cx = W / 2;
    const cy = H * 0.52;
    const rx = W * 0.48;
    const ry = H * 0.46;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const a = (i / SEGMENTS) * Math.PI * 2 - Math.PI / 2;
      pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
    return pts;
  }

  function recomputeRest(shape) {
    const rest = shape.rest;
    const N = rest.length;
    let area = 0;
    const lens = new Array(N);
    for (let i = 0; i < N; i += 1) {
      const a = rest[i];
      const b = rest[(i + 1) % N];
      lens[i] = Math.hypot(b.x - a.x, b.y - a.y);
      area += a.x * b.y - b.x * a.y;
    }
    shape.restLen = lens;
    shape.area0 = Math.abs(area) / 2;
  }

  function rebuildRest(shape) {
    if (!shape.base) return;
    shape.rest = shape.base.map(clonePoint);
    const dents = shape.dents.slice();
    shape.dents = [];
    for (let i = 0; i < dents.length; i += 1) {
      applyDentRest(shape, dents[i].u, dents[i].v);
      shape.dents.push(dents[i]);
    }
    recomputeRest(shape);
  }

  /* 命中点处的静止形态被永久压进去：凹陷不回弹 */
  function applyDentRest(shape, u, v) {
    const W = shape.W;
    const H = shape.H;
    const hx = u * W;
    const hy = v * H;
    const R = params.dentRadius * Math.min(W, H);
    const D = params.dentDepth * Math.min(W, H) * params.dentStrength;
    if (!(D > 0)) return;

    let nx = W / 2 - hx;
    let ny = H / 2 - hy;
    const nlen = Math.hypot(nx, ny);
    if (nlen > 0.001) {
      nx /= nlen;
      ny /= nlen;
    } else {
      nx = 0;
      ny = 1;
    }

    for (let i = 0; i < shape.rest.length; i += 1) {
      const p = shape.rest[i];
      const d = Math.hypot(p.x - hx, p.y - hy);
      if (d < R) {
        const s = smooth(1 - d / R);
        p.x += nx * D * s;
        p.y += ny * D * s;
      }
    }
  }

  /* ---------- 尺寸与贴图 ---------- */

  function ensureGeometry(shape) {
    const W = shape.moleEl.clientWidth;
    const H = shape.moleEl.clientHeight;
    if (!W || !H) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (W === shape.W && H === shape.H && dpr === shape.dpr) return true;

    shape.W = W;
    shape.H = H;
    shape.dpr = dpr;
    shape.canvas.width = Math.round(W * dpr);
    shape.canvas.height = Math.round(H * dpr);

    shape.base = buildBase(W, H);
    shape.rest = shape.base.map(clonePoint);
    recomputeRest(shape);

    const dents = shape.dents.slice();
    shape.dents = [];
    for (let i = 0; i < dents.length; i += 1) {
      applyDentRest(shape, dents[i].u, dents[i].v);
      shape.dents.push(dents[i]);
    }
    recomputeRest(shape);

    shape.pos = shape.rest.map(clonePoint);
    shape.prev = shape.rest.map(clonePoint);
    shape.textureNormal = buildTexture(shape, false);
    shape.textureHit = buildTexture(shape, true);
    return true;
  }

  function buildTexture(shape, hit) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(shape.W * shape.dpr));
    c.height = Math.max(1, Math.round(shape.H * shape.dpr));
    const ctx = c.getContext('2d');
    ctx.setTransform(shape.dpr, 0, 0, shape.dpr, 0, 0);
    drawDefaultMole(ctx, shape.W, shape.H, hit);
    return c;
  }

  function drawEar(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#744a29';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(56, 30, 14, 0.42)';
    ctx.stroke();
  }

  function drawEye(ctx, cx, cy, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBar(ctx, x, y, w, h) {
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + r, r, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fill();
  }

  /* 按现有 .mole-default 的 CSS 外观重画一份默认脸 */
  function drawDefaultMole(ctx, W, H, hit) {
    const bodyGrad = ctx.createRadialGradient(
      W * 0.36,
      H * 0.26,
      W * 0.02,
      W * 0.36,
      H * 0.26,
      Math.hypot(W * 0.64, H * 0.74)
    );
    if (hit) {
      bodyGrad.addColorStop(0, '#d9a878');
      bodyGrad.addColorStop(0.58, '#a26c40');
      bodyGrad.addColorStop(1, '#6a4324');
    } else {
      bodyGrad.addColorStop(0, '#bc8a5d');
      bodyGrad.addColorStop(0.58, '#8d5c35');
      bodyGrad.addColorStop(1, '#5e391e');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, W, H);

    const earR = 0.13 * W;
    const earY = 0.16 * H;
    drawEar(ctx, 0.14 * W, earY, earR);
    drawEar(ctx, 0.86 * W, earY, earR);

    const fx = 0.12 * W;
    const fy = 0.24 * H;
    const fw = 0.76 * W;
    const fh = 0.70 * H;
    const faceGrad = ctx.createRadialGradient(
      fx + fw * 0.5,
      fy + fh * 0.22,
      fw * 0.02,
      fx + fw * 0.5,
      fy + fh * 0.22,
      Math.hypot(fw * 0.5, fh * 0.78)
    );
    faceGrad.addColorStop(0, '#e9c9a1');
    faceGrad.addColorStop(0.76, '#cfa273');
    faceGrad.addColorStop(1, '#cfa273');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(fx + fw / 2, fy + fh / 2, fw / 2, fh / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    const eyeW = 0.15 * fw;
    const eyeH = eyeW * 1.12;
    const eyeTop = fy + 0.27 * fh;
    const eyeLx = fx + 0.23 * fw;
    const eyeRx = fx + fw - 0.23 * fw - eyeW;
    ctx.fillStyle = '#2b170c';
    if (hit) {
      const y = eyeTop + eyeH * 0.95;
      drawEye(ctx, eyeLx + eyeW / 2, y, eyeW * 0.54, eyeW * 0.16);
      drawEye(ctx, eyeRx + eyeW / 2, y, eyeW * 0.54, eyeW * 0.16);
    } else {
      const y = eyeTop + eyeH / 2;
      drawEye(ctx, eyeLx + eyeW / 2, y, eyeW / 2, eyeH / 2);
      drawEye(ctx, eyeRx + eyeW / 2, y, eyeW / 2, eyeH / 2);
    }

    const sw = 0.42 * fw;
    const sh = 0.27 * fh;
    const sx = fx + fw / 2;
    const sy = fy + fh - 0.11 * fh - sh / 2;
    ctx.fillStyle = '#f6ddbf';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sw / 2, sh / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3a1d0e';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sw * 0.2, sh * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();

    const mw = (hit ? 0.22 : 0.14) * W;
    const mh = 0.04 * H;
    ctx.fillStyle = hit ? 'rgba(58, 29, 14, 0.7)' : 'rgba(58, 29, 14, 0.55)';
    drawBar(ctx, W / 2 - mw / 2, 0.89 * H, mw, mh);
  }

  function drawCover(ctx, img, W, H) {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    if (!iw || !ih) return;
    const scale = Math.max(W / iw, H / ih);
    const sw = W / scale;
    const sh = H / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  }

  function drawTexture(ctx, shape, hit) {
    const W = shape.W;
    const H = shape.H;
    if (skinReady && skinImg) {
      drawCover(ctx, skinImg, W, H);
      return;
    }
    const tex = hit ? shape.textureHit : shape.textureNormal;
    if (tex) ctx.drawImage(tex, 0, 0, W, H);
  }

  /* ---------- 物理 ---------- */

  function solveEdges(shape) {
    const pos = shape.pos;
    const lens = shape.restLen;
    const N = pos.length;
    const k = params.edgeStiffness * 0.5;
    for (let i = 0; i < N; i += 1) {
      const j = (i + 1) % N;
      const a = pos[i];
      const b = pos[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = ((d - lens[i]) / d) * k;
      dx *= diff;
      dy *= diff;
      a.x += dx;
      a.y += dy;
      b.x -= dx;
      b.y -= dy;
    }
  }

  function solvePressure(shape) {
    const pos = shape.pos;
    const N = pos.length;
    let area = 0;
    let cx = 0;
    let cy = 0;
    let perim = 0;
    for (let i = 0; i < N; i += 1) {
      const a = pos[i];
      const b = pos[(i + 1) % N];
      area += a.x * b.y - b.x * a.y;
      perim += Math.hypot(b.x - a.x, b.y - a.y);
      cx += a.x;
      cy += a.y;
    }
    area = Math.abs(area) / 2;
    cx /= N;
    cy /= N;
    if (!(perim > 0.0001)) return;
    const amount = ((shape.area0 - area) / perim) * params.pressure;
    for (let i = 0; i < N; i += 1) {
      const prev = pos[(i - 1 + N) % N];
      const next = pos[(i + 1) % N];
      const p = pos[i];
      let nx = next.y - prev.y;
      let ny = prev.x - next.x;
      const len = Math.hypot(nx, ny) || 0.0001;
      nx /= len;
      ny /= len;
      if ((p.x - cx) * nx + (p.y - cy) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      p.x += nx * amount;
      p.y += ny * amount;
    }
  }

  function stepShape(shape, dt) {
    const N = shape.pos.length;
    const pos = shape.pos;
    const prev = shape.prev;
    const rest = shape.rest;
    const gdt = params.gravity * dt * dt;

    for (let i = 0; i < N; i += 1) {
      const p = pos[i];
      const pp = prev[i];
      const vx = (p.x - pp.x) * params.damping;
      const vy = (p.y - pp.y) * params.damping;
      pp.x = p.x;
      pp.y = p.y;
      p.x += vx;
      p.y += vy + gdt;
    }

    const iters = Math.max(1, params.iterations | 0);
    for (let k = 0; k < iters; k += 1) {
      solveEdges(shape);
      solvePressure(shape);
    }

    const ks = params.shapeStiffness;
    if (ks > 0) {
      for (let i = 0; i < N; i += 1) {
        pos[i].x += (rest[i].x - pos[i].x) * ks;
        pos[i].y += (rest[i].y - pos[i].y) * ks;
      }
    }

    const floorY = shape.H * params.floor;
    for (let i = 0; i < N; i += 1) {
      if (pos[i].y > floorY) pos[i].y = floorY;
    }
  }

  /* ---------- 对外动作 ---------- */

  function spawn(index, isDecoy) {
    const shape = shapes[index];
    if (!shape) return;
    if (!ensureGeometry(shape)) return;
    const W = shape.W;
    const H = shape.H;
    const cx = W / 2;
    const cy = H / 2;
    const dt = STEP_MS / 1000;
    const pos = shape.pos;
    const prev = shape.prev;
    const puff = isDecoy ? params.spawnPuff * 0.6 : params.spawnPuff;
    const up = isDecoy ? params.spawnImpulse * 0.5 : params.spawnImpulse;

    for (let i = 0; i < pos.length; i += 1) {
      let dx = pos[i].x - cx;
      let dy = pos[i].y - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const vx = dx * puff;
      const vy = dy * puff * 0.45 - up;
      prev[i].x -= vx * dt;
      prev[i].y -= vy * dt;
    }
  }

  function hit(index, point) {
    const shape = shapes[index];
    if (!shape) return;
    if (!ensureGeometry(shape)) return;
    const W = shape.W;
    const H = shape.H;
    const u = point && Number.isFinite(point.u) ? clamp(point.u, 0, 1) : 0.5;
    const v = point && Number.isFinite(point.v) ? clamp(point.v, 0, 1) : 0.5;

    applyDentRest(shape, u, v);
    shape.dents.push({ u, v });
    recomputeRest(shape);

    const hx = u * W;
    const hy = v * H;
    let nx = W / 2 - hx;
    let ny = H / 2 - hy;
    const nlen = Math.hypot(nx, ny);
    if (nlen > 0.001) {
      nx /= nlen;
      ny /= nlen;
    } else {
      nx = 0;
      ny = 1;
    }

    const R = params.dentRadius * Math.min(W, H);
    const dt = STEP_MS / 1000;
    const pos = shape.pos;
    const prev = shape.prev;
    for (let i = 0; i < pos.length; i += 1) {
      const d = Math.hypot(pos[i].x - hx, pos[i].y - hy);
      if (d < R) {
        const s = smooth(1 - d / R);
        const imp = params.hitImpulse * s;
        prev[i].x -= nx * imp * dt;
        prev[i].y -= ny * imp * dt;
      }
    }
  }

  /* ---------- 绘制 ---------- */

  function drawShape(shape) {
    if (!ensureGeometry(shape)) return;
    const ctx = shape.ctx;
    const W = shape.W;
    const H = shape.H;
    const pos = shape.pos;
    ctx.setTransform(shape.dpr, 0, 0, shape.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pos[0].x, pos[0].y);
    for (let i = 1; i < pos.length; i += 1) ctx.lineTo(pos[i].x, pos[i].y);
    ctx.closePath();

    ctx.save();
    ctx.shadowColor = 'rgba(43, 33, 24, 0.28)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = 'rgba(43, 33, 24, 0.25)';
    ctx.fill();
    ctx.restore();

    ctx.clip();
    const hitState = shape.hole.classList.contains('hit');
    drawTexture(ctx, shape, hitState);
    ctx.restore();
  }

  function createShape(hole, index) {
    const moleEl = hole.querySelector('.mole');
    if (!moleEl) return null;
    let canvas = moleEl.querySelector('.mole-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'mole-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      moleEl.appendChild(canvas);
    }
    moleEl.classList.add('has-canvas');
    return {
      index,
      hole,
      moleEl,
      canvas,
      ctx: canvas.getContext('2d'),
      W: 0,
      H: 0,
      dpr: 0,
      base: null,
      rest: null,
      restLen: null,
      area0: 0,
      pos: null,
      prev: null,
      textureNormal: null,
      textureHit: null,
      dents: []
    };
  }

  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.className = 'mv-panel';
    panel.hidden = true;

    const title = document.createElement('div');
    title.className = 'mv-panel-title';
    title.textContent = '奶蛙形变调试（` 开关）';
    panel.appendChild(title);

    SLIDERS.forEach((def) => {
      const key = def[0];
      const label = def[1];
      const row = document.createElement('label');
      row.className = 'mv-row';
      const name = document.createElement('span');
      name.textContent = label;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def[2]);
      input.max = String(def[3]);
      input.step = String(def[4]);
      input.value = String(params[key]);
      const out = document.createElement('output');
      out.textContent = formatNum(params[key]);
      input.addEventListener('input', () => {
        params[key] = Number(input.value);
        out.textContent = formatNum(params[key]);
        if (key === 'dentDepth' || key === 'dentRadius' || key === 'dentStrength') {
          refreshAllDents();
        }
      });
      row.appendChild(name);
      row.appendChild(input);
      row.appendChild(out);
      panel.appendChild(row);
    });

    const actions = document.createElement('div');
    actions.className = 'mv-actions';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.textContent = '清除凹陷';
    clearBtn.addEventListener('click', () => {
      shapes.forEach((s) => {
        if (!s) return;
        s.dents = [];
        rebuildRest(s);
      });
    });
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = '恢复默认';
    resetBtn.addEventListener('click', () => {
      Object.assign(params, DEFAULTS);
      syncPanel();
      shapes.forEach((s) => {
        if (!s) return;
        s.dents = [];
        rebuildRest(s);
      });
    });
    actions.appendChild(clearBtn);
    actions.appendChild(resetBtn);
    panel.appendChild(actions);

    document.body.appendChild(panel);
    return panel;
  }

  function formatNum(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '';
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
  }

  function syncPanel() {
    if (!panel) return;
    const inputs = panel.querySelectorAll('input[type="range"]');
    inputs.forEach((input, i) => {
      const key = SLIDERS[i][0];
      input.value = String(params[key]);
      const out = input.parentNode.querySelector('output');
      if (out) out.textContent = formatNum(params[key]);
    });
  }

  function togglePanel() {
    const p = ensurePanel();
    p.hidden = !p.hidden;
    if (!p.hidden) syncPanel();
  }

  function refreshAllDents() {
    shapes.forEach((s) => {
      if (!s) return;
      rebuildRest(s);
    });
  }

  /* ---------- 生命周期 ---------- */

  function attachGrid(grid) {
    shapes = [];
    acc = 0;
    const holes = grid.querySelectorAll('.hole');
    for (let i = 0; i < holes.length; i += 1) {
      shapes[i] = createShape(holes[i], i);
    }
  }

  function detach() {
    shapes = [];
    acc = 0;
  }

  function setSkin(src) {
    if (!src) {
      skinSrc = '';
      skinImg = null;
      skinReady = false;
      return;
    }
    if (src === skinSrc) return;
    skinSrc = src;
    skinReady = false;
    const img = new Image();
    img.onload = () => {
      skinImg = img;
      skinReady = true;
    };
    img.onerror = () => {
      skinImg = null;
      skinReady = false;
    };
    img.src = src;
  }

  function update(deltaMs) {
    if (!shapes.length) return;
    for (let i = 0; i < shapes.length; i += 1) {
      if (shapes[i]) ensureGeometry(shapes[i]);
    }

    acc += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (acc >= STEP_MS && steps < 8) {
      for (let i = 0; i < shapes.length; i += 1) {
        if (shapes[i] && shapes[i].pos) stepShape(shapes[i], STEP_MS / 1000);
      }
      acc -= STEP_MS;
      steps += 1;
    }
    if (acc > STEP_MS) acc = 0;

    for (let i = 0; i < shapes.length; i += 1) {
      if (shapes[i]) drawShape(shapes[i]);
    }
  }

  function resetDents() {
    shapes.forEach((s) => {
      if (!s) return;
      s.dents = [];
      rebuildRest(s);
    });
  }

  /* ---------- 调试快捷键：` ---------- */

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Backquote' || event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = (event.target && event.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    event.preventDefault();
    togglePanel();
  });

  window.MoleFX = {
    params,
    attachGrid,
    detach,
    setSkin,
    update,
    spawn,
    hit,
    resetDents
  };
})();
