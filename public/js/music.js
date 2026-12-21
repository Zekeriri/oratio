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
// 播放时每首按「前奏 + 一次循环主体」完整走完，在曲尾与下一首做 2 秒等功率
// 交叉淡化，三首永不停歇地轮转。所有时间点都提前排进 AudioContext 时间轴，
// 标签页切到后台被节流也不会断档。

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

/** 两首之间的交叉淡化时长（秒）。 */
export const CROSSFADE = 2.0;

const SCHEDULE_HORIZON = 300; // 提前排程 5 分钟（远大于后台计时器节流间隔）
const SCHEDULE_INTERVAL = 15000; // 每 15 秒补一次排程
const CURVE_STEPS = 48;

function makeFadeInCurve() {
  const curve = new Float32Array(CURVE_STEPS);
  for (let i = 0; i < CURVE_STEPS; i += 1) {
    curve[i] = Math.sin((i / (CURVE_STEPS - 1)) * Math.PI * 0.5);
  }
  return curve;
}

function makeFadeOutCurve() {
  const curve = new Float32Array(CURVE_STEPS);
  for (let i = 0; i < CURVE_STEPS; i += 1) {
    curve[i] = Math.cos((i / (CURVE_STEPS - 1)) * Math.PI * 0.5);
  }
  return curve;
}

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
    this.gain = null;
    this.analyser = null;
    this.freq = null;

    this.playing = false;
    this.hasStarted = false;
    this.index = 0;
    this.pausedAt = 0;
    this.startedAt = 0;
    this.startOffset = 0;
    this.loopsDone = 0;

    this.decks = [];
    this._nextIndex = 0;
    this._nextOffset = 0;
    this._nextStartAt = Infinity;
    this._nextFadeIn = CROSSFADE;
    this._timer = 0;
    this._completed = 0;

    this.volume = 0.55;
    this.muted = false;

    this.onStateChange = null;
    this.onWrap = null;
    this.onTrackChange = null;
    this._loadPromise = null;

    this._fadeInCurve = makeFadeInCurve();
    this._fadeOutCurve = makeFadeOutCurve();
  }

  get isReady() {
    return Boolean(this.ctx && this.buffers.every(Boolean));
  }

  /** 当前正在播放（或即将播放）的曲目序号。 */
  get currentIndex() {
    if (!this.ctx || !this.playing) return this.index;
    const deck = this._activeDeck(this.ctx.currentTime);
    return deck ? deck.index : this.index;
  }

  get currentTrack() {
    return this.tracks[this.currentIndex];
  }

  loopEndFor(index) {
    const track = this.tracks[index];
    const buffer = this.buffers[index];
    return buffer ? Math.min(track.loopEnd, buffer.duration) : track.loopEnd;
  }

  _notify() {
    this.onStateChange?.({
      playing: this.playing,
      ready: this.isReady,
      muted: this.muted,
      volume: this.volume,
      trackIndex: this.currentIndex,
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

  /** 三首曲子一起预载，这样排程交叉淡化时不需要中途再去等网络。 */
  async load(onProgress) {
    if (this.buffers.every(Boolean)) return this.buffers;
    if (!this.ctx) await this.prime();
    if (this._loadPromise) return this._loadPromise;

    this._loadPromise = (async () => {
      await Promise.all(
        this.tracks.map(async (track, i) => {
          if (this.buffers[i]) return;
          this.buffers[i] = await this._loadTrack(track, onProgress);
        }),
      );
      return this.buffers;
    })();

    try {
      return await this._loadPromise;
    } finally {
      this._loadPromise = null;
    }
  }

  async _loadTrack(track, onProgress) {
    const errors = [];
    for (const url of orderedSources(track)) {
      try {
        const raw = await fetchArrayBuffer(url, onProgress);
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

  async start({ fadeIn = 0.7, trackIndex } = {}) {
    if (!this.buffers.every(Boolean)) await this.load();
    await this.prime();
    if (this.playing) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const count = this.tracks.length;
    let index = Number.isInteger(trackIndex) ? trackIndex : this.index;
    index = ((index % count) + count) % count;

    let offset = this.hasStarted ? this.pausedAt : 0;
    const loopEnd = this.loopEndFor(index);
    // 续播位置太靠近曲尾就直接从头开始，避免没有空间做淡化。
    if (offset < 0 || offset > loopEnd - CROSSFADE * 2.2) offset = 0;

    const master = this.gain.gain;
    master.cancelScheduledValues(now);
    master.setValueAtTime(this.muted ? 0 : this.volume, now);

    const startAt = now + 0.06;
    this.index = index;
    this.startedAt = startAt;
    this.startOffset = offset;
    this.playing = true;
    this.hasStarted = true;
    this._completed = 0;
    this.loopsDone = 0;

    this._nextIndex = index;
    this._nextOffset = offset;
    this._nextStartAt = startAt;
    this._nextFadeIn = Math.max(0.08, fadeIn);

    this._scheduleUntil(startAt + SCHEDULE_HORIZON);
    this._armTimer();

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { /* 等第一次用户手势再恢复 */ });
    }
    this._notify();
  }

  _armTimer() {
    this._clearTimer();
    this._timer = window.setTimeout(() => {
      this._timer = 0;
      if (!this.playing || !this.ctx) return;
      this._scheduleUntil(this.ctx.currentTime + SCHEDULE_HORIZON);
      this._armTimer();
    }, SCHEDULE_INTERVAL);
  }

  _clearTimer() {
    if (this._timer) {
      window.clearTimeout(this._timer);
      this._timer = 0;
    }
  }

  /** 把未来 SCHEDULE_HORIZON 秒内的所有曲目节点排进音频时钟。 */
  _scheduleUntil(limit) {
    const ctx = this.ctx;
    if (!ctx) return;
    const single = this.tracks.length === 1;
    let guard = 0;

    while (this._nextStartAt < limit && guard < 8) {
      guard += 1;
      const index = this._nextIndex;
      const track = this.tracks[index];
      const buffer = this.buffers[index];
      if (!buffer) break;

      const loopEnd = this.loopEndFor(index);
      const offset = Math.max(0, Math.min(this._nextOffset, loopEnd - 0.05));
      const startAt = this._nextStartAt;
      const remaining = loopEnd - offset;
      const fadeInDur = Math.min(this._nextFadeIn, Math.max(0.05, remaining - 0.05));

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const deckGain = ctx.createGain();
      deckGain.gain.value = 0;
      src.connect(deckGain);
      deckGain.connect(this.gain);

      const g = deckGain.gain;
      let endAt;

      if (single) {
        // 只有一首曲子时用采样级 loop 永久循环。
        src.loop = true;
        src.loopStart = track.loopStart;
        src.loopEnd = loopEnd;
        endAt = Infinity;
        g.setValueCurveAtTime(this._fadeInCurve, startAt, fadeInDur);
        src.start(startAt, offset);
        this._nextStartAt = Infinity;
      } else {
        endAt = startAt + remaining;
        const outStart = Math.max(endAt - CROSSFADE, startAt + fadeInDur);
        // 淡入曲线结尾停在 1，保持到 outStart，再由淡出曲线降到 0。
        if (fadeInDur > 0.02) {
          g.setValueCurveAtTime(this._fadeInCurve, startAt, fadeInDur);
        } else {
          g.setValueAtTime(1, startAt);
        }
        g.setValueCurveAtTime(this._fadeOutCurve, outStart, CROSSFADE);

        src.start(startAt, offset);
        src.stop(endAt + 0.08);

        this._nextIndex = (index + 1) % this.tracks.length;
        this._nextOffset = 0;
        this._nextFadeIn = CROSSFADE;
        this._nextStartAt = endAt;
      }

      const deck = { src, gain: deckGain, index, startAt, endAt, offset };
      this.decks.push(deck);

      src.onended = () => {
        const k = this.decks.indexOf(deck);
        if (k >= 0) this.decks.splice(k, 1);
        try { src.disconnect(); } catch { /* noop */ }
        try { deckGain.disconnect(); } catch { /* noop */ }
        if (this.playing && !single) {
          this._completed += 1;
          this.loopsDone = this._completed;
          this.onWrap?.(this._completed);
        }
      };
    }
  }

  _activeDeck(now) {
    let latest = null;
    for (const deck of this.decks) {
      if (deck.startAt <= now && now < deck.endAt) {
        if (!latest || deck.startAt >= latest.startAt) latest = deck;
      }
    }
    return latest;
  }

  pause() {
    if (!this.playing) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const active = this._activeDeck(now);
    if (active) this.index = active.index;
    this.pausedAt = this.getPosition();
    this.playing = false;
    this._clearTimer();

    const decks = this.decks;
    this.decks = [];
    const master = this.gain.gain;
    try {
      if (typeof master.cancelAndHoldAtTime === 'function') master.cancelAndHoldAtTime(now);
      else master.cancelScheduledValues(now);
      master.setValueAtTime(master.value, now);
      master.linearRampToValueAtTime(0, now + 0.05);
    } catch { /* noop */ }

    for (const deck of decks) {
      deck.src.onended = null;
      try { deck.src.stop(now + 0.07); } catch { /* noop */ }
      window.setTimeout(() => {
        try { deck.src.disconnect(); } catch { /* noop */ }
        try { deck.gain.disconnect(); } catch { /* noop */ }
      }, 160);
    }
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

  setVolume(nextVolume) {
    const value = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    this.volume = value;
    if (this.ctx && this.gain) {
      const now = this.ctx.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(this.muted || !this.playing ? 0 : value, now);
    }
    this._notify();
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    if (this.ctx && this.gain && this.playing) {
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
    const now = this.ctx.currentTime;
    const deck = this._activeDeck(now);
    if (!deck) return 0;
    const track = this.tracks[deck.index];
    const loopEnd = this.loopEndFor(deck.index);
    const raw = deck.offset + Math.max(0, now - deck.startAt);
    if (raw < loopEnd) return Math.max(0, raw);
    const loopLen = Math.max(0.1, loopEnd - track.loopStart);
    return track.loopStart + ((raw - loopEnd) % loopLen);
  }

  /** 每帧调用：检测曲目切换。 */
  update() {
    if (!this.playing || !this.ctx) return;
    const deck = this._activeDeck(this.ctx.currentTime);
    if (deck && deck.index !== this.index) {
      this.index = deck.index;
      this.onTrackChange?.(deck.index, this.tracks[deck.index]);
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
