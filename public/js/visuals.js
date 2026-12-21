// 背景氛围（飘灰、代码雨、悬浮线框方块、祷告光粒）与“聆听窗”声波条。

const prefersReducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const GLYPHS = ['祷', '空', '听', '序', '静', '光', '0', '1', 'Σ', 'Λ', '·', '+', '無', '聲'];
const rand = (min, max) => min + Math.random() * (max - min);

/* ------------------------------------------------------------------ */
/* 背景氛围                                                             */
/* ------------------------------------------------------------------ */

export class AmbientBackdrop {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.reduced = prefersReducedMotion();
    this.ash = [];
    this.columns = [];
    this.cubes = [];
    this.guests = []; // 正在升向“无像”的祷告光粒

    this._last = 0;
    this._raf = 0;
    this._tick = this._tick.bind(this);
    this.resize = this.resize.bind(this);

    this.resize();
    window.addEventListener('resize', this.resize, { passive: true });

    if (this.reduced) {
      this._draw(0);
    } else {
      this._raf = requestAnimationFrame(this._tick);
    }
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._seed();
    if (this.reduced) this._draw(0);
  }

  _seed() {
    const { width, height } = this;
    const compact = width < 760;

    // 飘灰：白色小方块 + 少量灰色尘点
    const ashCount = Math.round(Math.max(22, Math.min(64, (width * height) / 26000)));
    this.ash = Array.from({ length: ashCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: rand(2, compact ? 5 : 7),
      speed: rand(7, 22),
      drift: rand(-8, 8),
      phase: rand(0, Math.PI * 2),
      spin: rand(-0.8, 0.8),
      rot: rand(0, Math.PI),
      alpha: rand(0.3, 0.85),
      dark: i % 6 === 0,
    }));

    // 代码雨：贴近边缘的几列低对比字符
    const ratios = compact
      ? [0.03, 0.94, 0.08, 0.9]
      : [0.025, 0.085, 0.22, 0.385, 0.61, 0.74, 0.905, 0.965];
    this.columns = ratios.map((ratio, i) => {
      const length = Math.floor(rand(compact ? 8 : 11, compact ? 14 : 20));
      return {
        x: ratio * width,
        y: rand(-30, height * 0.45),
        len: length,
        size: compact ? 10 : 11,
        lineH: compact ? 16 : 17,
        alpha: rand(0.075, 0.14),
        speed: rand(0.35, 0.8),
        glyphs: Array.from({ length }, () => Math.floor(rand(0, GLYPHS.length))),
        offset: rand(0, 10),
        phase: rand(0, 6.28),
        seed: i * 37.17,
      };
    });

    // 悬浮线框方块
    const cubeCount = compact ? 2 : 5;
    this.cubes = Array.from({ length: cubeCount }, (_, i) => ({
      x: rand(0.06, 0.94) * width,
      y: rand(0.1, 0.9) * height,
      size: rand(compact ? 9 : 12, compact ? 16 : 24),
      vx: rand(-5, 5),
      vy: rand(-7, 3),
      ax: rand(0, 6.28),
      ay: rand(0, 6.28),
      az: rand(0, 6.28),
      sx: rand(-0.25, 0.25),
      sy: rand(-0.3, 0.3),
      alpha: rand(0.08, 0.16) * (i % 2 === 0 ? 1 : 0.75),
    }));
  }

  _tick(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, this._last ? t - this._last : 0.016);
    this._last = t;
    this._draw(t, dt);
    this._raf = requestAnimationFrame(this._tick);
  }

  _draw(t, dt = 0) {
    const ctx = this.ctx;
    const { width, height } = this;
    if (!ctx || !width || !height) return;
    ctx.clearRect(0, 0, width, height);

    // 1) 代码雨
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const col of this.columns) {
      ctx.font = `700 ${col.size}px "JetBrains Mono", Consolas, "Microsoft YaHei", monospace`;
      const shift = dt ? Math.floor(t * col.speed + col.offset) : 0;
      const yBase = col.y + (dt ? Math.sin(t * 0.18 + col.phase) * 10 : 0);
      for (let i = 0; i < col.len; i += 1) {
        const glyphIndex = col.glyphs[(i + shift) % col.len];
        const fade = (i + 1) / col.len;
        ctx.fillStyle = `rgba(11, 12, 15, ${(col.alpha * (0.25 + fade * 0.75)).toFixed(3)})`;
        ctx.fillText(GLYPHS[glyphIndex], col.x, yBase + i * col.lineH);
      }
    }
    ctx.restore();

    // 2) 悬浮线框方块
    for (const cube of this.cubes) {
      if (dt) {
        cube.x += cube.vx * dt;
        cube.y += cube.vy * dt;
        cube.ax += cube.sx * dt;
        cube.ay += cube.sy * dt;
        if (cube.x < -40) cube.x = width + 40;
        if (cube.x > width + 40) cube.x = -40;
        if (cube.y < -40) cube.y = height + 40;
        if (cube.y > height + 40) cube.y = -40;
      }
      this._drawCube(ctx, cube);
    }

    // 3) 飘灰
    for (const p of this.ash) {
      if (dt) {
        p.y += p.speed * dt;
        p.x += (p.drift + Math.sin(t * 0.6 + p.phase) * 6) * dt;
        p.rot += p.spin * dt;
        if (p.y > height + 12) {
          p.y = -12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.dark) {
        ctx.fillStyle = `rgba(11, 12, 15, ${(p.alpha * 0.14).toFixed(3)})`;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size * 0.6, p.size * 0.6);
      } else {
        ctx.shadowColor = 'rgba(11, 12, 15, 0.22)';
        ctx.shadowBlur = 2;
        ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha.toFixed(3)})`;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.72);
      }
      ctx.restore();
    }

    // 4) 祷告光粒
    if (this.guests.length) {
      this._drawGuests(ctx, t, dt);
    }
  }

  _drawCube(ctx, cube) {
    const s = cube.size;
    const { ax, ay, az } = cube;
    const cosX = Math.cos(ax); const sinX = Math.sin(ax);
    const cosY = Math.cos(ay); const sinY = Math.sin(ay);
    const cosZ = Math.cos(az); const sinZ = Math.sin(az);
    const verts = [];
    for (let i = 0; i < 8; i += 1) {
      let x = i & 1 ? s : -s;
      let y = i & 2 ? s : -s;
      let z = i & 4 ? s : -s;
      // rotate X
      let ty = y * cosX - z * sinX;
      let tz = y * sinX + z * cosX;
      y = ty; z = tz;
      // rotate Y
      let tx = x * cosY + z * sinY;
      tz = -x * sinY + z * cosY;
      x = tx; z = tz;
      // rotate Z
      tx = x * cosZ - y * sinZ;
      ty = x * sinZ + y * cosZ;
      x = tx; y = ty;
      verts.push([cube.x + x, cube.y + y, z]);
    }
    const edges = [
      [0, 1], [2, 3], [4, 5], [6, 7],
      [0, 2], [1, 3], [4, 6], [5, 7],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(11, 12, 15, ${cube.alpha.toFixed(3)})`;
    ctx.beginPath();
    for (const [a, b] of edges) {
      ctx.moveTo(verts[a][0], verts[a][1]);
      ctx.lineTo(verts[b][0], verts[b][1]);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** 从起点矩形撒出一把彩色小方块，沿弧线飞向“无像”中心。 */
  burst({ fromRect, target, colors = ['#B7A6E3', '#A5D6C5', '#EBD99B', '#F0B4AA', '#F6F4EF'] }) {
    if (this.reduced) {
      return { count: 0, duration: 0 };
    }
    const count = 26;
    let maxDelay = 0;
    for (let i = 0; i < count; i += 1) {
      const delay = rand(0, 0.22);
      maxDelay = Math.max(maxDelay, delay);
      const sx = fromRect.left + rand(0.15, 0.85) * fromRect.width;
      const sy = fromRect.top + rand(0.2, 0.8) * fromRect.height;
      const tx = target.x + rand(-10, 10);
      const ty = target.y + rand(-18, 18);
      const dx = tx - sx;
      const dy = ty - sy;
      const nx = -dy; const ny = dx;
      const len = Math.hypot(nx, ny) || 1;
      const bend = rand(-1, 1) * Math.min(110, len * 0.2);
      this.guests.push({
        sx, sy, tx, ty,
        cx: (sx + tx) / 2 + (nx / len) * bend,
        cy: (sy + ty) / 2 + (ny / len) * bend - 24,
        t: -delay,
        dur: rand(0.75, 1.2),
        size: rand(4, 8.5),
        color: colors[i % colors.length],
        rot: rand(0, 6.28),
        vr: rand(-4, 4),
        phase: rand(0, 6.28),
        arrived: false,
      });
    }
    return { count, duration: 1.05 + maxDelay };
  }

  _drawGuests(ctx, t, dt) {
    for (let i = this.guests.length - 1; i >= 0; i -= 1) {
      const g = this.guests[i];
      g.t += dt / g.dur;
      if (g.t < 0) continue;
      const p = Math.min(1, g.t);
      const u = 1 - p;
      const x = u * u * g.sx + 2 * u * p * g.cx + p * p * g.tx;
      const y = u * u * g.sy + 2 * u * p * g.cy + p * p * g.ty;
      const scale = (1 - p * 0.72) * (1 + Math.sin(p * Math.PI) * 0.25);
      const wobble = Math.sin(t * 9 + g.phase) * 0.35;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(g.rot + g.vr * p + wobble);
      ctx.globalAlpha = p > 0.86 ? Math.max(0, (1 - p) / 0.14) : 1;
      ctx.fillStyle = g.color;
      ctx.strokeStyle = 'rgba(11,12,15,0.55)';
      ctx.lineWidth = 1;
      const size = g.size * scale;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
      if (p >= 1) {
        this.guests.splice(i, 1);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 聆听窗声波条                                                         */
/* ------------------------------------------------------------------ */

const MUSIC_PALETTE = ['#F6F4EF', '#B7A6E3', '#F6F4EF', '#A5D6C5', '#F6F4EF', '#EBD99B', '#F0B4AA'];
const VOICE_PALETTE = ['#C8F169', '#F6F4EF', '#F0B4AA', '#C8F169', '#B7A6E3'];

export class SignalScope {
  constructor(canvas, barCount = 44) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.barCount = barCount;
    this.width = 0;
    this.height = 0;
    this.smooth = new Array(barCount).fill(0);
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(this.resize);
      this._ro.observe(canvas);
    }
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 4) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * @param {number[]} bars 0..1 的声波条
   * @param {'music'|'voice'} mode
   */
  render(bars, mode = 'music') {
    const ctx = this.ctx;
    const { width: w, height: h } = this;
    if (!ctx || !w || !h) return;
    ctx.clearRect(0, 0, w, h);

    // 中线
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, Math.round(h / 2), w, 1);

    const n = this.barCount;
    const pitch = w / n;
    const barW = Math.max(2, Math.min(5, Math.floor(pitch * 0.52)));
    const palette = mode === 'voice' ? VOICE_PALETTE : MUSIC_PALETTE;
    const mid = h / 2;

    for (let i = 0; i < n; i += 1) {
      const incoming = bars && i < bars.length ? Math.max(0, Math.min(1, bars[i])) : 0;
      const prev = this.smooth[i];
      const next = incoming > prev ? prev + (incoming - prev) * 0.55 : prev + (incoming - prev) * 0.16;
      this.smooth[i] = next < 0.004 ? 0 : next;
      const v = this.smooth[i];
      const half = 1.2 + v * (mid - 3);
      const x = Math.round(i * pitch + (pitch - barW) / 2);
      ctx.globalAlpha = 0.45 + v * 0.55;
      ctx.fillStyle = palette[i % palette.length];
      ctx.fillRect(x, Math.round(mid - half), barW, Math.round(half * 2));
    }
    ctx.globalAlpha = 1;
  }
}
