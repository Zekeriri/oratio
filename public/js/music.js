// 无缝循环音乐播放器（Web Audio API）。
//
// 三首曲子都按游戏 BGM 的「前奏 + 循环主体 + 淡出尾段」结构逐样本分析过：
//
//   1. Σntrance: Dynamis（《斯普拉顿 3：秩序篇》原声）
//      · 0.000s – 4.000s 为前奏，只播一次；
//      · 4.000s – 124.000s 为循环主体，长度恰好 120.000s；
//      · 124.000s 之后是 4.000s 起的渐弱重奏，循环时跳过。
//      · 尾段与 4.000s 处逐样本对齐（相关系数 0.994–0.997）。
//
//   2. 世界终结 M0010
//      · 0.000s – 53.077s 为前奏（23 小节）；
//      · 53.077s – 90.000s 为循环主体（16 小节，36.923s）；
//      · 90.000s 之后是 53.077s 起的渐弱重奏，循环时跳过。
//
//   3. 终天教国的寂静 M0090
//      · 0.000s – 27.103s 为前奏（14 小节）；
//      · 27.103s – 135.490s 为循环主体（56 小节，108.387s）；
//      · 135.490s 之后是 27.103s 起的渐弱重奏，循环时跳过。
//
// 每次打开页面从曲库中随机挑一首，用 AudioBufferSourceNode 的
// loopStart / loopEnd 做采样级无缝回环；可随时暂停 / 继续，或换一首。

export const TRACKS = [
  {
    id: 'entrance-dynamis',
    title: 'Σntrance: Dynamis',
    ogg: 'audio/entrance-dynamis.ogg',
    m4a: 'audio/entrance-dynamis.m4a',
    loopStart: 4.0,
    loopEnd: 124.0,
    loopLength: 120.0,
  },
  {
    id: 'world-end',
    title: '世界终结',
    ogg: 'audio/world-end.ogg',
    m4a: 'audio/world-end.m4a',
    loopStart: 53.07694,
    loopEnd: 90.0,
    loopLength: 36.92306,
  },
  {
    id: 'final-heaven-silence',
    title: '终天教国的寂静',
    ogg: 'audio/final-heaven-silence.ogg',
    m4a: 'audio/final-heaven-silence.m4a',
    loopStart: 27.1029,
    loopEnd: 135.49,
    loopLength: 108.3871,
  },
];

export const LOOP_SPEC = TRACKS[0];

