// 无缝循环音乐播放器（Web Audio API）。
//
// 循环分析结论（对原始 2:21 音轨）：
//   · 0.000s – 4.000s 为前奏，只播放一次；
//   · 4.000s – 124.000s 为主体循环，长度恰好 120.000s；
//   · 原曲 124.000s 之后是前奏的渐弱重奏，循环时跳过；
//   · 全曲在 120.000s 偏移下，尾段与 4.000s 处逐样本对齐（相关系数 0.994–0.997）。
// 这里用 AudioBufferSourceNode 的 loopStart / loopEnd 做采样级无缝回环，
// 不依赖 setTimeout，也没有 crossfade 或静音间隙。

export const LOOP_SPEC = {
  introStart: 0,
  loopStart: 4.0,
  loopEnd: 124.0,
  loopLength: 120.0,
  sourceDuration: 124.0,
};

function orderedSources() {
  const ogg = 'audio/entrance-dynamis.ogg';
  const m4a = 'audio/entrance-dynamis.m4a';
  try {
    const probe = document.createElement('audio');
    const opusOk =
      probe.canPlayType('audio/ogg; codecs="opus"') ||
      probe.canPlayType('audio/ogg; codecs=opus');
    // 老版本 Safari 不认 Ogg Opus：先取 m4a，省得白下载一次。
    if (!opusOk && probe.canPlayType('audio/mp4')) return [m4a, ogg];
  } catch { /* noop */ }
  return [ogg, m4a];
}

const AUDIO_SOURCES = orderedSources();

async function fetchArrayBuffer(url, onProgress) {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !total) {
    const whole = await response.arrayBuffer();
    onProgress?.(1);
    return whole;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(Math.min(1, received / total));
  }
  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged.buffer;
}

export class SeamlessMusic {
  constructor() {
    this.ctx = null;
    this.buffer = null;
    this.source = null;
    this.gain = null;
    this.analyser = null;
    this.freq = null;

    this.playing = false;
    this.hasStarted = false;
    this.pausedAt = 0;
    this.startOffset = 0;
    this.startedAt = 0;
    this._wrapsSeen = 0;
    this.loopsDone = 0;

    this.volume = 0.55;
    this.muted = false;

    this.onStateChange = null;
    this.onWrap = null;
    this._loadPromise = null;
  }

  get isReady() {
    return Boolean(this.buffer && this.ctx);
  }

  get loopEndEffective() {
    if (!this.buffer) return LOOP_SPEC.loopEnd;
    return Math.min(LOOP_SPEC.loopEnd, this.buffer.duration);
  }

  get loopLengthEffective() {
    return Math.max(0.1, this.loopEndEffective - LOOP_SPEC.loopStart);
  }

  _notify() {
    this.onStateChange?.({
      playing: this.playing,
      ready: this.isReady,
      muted: this.muted,
      volume: this.volume,
    });
  }

  /** 在用户手势中调用可唤醒 AudioContext；被自动播放策略拦截时不阻塞等待。 */
  async prime() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('当前浏览器不支持 Web Audio');
      this.ctx = new AudioCtor({ latencyHint: 'playback' });
      this._buildGraph();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    return this.ctx;
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.minDecibels = -82;
    this.analyser.maxDecibels = -16;
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.gain.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  async load(onProgress) {
    if (this.buffer) return this.buffer;
    if (!this.ctx) await this.prime();
    if (this._loadPromise) return this._loadPromise;

    this._loadPromise = (async () => {
      const errors = [];
      for (const url of AUDIO_SOURCES) {
        try {
          const raw = await fetchArrayBuffer(url, onProgress);
          const decoded = await this.ctx.decodeAudioData(raw.slice(0));
          if (decoded && decoded.duration > LOOP_SPEC.loopStart + 5) {
            this.buffer = decoded;
            return decoded;
          }
          errors.push(`${url}: 音频数据异常`);
        } catch (error) {
          errors.push(`${url}: ${error?.message || error}`);
        }
      }
      throw new Error(`音乐加载失败（${errors.join('；')}）`);
    })();

    try {
      return await this._loadPromise;
    } finally {
      this._loadPromise = null;
    }
  }

