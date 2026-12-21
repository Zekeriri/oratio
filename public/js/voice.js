// 语音祈祷：使用浏览器自带的 Web Speech API 做中文听写，
// 同时可选地打开麦克风电平表，让“聆听窗”和声波随声音起伏。
// 不支持听写的浏览器会自动引导到文字输入，功能不会中断。

export function getSpeechCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function describeSpeechError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '麦克风权限被拒绝，或浏览器禁止了语音识别。请允许麦克风权限后再试，也可以直接写下祷告。';
    case 'audio-capture':
      return '没有检测到可用的麦克风。请检查设备，或直接写下祷告。';
    case 'no-speech':
      return '没有听到声音。再试一次，或直接写下祷告。';
    case 'network':
      return '浏览器的语音听写服务连不上（Chrome 的听写依赖 Google 服务；可改用 Edge / Safari），也可以直接写下祷告。';
    case 'language-not-supported':
      return '当前浏览器不支持中文语音听写，请直接写下祷告。';
    case 'unsupported':
      return '当前浏览器不支持语音听写（Firefox 暂不支持）。你可以在下方直接写下祷告。';
    default:
      return `语音听写暂时不可用（${code || 'unknown'}）。可以再试一次，或直接写下祷告。`;
  }
}

function joinTranscript(base, addition) {
  if (!addition) return base;
  if (!base) return addition;
  const needsSpace = /[A-Za-z0-9]$/.test(base) && /^[A-Za-z0-9]/.test(addition);
  return needsSpace ? `${base} ${addition}` : `${base}${addition}`;
}

export class VoiceListener {
  constructor(callbacks = {}) {
    this.onText = callbacks.onText || (() => {});
    this.onState = callbacks.onState || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.onPulse = callbacks.onPulse || (() => {});

    this.Ctor = getSpeechCtor();
    this.supported = Boolean(this.Ctor);

    this.state = 'idle'; // idle | starting | listening | error
    this.recognition = null;
    this.finalText = '';
    this.interimText = '';
    this.stopping = false;
    this._fatalError = '';
    this._softError = '';
    this._restartTimer = null;
    this._stopTimer = null;
    this._stopResolve = null;

    this.stream = null;
    this.meterCtx = null;
    this.analyser = null;
    this.timeData = null;
    this.freqData = null;
    this._meterStarting = null;
  }

  get isActive() {
    return this.state === 'starting' || this.state === 'listening';
  }

  combinedText() {
    return joinTranscript(this.finalText, this.interimText).replace(/\s+/g, ' ').trim();
  }

  _setState(state, extra = {}) {
    if (this.state === state && !extra.reason) return;
    this.state = state;
    this.onState(state, extra);
  }

  _emitText() {
    const text = this.combinedText();
    this.onText(text);
    this.onPulse?.(text);
  }