function orderedSources(track) {
  const ogg = track.ogg;
  const m4a = track.m4a;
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
  constructor(tracks = TRACKS) {
    this.tracks = tracks;
    this.ctx = null;
    this.buffers = tracks.map(() => null);
    this._loadPromises = tracks.map(() => null);
    this.gain = null;
    this.analyser = null;
    this.freq = null;

    // 每次加载随机挑一首。
    this.index = tracks.length ? Math.floor(Math.random() * tracks.length) : 0;

    this.playing = false;
    this.hasStarted = false;
    this.pausedAt = 0;
    this.startOffset = 0;
    this.startedAt = 0;
    this.source = null;
    this.sourceGain = null;
    this._opToken = 0;

    this.volume = 0.55;
    this.muted = false;

    this.onStateChange = null;
    this.onWrap = null;
  }

  get isReady() {
    return Boolean(this.ctx && this.buffers[this.index]);
  }

  get currentTrack() {
    return this.tracks[this.index];
  }

  loopEndFor(index) {
    const track = this.tracks[index];
    const buffer = this.buffers[index];
    return buffer ? Math.min(track.loopEnd, buffer.duration) : track.loopEnd;
  }

  _notify() {
    this.onStateChange?.({
      playing: this.playing,
      running: Boolean(this.ctx && this.ctx.state === 'running'),
      ready: this.isReady,
      muted: this.muted,
      volume: this.volume,
      trackIndex: this.index,
      track: this.currentTrack,
    });
  }

  /** 在用户手势中调用可唤醒 AudioContext；被自动播放策略拦截时不阻塞等待。 */
  async prime() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('当前浏览器不支持 Web Audio');
      this.ctx = new AudioCtor({ latencyHint: 'playback' });
      this._buildGraph();
      this.ctx.onstatechange = () => this._notify();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    return this.ctx;
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = this.muted ? 0 : this.volume;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.minDecibels = -82;
    this.analyser.maxDecibels = -16;
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.gain.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  /** 只加载当前需要的曲目，其余曲子在点到「换一首」时再按需加载。 */
  async load(index = this.index) {
    if (this.buffers[index]) return this.buffers[index];
    if (!this.ctx) await this.prime();
    if (this._loadPromises[index]) return this._loadPromises[index];

    const promise = (async () => {
      const buffer = await this._loadTrack(this.tracks[index]);
      this.buffers[index] = buffer;
      return buffer;
    })().finally(() => {
      this._loadPromises[index] = null;
    });
    this._loadPromises[index] = promise;
    return promise;
  }

  async _loadTrack(track) {
    const errors = [];
    for (const url of orderedSources(track)) {
      try {
        const raw = await fetchArrayBuffer(url);
        const decoded = await this.ctx.decodeAudioData(raw.slice(0));
        if (decoded && decoded.duration > Math.min(track.loopEnd, 10) - 0.5) {
          return decoded;
        }
        errors.push(`${url}: 音频数据异常`);
      } catch (error) {
        errors.push(`${url}: ${error?.message || error}`);
      }
    }
    throw new Error(`音乐加载失败（${track.title}：${errors.join('；')}）`);
  }

  _spawn(index, offset, fadeIn = 0.7) {
    const ctx = this.ctx;
    const track = this.tracks[index];
    const buffer = this.buffers[index];
    if (!buffer) return;

    const loopEnd = this.loopEndFor(index);
    const loopLen = Math.max(0.1, loopEnd - track.loopStart);
    let off = Math.max(0, Number(offset) || 0);
    if (off >= loopEnd) off = track.loopStart + ((off - track.loopStart) % loopLen);
    off = Math.min(off, Math.max(0, loopEnd - 0.02));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = track.loopStart;
    src.loopEnd = loopEnd;

    const deckGain = ctx.createGain();
    deckGain.gain.value = 0;
    src.connect(deckGain);
    deckGain.connect(this.gain);

    const now = ctx.currentTime;
    const param = deckGain.gain;
    param.setValueAtTime(0, now);
    if (fadeIn > 0.02) param.linearRampToValueAtTime(1, now + fadeIn);
    else param.setValueAtTime(1, now);

    src.start(now, off);
    this.source = src;
    this.sourceGain = deckGain;
    this.startedAt = now;
    this.startOffset = off;
  }

  _stopSource(fadeOut = 0) {
    const src = this.source;
    const g = this.sourceGain;
    this.source = null;
    this.sourceGain = null;
    if (!src) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    let stopAt = now;
    if (fadeOut > 0.02 && g) {
      const param = g.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(0, now + fadeOut);
      stopAt = now + fadeOut + 0.02;
    }
    try { src.stop(stopAt); } catch { /* already stopped */ }
    src.onended = () => {
      try { src.disconnect(); } catch { /* noop */ }
      try { g?.disconnect(); } catch { /* noop */ }
    };
  }

  async start({ fadeIn = 0.7, trackIndex } = {}) {
    await this.prime();
    const count = this.tracks.length;
    if (!count) return;
    let index = Number.isInteger(trackIndex) ? trackIndex : this.index;
    index = ((index % count) + count) % count;

    const token = ++this._opToken;
    await this.load(index);
    if (token !== this._opToken || (this.playing && index === this.index)) return;
    if (this.playing) this._stopSource(0.15);

    const offset = this.hasStarted && index === this.index ? this.pausedAt : 0;
    this.index = index;
    this._spawn(index, offset, fadeIn);
    this.playing = true;
    this.hasStarted = true;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    this._notify();
  }

  pause() {
    if (!this.playing) return;
    this._opToken += 1;
    this.pausedAt = this.getPosition();
    this.playing = false;
    this._stopSource(0.06);
    this._notify();
  }

  async toggle() {
    if (this.playing) {
      this.pause();
      return false;
    }
    await this.start({ fadeIn: this.hasStarted ? 0.25 : 0.7 });
    return true;
  }

  /** 随机换到另一首并开始播放。 */
  async next({ fadeIn = 0.4 } = {}) {
    const count = this.tracks.length;
    if (!count) return this.index;
    if (count === 1) {
      if (!this.playing) await this.start({ fadeIn });
      return this.index;
    }

    let nextIndex = this.index;
    while (nextIndex === this.index) {
      nextIndex = Math.floor(Math.random() * count);
    }
    await this.select(nextIndex, { fadeIn });
    return nextIndex;
  }

  async select(index, { fadeIn = 0.4 } = {}) {
    const count = this.tracks.length;
    if (!count) return;
    index = ((index % count) + count) % count;

    await this.prime();
    const wasPlaying = this.playing;
    const token = ++this._opToken;
    await this.load(index);
    if (token !== this._opToken) return;

    this.index = index;
    this.pausedAt = 0;
    this.hasStarted = true;
    if (wasPlaying) this._stopSource(0.28);
    else this._stopSource(0);

    this._spawn(index, 0, wasPlaying ? Math.max(fadeIn, 0.3) : fadeIn);
    this.playing = true;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    this._notify();
  }

  setVolume(nextVolume) {
    const value = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    this.volume = value;
    if (this.ctx && this.gain) {
      const now = this.ctx.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(this.muted ? 0 : value, now);
    }
    this._notify();
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    if (this.ctx && this.gain) {
      const now = this.ctx.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(this.muted ? 0 : this.volume, now);
    }
    this._notify();
  }

  getPosition() {
    if (!this.ctx) return 0;
    if (!this.playing) return this.hasStarted ? this.pausedAt : 0;
    const track = this.currentTrack;
    const loopEnd = this.loopEndFor(this.index);
    const raw = this.startOffset + Math.max(0, this.ctx.currentTime - this.startedAt);
    if (raw < loopEnd) return Math.max(0, raw);
    const loopLen = Math.max(0.1, loopEnd - track.loopStart);
    return track.loopStart + ((raw - loopEnd) % loopLen);
  }

  /** 每帧调用：保留接口，无缝循环本身由音频硬件时钟负责。 */
  update() {}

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
