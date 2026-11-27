/**
 * background.js — Canvas 星空 / 星云 / 流星
 * 三层视差星点 + 预绘制星云 + 偶发流星；页面隐藏时自动暂停。
 */

const DPR_CAP = 2;

export class Starfield {
  constructor(canvas, { motion = true, onFps = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.motion = motion;
    this.onFps = onFps;

    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.stars = [];
    this.meteors = [];
    this.nebula = null;
    this.raf = 0;
    this.running = false;
    this.lastT = 0;
    this.frames = 0;
    this.fpsTimer = 0;

    this._onResize = this._onResize.bind(this);
    this._loop = this._loop.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
  }

  start() {
    this._onResize();
    window.addEventListener('resize', this._onResize, { passive: true });
    document.addEventListener('visibilitychange', this._onVisibility);
    this.running = true;
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibility);
  }

  setMotion(enabled) {
    this.motion = enabled;
    if (!enabled) this.meteors.length = 0;
  }

  _onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
    } else if (this.running) {
      this.lastT = performance.now();
      this.raf = requestAnimationFrame(this._loop);
    }
  }

  _onResize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this._buildStars();
    this.nebula = this._buildNebula();
    this._render(0);
  }

  _buildStars() {
    const area = this.w * this.h;
    const count = Math.min(420, Math.round(area / 4200));
    this.stars = Array.from({ length: count }, () => {
      const depth = Math.random();               // 0 远 → 1 近
      return {
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 0.4 + depth * 1.5,
        depth,
        a: 0.25 + Math.random() * 0.6,
        tw: Math.random() * Math.PI * 2,
        twSpeed: 0.4 + Math.random() * 1.4,
        hue: Math.random() < 0.12 ? 205 : 0,
      };
    });
  }

  _buildNebula() {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.floor(this.w / 3));
    c.height = Math.max(2, Math.floor(this.h / 3));
    const g = c.getContext('2d');

    g.fillStyle = '#05050a';
    g.fillRect(0, 0, c.width, c.height);

    const blobs = [
      { x: 0.24, y: 0.32, r: 0.62, color: '59,130,246', a: 0.30 },
      { x: 0.72, y: 0.24, r: 0.50, color: '34,211,238', a: 0.18 },
      { x: 0.58, y: 0.78, r: 0.66, color: '99,102,241', a: 0.22 },
      { x: 0.90, y: 0.60, r: 0.38, color: '236,72,153', a: 0.09 },
    ];

    for (const b of blobs) {
      const rad = Math.max(c.width, c.height) * b.r;
      const grad = g.createRadialGradient(b.x * c.width, b.y * c.height, 0, b.x * c.width, b.y * c.height, rad);
      grad.addColorStop(0, `rgba(${b.color},${b.a})`);
      grad.addColorStop(0.55, `rgba(${b.color},${b.a * 0.32})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
    }
    return c;
  }

  _spawnMeteor() {
    const fromLeft = Math.random() < 0.5;
    return {
      x: fromLeft ? -80 : this.w + 80,
      y: Math.random() * this.h * 0.55,
      vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 5),
      vy: 2.4 + Math.random() * 2.6,
      life: 0,
      maxLife: 90 + Math.random() * 60,
      len: 90 + Math.random() * 120,
    };
  }

  _render(t) {
    const { ctx, w, h } = this;
    if (!w || !h) return;

    // 背景星云（缓慢偏移，制造视差）
    ctx.fillStyle = '#05050a';
    ctx.fillRect(0, 0, w, h);

    if (this.nebula) {
      const drift = this.motion ? Math.sin(t / 22000) * 10 : 0;
      const scale = 1.06;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(
        this.nebula,
        -w * (scale - 1) / 2 + drift,
        -h * (scale - 1) / 2,
        w * scale,
        h * scale,
      );
      ctx.globalAlpha = 1;
    }

    // 星点
    for (const s of this.stars) {
      if (this.motion) {
        s.tw += 0.012 * s.twSpeed;
        s.x += (0.06 + s.depth * 0.22);
        if (s.x > w + 8) { s.x = -8; s.y = Math.random() * h; }
      }
      const alpha = s.a * (this.motion ? 0.55 + 0.45 * Math.sin(s.tw) : 0.8);
      ctx.beginPath();
      ctx.fillStyle = s.hue
        ? `rgba(150,200,255,${alpha.toFixed(3)})`
        : `rgba(248,250,252,${alpha.toFixed(3)})`;
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 流星
    if (this.motion) {
      if (Math.random() < 0.0025 && this.meteors.length < 2) this.meteors.push(this._spawnMeteor());

      for (let i = this.meteors.length - 1; i >= 0; i--) {
        const m = this.meteors[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life += 1;

        const fade = Math.sin((m.life / m.maxLife) * Math.PI);
        const tailX = m.x - m.vx * (m.len / 10);
        const tailY = m.y - m.vy * (m.len / 10);

        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        grad.addColorStop(0, `rgba(200,230,255,${(0.85 * fade).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(120,180,255,0)');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        if (m.life > m.maxLife) this.meteors.splice(i, 1);
      }
    }
  }

  _loop(now) {
    if (!this.running) return;
    const dt = now - this.lastT;

    // 限制到 ~60fps，省电（高刷屏下累积到 14ms 才画一帧）
    if (dt >= 14) {
      this.lastT = now;
      this._render(now);
      this.frames++;
      this.fpsTimer += dt;

      if (this.fpsTimer >= 1000) {
        const fps = Math.round((this.frames * 1000) / this.fpsTimer);
        this.onFps?.(fps);
        this.frames = 0;
        this.fpsTimer = 0;
      }
    }
    this.raf = requestAnimationFrame(this._loop);
  }
}