  async _startMeter() {
    if (this._meterStarting) return this._meterStarting;
    if (!navigator.mediaDevices?.getUserMedia) return;
    this._meterStarting = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        if (this.stopping || !this.isActive) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        this.stream = stream;
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return;
        this.meterCtx = new AudioCtor();
        if (this.meterCtx.state === 'suspended') {
          this.meterCtx.resume().catch(() => {});
        }
        const source = this.meterCtx.createMediaStreamSource(stream);
        this.analyser = this.meterCtx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.72;
        source.connect(this.analyser);
        this.timeData = new Uint8Array(this.analyser.fftSize);
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      } catch {
        // 电平表只是增强效果；拿不到麦克风时仍让听写自己去请求权限并报告错误。
        this._stopMeter();
      }
    })();
    try {
      await this._meterStarting;
    } finally {
      this._meterStarting = null;
    }
  }

  _stopMeter() {
    if (this.stream) {
      try { this.stream.getTracks().forEach((track) => track.stop()); } catch { /* noop */ }
      this.stream = null;
    }
    if (this.meterCtx) {
      try { this.meterCtx.close(); } catch { /* noop */ }
      this.meterCtx = null;
    }
    this.analyser = null;
    this.timeData = null;
    this.freqData = null;
  }

  _teardownRecognition() {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    rec.onaudiostart = null;
    rec.onspeechend = null;
    try { rec.abort(); } catch { /* noop */ }
  }

  async start() {
    if (!this.supported) {
      this.onError('unsupported', describeSpeechError('unsupported'), { fatal: false });
      this._setState('idle', { reason: 'unsupported' });
      return false;
    }
    if (this.isActive) return true;

    this.finalText = '';
    this.interimText = '';
    this.stopping = false;
    this._fatalError = '';
    this._softError = '';
    clearTimeout(this._restartTimer);
    clearTimeout(this._stopTimer);

    this._setState('starting');
    await this._startMeter();
    if (this.stopping || this.state !== 'starting') {
      this._stopMeter();
      return false;
    }

    const rec = new this.Ctor();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (this.recognition !== rec) return;
      this._setState('listening');
    };

    rec.onresult = (event) => {
      if (this.recognition !== rec) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (!transcript) continue;
        if (result.isFinal) {
          this.finalText = joinTranscript(this.finalText, transcript);
        } else {
          interim += transcript;
        }
      }
      this.interimText = interim;
      this._softError = '';
      this._emitText();
    };

    rec.onerror = (event) => {
      if (this.recognition !== rec) return;
      const code = event.error || 'unknown';
      if (code === 'aborted') return;
      if (code === 'no-speech') {
        this._softError = 'no-speech';
        return;
      }
      this._fatalError = code;
      this.onError(code, describeSpeechError(code), { fatal: true });
      this._finish('error', code);
    };

    rec.onend = () => {
      if (this.recognition !== rec) return;
      if (this.stopping) {
        this._finish(this._fatalError ? 'error' : 'idle', this._fatalError || 'stopped');
        return;
      }
      if (this._fatalError) {
        this._finish('error', this._fatalError);
        return;
      }
      if (this._softError === 'no-speech' && !this.combinedText()) {
        this.onError('no-speech', describeSpeechError('no-speech'), { fatal: false });
        this._finish('idle', 'no-speech');
        return;
      }
      // 浏览器在静默一段时间后会自动结束连续听写；只要用户没有按停，就悄悄续上。
      this._restartTimer = window.setTimeout(() => {
        if (this.stopping || this.recognition !== rec) return;
        try {
          rec.start();
        } catch {
          this._finish('idle', 'restart-failed');
        }
      }, 140);
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch (error) {
      this.recognition = null;
      this._fatalError = 'start-failed';
      this.onError('start-failed', '语音听写启动失败，请再试一次，或直接写下祷告。', { fatal: false });
      this._finish('idle', 'start-failed');
      return false;
    }
  }

  /** 停止听写并等待最后的识别结果落定。 */
  stop() {
    clearTimeout(this._restartTimer);
    if (!this.isActive || this.stopping) {
      return Promise.resolve({ text: this.combinedText(), reason: 'inactive' });
    }
    this.stopping = true;
    return new Promise((resolve) => {
      this._stopResolve = resolve;
      const rec = this.recognition;
      if (!rec) {
        this._finish('idle', 'stopped');
        return;
      }
      try { rec.stop(); } catch { this._finish('idle', 'stopped'); }
      this._stopTimer = window.setTimeout(() => {
        if (this.stopping) this._finish(this._fatalError ? 'error' : 'idle', 'timeout');
      }, 900);
    });
  }

  /** 立即中止（不等待结果），用于取消或重置界面。 */
  abort() {
    clearTimeout(this._restartTimer);
    clearTimeout(this._stopTimer);
    this._softError = '';
    this._fatalError = '';
    this._finish('idle', 'aborted');
  }

  _finish(state, reason = '') {
    clearTimeout(this._restartTimer);
    clearTimeout(this._stopTimer);
    this.stopping = true;
    this._teardownRecognition();
    this._stopMeter();
    const resolve = this._stopResolve;
    this._stopResolve = null;
    const nextState = state === 'error' ? 'error' : 'idle';
    this._setState(nextState, { reason });
    resolve?.({ text: this.combinedText(), reason });
  }

  /** 0..1 的当前音量电平。 */
  getLevel() {
    if (!this.analyser || !this.timeData) return 0;
    this.analyser.getByteTimeDomainData(this.timeData);
    let sum = 0;
    for (let i = 0; i < this.timeData.length; i += 1) {
      const v = (this.timeData[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.timeData.length);
    return Math.min(1, rms * 5.2);
  }

  /** 返回声波条；没有电平表时返回 null（界面会改用模拟脉冲）。 */
  getBars(count = 36) {
    if (!this.analyser || !this.freqData) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    const out = new Array(count).fill(0);
    const usable = Math.min(this.freqData.length - 1, Math.floor(this.freqData.length * 0.78));
    for (let i = 0; i < count; i += 1) {
      const ratio = count === 1 ? 0 : i / (count - 1);
      const bin = Math.min(usable, 1 + Math.floor(Math.pow(ratio, 1.45) * (usable - 2)));
      const v = this.freqData[bin] / 255;
      out[i] = Math.min(1, Math.pow(v, 1.2) * 1.9 + this.getLevel() * 0.18);
    }
    return out;
  }
}