  _spawn(offset, fadeIn = 0) {
    const ctx = this.ctx;
    this._stopSource();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.loopStart = LOOP_SPEC.loopStart;
    src.loopEnd = this.loopEndEffective;
    src.connect(this.gain);

    const now = ctx.currentTime;
    const target = this.muted ? 0 : this.volume;
    const param = this.gain.gain;
    param.cancelScheduledValues(now);
    const safeOffset = Math.max(0, Math.min(offset, Math.max(0, this.loopEndEffective - 0.02)));
    if (fadeIn > 0) {
      param.setValueAtTime(0, now);
      param.linearRampToValueAtTime(target, now + fadeIn);
    } else {
      param.setValueAtTime(target, now);
    }
    src.start(now, safeOffset);
    this.source = src;
    this.startedAt = now;
    this.startOffset = safeOffset;
    this._wrapsSeen = 0;
  }

  _stopSource() {
    if (!this.source) return;
    try { this.source.stop(); } catch { /* already stopped */ }
    try { this.source.disconnect(); } catch { /* noop */ }
    this.source = null;
  }

  async start({ fadeIn = 0.7 } = {}) {
    if (!this.buffer) throw new Error('音乐尚未加载');
    await this.prime();
    if (this.playing) return;
    const offset = this.hasStarted ? this.pausedAt : 0;
    this._spawn(offset, fadeIn);
    this.playing = true;
    this.hasStarted = true;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    this._notify();
  }

  pause() {
    if (!this.playing) return;
    const ctx = this.ctx;
    this.pausedAt = this.getPosition();
    this.playing = false;
    const src = this.source;
    this.source = null;
    if (src) {
      const now = ctx.currentTime;
      const param = this.gain.gain;
      try {
        if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
        else param.cancelScheduledValues(now);
        param.linearRampToValueAtTime(0, now + 0.045);
      } catch { /* noop */ }
      try { src.stop(now + 0.06); } catch { /* noop */ }
      window.setTimeout(() => { try { src.disconnect(); } catch { /* noop */ } }, 140);
    }
    this._notify();
  }

  async toggle() {
    if (this.playing) {
      this.pause();
      return false;
    }
    await this.start({ fadeIn: this.hasStarted ? 0.18 : 0.7 });
    return true;
  }

  setVolume(nextVolume) {
    const value = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    this.volume = value;
    if (this.playing && !this.muted && this.ctx) {
      const now = this.ctx.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(Math.max(0.0001, param.value), now);
      param.linearRampToValueAtTime(value, now + 0.08);
    }
    this._notify();
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    if (this.playing && this.ctx) {
      const now = this.ctx.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(Math.max(0.0001, param.value), now);
      param.linearRampToValueAtTime(this.muted ? 0 : this.volume, now + 0.08);
    }
    this._notify();
  }

  getPosition() {
    if (!this.isReady) return 0;
    if (!this.playing) return this.hasStarted ? this.pausedAt : 0;
    const loopStart = LOOP_SPEC.loopStart;
    const loopEnd = this.loopEndEffective;
    const raw = this.startOffset + (this.ctx.currentTime - this.startedAt);
    if (raw < loopEnd) return Math.max(0, raw);
    return loopStart + ((raw - loopEnd) % this.loopLengthEffective);
  }

  /** 每帧调用：检测回环发生，触发一次 onWrap。 */
  update() {
    if (!this.playing || !this.isReady) return;
    const loopEnd = this.loopEndEffective;
    const raw = this.startOffset + (this.ctx.currentTime - this.startedAt);
    const wraps = raw < loopEnd ? 0 : Math.floor((raw - loopEnd) / this.loopLengthEffective) + 1;
    if (wraps > this._wrapsSeen) {
      const delta = wraps - this._wrapsSeen;
      this._wrapsSeen = wraps;
      this.loopsDone += delta;
      this.onWrap?.(this.loopsDone);
    }
  }

  /** 返回频域能量条（用于视觉化），数量固定为 count。 */
  getBars(count = 36) {
    const out = new Array(count).fill(0);
    if (!this.analyser || !this.playing) return out;
    this.analyser.getByteFrequencyData(this.freq);
    const usable = Math.floor(this.freq.length * 0.72);
    for (let i = 0; i < count; i += 1) {
      const ratio = count === 1 ? 0 : i / (count - 1);
      const bin = Math.min(usable, 1 + Math.floor(Math.pow(ratio, 1.55) * (usable - 2)));
      out[i] = this.freq[bin] / 255;
    }
    return out;
  }
}
