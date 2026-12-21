import { SeamlessMusic, LOOP_SPEC } from './music.js';
import { VoiceListener, describeSpeechError } from './voice.js';
import { generateEcho, TONES } from './echoes.js';
import { toneChipHTML } from './tone-ui.js';
import { AmbientBackdrop, SignalScope } from './visuals.js';
import {
  loadPrayers, addPrayer, removePrayer, clearPrayers,
  loadPrefs, savePrefs, formatTime,
} from './store.js';

const $ = (id) => document.getElementById(id);
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const pad3 = (value) => String(value).padStart(3, '0');

const els = {
  landing: $('landing'),
  enterBtn: $('enter-btn'),
  enterBtnText: $('enter-btn-text'),
  enterBar: $('enter-bar'),
  enterBarFill: $('enter-bar-fill'),
  landingStatus: $('landing-status'),

  bgCanvas: $('bg-canvas'),
  musicHud: $('music-hud'),
  musicToggle: $('music-toggle'),
  hudLoop: $('hud-loop'),
  hudTrack: $('hud-track'),
  hudLoopLabel: $('hud-loop-label'),
  musicMute: $('music-mute'),
  hudVolume: $('hud-volume'),

  navSanctuary: $('nav-sanctuary'),
  navBook: $('nav-book'),
  navSignal: $('nav-signal'),
  bookCount: $('book-count'),

  portalStage: $('portal-stage'),
  portalState: $('portal-state'),
  portalStateWrap: document.querySelector('.portal-head__right'),
  signalCanvas: $('signal-canvas'),
  signalLabel: $('signal-label'),

  console: $('console'),
  modeVoice: $('mode-voice'),
  modeText: $('mode-text'),
  talkBtn: $('talk-btn'),
  talkText: $('talk-text'),
  talkKbd: $('talk-kbd'),
  talkMeter: $('talk-meter'),
  talkMeterBars: Array.from(document.querySelectorAll('#talk-meter i')),
  inputWrap: document.querySelector('.input-wrap'),
  input: $('prayer-input'),
  charCount: $('char-count'),
  offerBtn: $('offer-btn'),
  offerLabel: $('offer-label'),
  clearBtn: $('clear-btn'),
  voiceHint: $('voice-hint'),

  echoCard: $('echo-card'),
  echoNo: $('echo-no'),
  echoActive: $('echo-active'),
  echoTone: $('echo-tone'),
  echoLead: $('echo-lead'),
  echoMirror: $('echo-mirror'),
  echoStep: $('echo-step'),
  echoAgain: $('echo-again'),
  echoNote: $('echo-note'),

  bookDrawer: $('book-drawer'),
  bookClose: $('book-close'),
  bookTotal: $('book-total'),
  bookClear: $('book-clear'),
  bookList: $('book-list'),

  signalModal: $('signal-modal'),
  signalClose: $('signal-close'),
  signalState: $('signal-state'),
  playhead: $('playhead'),
  signalVolume: $('signal-volume-range'),
  signalVolumeOut: $('signal-volume-out'),

  toast: $('toast'),
};

const state = {
  entered: false,
  entering: false,
  offering: false,
  voiceMode: true,
  bookOpen: false,
  signalOpen: false,
  prayers: loadPrayers(),
  previousLead: null,
  musicError: false,
  musicLoading: false,
  voicePulse: 0,
  voicePrefix: '',
  bookClearTimer: null,
  lastFocus: null,
  lastSignalText: '',
  lastSignalLabel: '',
  charLimit: 600,
};

const BAR_COUNT = 44;

/* -------------------------------------------------------------------------- */
/* 小工具                                                                      */
/* -------------------------------------------------------------------------- */

let toastTimer = 0;
function showToast(message, duration = 2800) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), duration);
}

function joinText(base, addition) {
  const a = String(base || '');
  const b = String(addition || '');
  if (!a.trim()) return b;
  if (!b.trim()) return a;
  if (/\s$/.test(a) || /^\s/.test(b)) return `${a}${b}`;
  const needsSpace = /[A-Za-z0-9]$/.test(a) && /^[A-Za-z0-9]/.test(b);
  return needsSpace ? `${a} ${b}` : `${a}${b}`;
}

function showVoiceHint(message, tone = 'idle') {
  els.voiceHint.textContent = message;
  els.voiceHint.classList.toggle('is-live', tone === 'live');
  els.voiceHint.classList.toggle('is-error', tone === 'error');
}

function defaultIdleHint() {
  if (!voice || !voice.supported) return describeSpeechError('unsupported');
  return '浏览器听写 · 中文（普通话）· 推荐 Edge / Safari';
}

/* -------------------------------------------------------------------------- */
/* 背景与声波                                                                  */
/* -------------------------------------------------------------------------- */

let backdrop = null;
let scope = null;
try {
  backdrop = new AmbientBackdrop(els.bgCanvas);
} catch (error) {
  console.warn('[backdrop]', error);
}
try {
  scope = new SignalScope(els.signalCanvas, BAR_COUNT);
} catch (error) {
  console.warn('[scope]', error);
}

/* -------------------------------------------------------------------------- */
/* 音乐                                                                        */
/* -------------------------------------------------------------------------- */

const music = new SeamlessMusic();
const prefs = loadPrefs();
music.volume = clamp(Number(prefs.volume ?? 0.55), 0, 1);
music.muted = Boolean(prefs.muted);

const SIGNAL_MUSIC_HTML = '<b>SIGNAL // MUSIC</b>SACRED LOOP';
const SIGNAL_VOICE_HTML = '<b>SIGNAL // VOICE</b>LISTENING · ZH-CN';
const SIGNAL_PAUSED_HTML = '<b>SIGNAL // MUSIC</b>PAUSED · LOOP 120s';
const SIGNAL_OFFLINE_HTML = '<b>SIGNAL // MUSIC</b>OFFLINE';

function syncVolumeControls() {
  const pct = Math.round(music.volume * 100);
  if (els.hudVolume) els.hudVolume.value = String(pct);
  if (els.signalVolume) els.signalVolume.value = String(pct);
  if (els.signalVolumeOut) els.signalVolumeOut.textContent = `${pct}%`;
}

function updateMusicUI() {
  const playing = music.playing;
  const ready = music.isReady;
  els.musicHud.classList.toggle('is-paused', !playing);
  els.musicHud.classList.toggle('is-muted', music.muted);
  els.musicHud.classList.toggle('has-error', state.musicError);
  els.musicHud.classList.toggle('is-error', state.musicError);

  if (state.musicError) {
    els.musicToggle.setAttribute('aria-label', '重试播放音乐');
    els.musicToggle.setAttribute('aria-pressed', 'false');
    els.hudLoopLabel.textContent = state.musicLoading ? 'LOADING…' : 'MUSIC OFFLINE · 点击重试';
  } else {
    els.musicToggle.setAttribute('aria-label', playing ? '暂停音乐' : '播放音乐');
    els.musicToggle.setAttribute('aria-pressed', String(!playing));
    els.hudLoopLabel.textContent = state.musicLoading ? 'LOADING…' : (playing ? 'LOOP 120.000s · 04↔124' : 'PAUSED · LOOP 120.000s');
  }

  els.musicMute.setAttribute('aria-label', music.muted ? '取消静音' : '静音');
  els.musicMute.setAttribute('aria-pressed', String(music.muted));
  syncVolumeControls();
}

music.onStateChange = () => updateMusicUI();

music.onWrap = (loopsDone) => {
  // 每次回到 4.000s，给 HUD 与聆听窗一次很轻的脉冲提示。
  if (els.musicHud) {
    els.musicHud.classList.remove('is-looping');
    void els.musicHud.offsetWidth;
    els.musicHud.classList.add('is-looping');
  }
  if (els.portalStage) {
    els.portalStage.classList.add('is-echo');
    window.setTimeout(() => {
      if (!state.offering) els.portalStage.classList.remove('is-echo');
    }, 700);
  }
  if (loopsDone === 1 && state.entered) {
    els.hudLoop?.setAttribute('title', '已无缝回到 04.000s，正在第 1 圈循环');
  }
};

els.hudVolume?.addEventListener('input', () => {
  music.setVolume(Number(els.hudVolume.value) / 100);
  savePrefs({ volume: music.volume });
});

els.signalVolume?.addEventListener('input', () => {
  music.setVolume(Number(els.signalVolume.value) / 100);
  savePrefs({ volume: music.volume });
});

els.musicMute?.addEventListener('click', () => {
  music.setMuted(!music.muted);
  savePrefs({ muted: music.muted });
});

els.musicToggle?.addEventListener('click', async () => {
  if (state.musicLoading || state.entering) return;
  if (!music.isReady) {
    state.musicLoading = true;
    state.musicError = false;
    updateMusicUI();
    try {
      await music.prime();
      await music.load();
      await music.start({ fadeIn: 0.6 });
      state.musicError = false;
      showToast('音乐已恢复 · 前奏 4 秒后进入无缝循环');
    } catch (error) {
      console.warn('[music retry]', error);
      state.musicError = true;
      showToast('音乐仍然无法加载，请检查网络后再点一次播放键');
    } finally {
      state.musicLoading = false;
      updateMusicUI();
    }
    return;
  }
  try {
    await music.toggle();
  } catch (error) {
    console.warn('[music toggle]', error);
    showToast('音乐播放失败，请再点一次播放键');
  }
});

/* -------------------------------------------------------------------------- */
/* 入场                                                                        */
/* -------------------------------------------------------------------------- */

async function enterSanctuary() {
  if (state.entering || state.entered) return;
  state.entering = true;
  els.enterBtn.disabled = true;
  els.enterBtn.classList.add('is-loading');
  els.enterBtnText.textContent = '正在调谐频道';
  els.enterBar.classList.add('is-visible');
  els.enterBarFill.style.width = '5%';
  els.landingStatus.classList.remove('is-error');
  els.landingStatus.textContent = '正在唤醒静默频道 · 载入 Σntrance: Dynamis …';

  let audioOk = false;
  let audioError = '';
  const startedAt = performance.now();

  try {
    await music.prime();
    await music.load((fraction) => {
      const pct = Math.round(clamp(fraction, 0, 1) * 100);
      els.enterBarFill.style.width = `${Math.max(5, pct)}%`;
      els.enterBtnText.textContent = pct < 100 ? `正在调谐 ${pct}%` : '即将进入';
      els.landingStatus.textContent = pct < 100
        ? `正在载入音乐 ${pct}% · 共 124 秒，其中 120 秒将无限循环`
        : '音乐已就绪 · 正在接入圣所';
    });
    await music.start({ fadeIn: 0.9 });
    audioOk = true;
  } catch (error) {
    console.warn('[enter]', error);
    audioError = error?.message || String(error);
    state.musicError = true;
  }

  // 让转场至少有一个呼吸的长度，不至于闪一下就过去。
  const elapsed = performance.now() - startedAt;
  if (elapsed < 420) await wait(420 - elapsed);

  state.entered = true;
  state.entering = false;
  updateMusicUI();

  if (audioOk) {
    els.landingStatus.textContent = '静默频道已接入 · 音乐开始，4 秒后进入 120 秒无缝循环';
    els.enterBtnText.textContent = '进入圣所';
    showToast('已接入静默频道 · 音乐在 4 秒后进入无缝循环', 3200);
  } else {
    els.landingStatus.textContent = '音乐未能载入，但圣所仍可进入 · 进入后点右上角播放键可重试';
    els.landingStatus.classList.add('is-error');
    els.enterBtnText.textContent = '进入圣所';
    showToast('音乐暂时没能加载；祈祷与回响不受影响，点右上角播放键可重试', 4200);
  }

  els.enterBtn.classList.remove('is-loading');
  els.landing.classList.add('is-leaving');
  document.body.classList.remove('is-locked');
  els.landing.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => {
    els.landing.hidden = true;
    els.enterBtn.disabled = false;
  }, 720);

  // 入场后把焦点交给圣所的主标题区域，方便键盘用户继续 Tab。
  els.console?.setAttribute('tabindex', '-1');
}

els.enterBtn?.addEventListener('click', enterSanctuary);

/* -------------------------------------------------------------------------- */
/* 语音                                                                        */
/* -------------------------------------------------------------------------- */

let voice = null;

function setInputText(value) {
  const next = String(value ?? '').slice(0, state.charLimit);
  els.input.value = next;
  autoGrowInput();
  updateInputState();
}

function autoGrowInput() {
  const value = els.input.value;
  if (!value) {
    els.input.style.height = '';
    return;
  }
  els.input.style.height = 'auto';
  const max = window.innerWidth <= 620 ? 200 : 220;
  els.input.style.height = `${Math.min(max, Math.max(108, els.input.scrollHeight))}px`;
  els.input.scrollTop = els.input.scrollHeight;
}

function updateInputState() {
  const len = els.input.value.length;
  els.charCount.textContent = `${len} / ${state.charLimit}`;
  els.charCount.classList.toggle('is-near', len >= state.charLimit - 60);
  const empty = !els.input.value.trim();
  els.offerBtn.disabled = state.offering || empty;
  els.clearBtn.disabled = state.offering || (!els.input.value && !(voice && voice.isActive));
  updateTalkAvailability();
}

function updateTalkAvailability() {
  if (!voice) return;
  els.talkBtn.disabled = state.offering || !voice.supported;
}

function setMode(mode, { focus = false } = {}) {
  const isVoice = mode === 'voice';
  state.voiceMode = isVoice;
  els.modeVoice.setAttribute('aria-pressed', String(isVoice));
  els.modeText.setAttribute('aria-pressed', String(!isVoice));
  if (!isVoice && focus) els.input.focus();
}

function setPortalStatus(text, live = false) {
  els.portalState.textContent = text;
  els.portalStateWrap?.classList.toggle('is-live', live);
  els.portalStage.classList.toggle('is-listening', live);
}

function setTalkVisual(mode) {
  // mode: 'idle' | 'starting' | 'listening'
  const active = mode !== 'idle';
  els.talkBtn.classList.toggle('is-starting', mode === 'starting');
  els.talkBtn.classList.toggle('is-listening', mode === 'listening');
  els.talkBtn.setAttribute('aria-pressed', String(active));
  els.inputWrap.classList.toggle('is-listening', active);
  if (mode === 'starting') {
    els.talkText.textContent = '准备聆听…';
    els.talkKbd.textContent = '取消';
  } else if (mode === 'listening') {
    els.talkText.textContent = '正在聆听…';
    els.talkKbd.textContent = '结束';
  } else {
    els.talkText.textContent = '开口诉说';
    els.talkKbd.textContent = voice && voice.supported ? '空格' : '不可用';
    els.talkMeterBars.forEach((bar) => { bar.style.height = ''; });
  }
}

function handleVoiceState(nextState, extra = {}) {
  if (nextState === 'starting') {
    setMode('voice');
    setTalkVisual('starting');
    setPortalStatus('LISTENING / 准备聆听', true);
    showVoiceHint('正在请求麦克风并连接语音听写……', 'live');
    els.input.placeholder = '正在准备聆听，请稍候……';
    state.voicePulse = Math.max(state.voicePulse, 0.55);
    updateInputState();
    return;
  }
  if (nextState === 'listening') {
    setTalkVisual('listening');
    setPortalStatus('LISTENING / 聆听中', true);
    showVoiceHint('正在聆听。说完后点击「献给神」，或再点一次按钮结束。', 'live');
    els.input.placeholder = '请开口，我在听……';
    state.voicePulse = Math.max(state.voicePulse, 0.6);
    updateInputState();
    return;
  }

  // idle / error
  setTalkVisual('idle');
  els.input.placeholder = '也可以直接写在这里……';
  if (state.bookOpen || state.signalOpen) {
    // 抽屉/弹窗打开时保持圣所原状
  }
  setPortalStatus(els.echoCard.classList.contains('has-echo') ? 'ECHO / 回响' : 'STANDBY / 静候', false);
  if (extra.reason === 'no-speech') {
    showVoiceHint(describeSpeechError('no-speech'), 'error');
  } else if (extra.reason === 'unsupported') {
    showVoiceHint(describeSpeechError('unsupported'), 'idle');
  } else if (nextState === 'error') {
    // 具体错误文案已由 onError 写入，这里不覆盖
  } else if (extra.reason === 'restart-failed' || extra.reason === 'start-failed' || extra.reason === 'timeout') {
    showVoiceHint('聆听中断了。可以再点一次按钮，或直接写下祷告。', 'error');
  } else if (extra.reason === 'aborted') {
    showVoiceHint(defaultIdleHint(), 'idle');
  } else if (extra.reason === 'stopped') {
    const hasText = Boolean(els.input.value.trim());
    showVoiceHint(hasText ? '已结束聆听。检查一下文字，然后点击「献给神」。' : '没有听清。再试一次，或直接写下祷告。', hasText ? 'idle' : 'error');
  } else {
    showVoiceHint(defaultIdleHint(), 'idle');
  }
  updateInputState();
}

function handleVoiceError(code, message, { fatal = false } = {}) {
  showVoiceHint(message, 'error');
  state.voicePulse = 0;
  if (code === 'unsupported') {
    setMode('text', { focus: false });
    setTalkVisual('idle');
    updateInputState();
  }
  if (fatal) {
    setPortalStatus(els.echoCard.classList.contains('has-echo') ? 'ECHO / 回响' : 'STANDBY / 静候', false);
    updateInputState();
  }
}

voice = new VoiceListener({
  onText(text) {
    if (!voice.isActive) return;
    const combined = joinText(state.voicePrefix, text);
    els.input.value = combined.slice(0, state.charLimit);
    els.input.style.height = 'auto';
    const max = window.innerWidth <= 620 ? 200 : 220;
    els.input.style.height = `${Math.min(max, Math.max(108, els.input.scrollHeight))}px`;
    els.input.scrollTop = els.input.scrollHeight;
    const len = els.input.value.length;
    els.charCount.textContent = `${len} / ${state.charLimit}`;
    els.charCount.classList.toggle('is-near', len >= state.charLimit - 60);
    els.offerBtn.disabled = !els.input.value.trim();
    els.clearBtn.disabled = false;
    state.voicePulse = 1;
  },
  onState(nextState, extra) {
    handleVoiceState(nextState, extra);
  },
  onError(code, message, options) {
    handleVoiceError(code, message, options);
  },
  onPulse() {
    state.voicePulse = Math.min(1, state.voicePulse + 0.62);
  },
});

async function startListening() {
  if (state.offering || voice.isActive) return;
  if (!voice.supported) {
    handleVoiceError('unsupported', describeSpeechError('unsupported'), { fatal: false });
    setMode('text', { focus: true });
    return;
  }
  setMode('voice', { focus: false });
  state.voicePrefix = els.input.value;
  await voice.start();
}

async function stopListening() {
  if (!voice.isActive) return { text: voice.combinedText(), reason: 'inactive' };
  return voice.stop();
}

async function toggleVoice() {
  if (state.offering) return;
  if (voice.isActive) {
    await stopListening();
    els.input.focus({ preventScroll: true });
    return;
  }
  await startListening();
}

els.talkBtn?.addEventListener('click', toggleVoice);

els.modeVoice?.addEventListener('click', () => {
  setMode('voice');
  if (!voice.supported) {
    showVoiceHint(describeSpeechError('unsupported'), 'error');
    return;
  }
  if (!voice.isActive) {
    showVoiceHint('点击下方黑色按钮「开口诉说」，或直接按空格键开始。', 'idle');
  }
});

els.modeText?.addEventListener('click', async () => {
  if (voice.isActive) {
    await stopListening();
    showVoiceHint('已切换到文字。写完后按「献给神」，或按 Ctrl / ⌘ + Enter。', 'idle');
  } else {
    showVoiceHint('写下来也很好。写完后按「献给神」，或按 Ctrl / ⌘ + Enter。', 'idle');
  }
  setMode('text', { focus: true });
});

els.input?.addEventListener('input', async () => {
  if (voice.isActive) {
    await stopListening();
    showVoiceHint('已切换到手动输入。写完后点击「献给神」。', 'idle');
  }
  setMode('text', { focus: false });
  autoGrowInput();
  updateInputState();
});

els.clearBtn?.addEventListener('click', () => {
  if (state.offering) return;
  if (voice.isActive) voice.abort();
  setMode('text', { focus: false });
  setInputText('');
  showVoiceHint(voice.supported ? '已经清空。想再说一次，或写下来都可以。' : defaultIdleHint(), 'idle');
  els.input.focus({ preventScroll: true });
});

/* -------------------------------------------------------------------------- */
/* 献上祷告与回响                                                              */
/* -------------------------------------------------------------------------- */

function playChime(kind = 'offer') {
  if (!music.ctx || music.muted) return;
  const ctx = music.ctx;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const base = ctx.currentTime + 0.03;
  const freqs = kind === 'offer'
    ? [523.25, 659.25, 783.99, 1046.5]
    : [783.99, 659.25, 523.25];
  const spacing = kind === 'offer' ? 0.08 : 0.11;
  freqs.forEach((freq, index) => {
    const start = base + index * spacing;
    const out = ctx.createGain();
    out.gain.value = kind === 'offer' ? 0.85 : 0.55;
    out.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.05, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + 1.35);

    const harm = ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(freq * 2, start);
    const hgain = ctx.createGain();
    hgain.gain.setValueAtTime(0.0001, start);
    hgain.gain.exponentialRampToValueAtTime(0.011, start + 0.012);
    hgain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
    harm.connect(hgain);
    hgain.connect(out);
    harm.start(start);
    harm.stop(start + 0.8);
  });
}

function getVoidTarget() {
  const rect = els.portalStage.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: Math.max(48, rect.top + rect.height * 0.5),
  };
}

function setOfferingUI(active) {
  els.offerBtn.classList.toggle('is-busy', active);
  els.offerLabel.textContent = active ? '正在献上' : '献给神';
  els.input.readOnly = active;
  if (active) {
    els.talkBtn.disabled = true;
    els.clearBtn.disabled = true;
    els.offerBtn.disabled = true;
    els.portalStage.classList.add('is-offering');
    els.portalStage.classList.remove('is-echo');
    setPortalStatus('OFFERING / 献上中', false);
  } else {
    els.portalStage.classList.remove('is-offering');
    els.portalStage.classList.toggle('is-listening', voice.isActive);
    setPortalStatus(els.echoCard.classList.contains('has-echo') ? 'ECHO / 回响' : 'STANDBY / 静候', voice.isActive);
    updateInputState();
  }
}

function renderEcho(entry) {
  const tone = TONES[entry.toneId] || TONES.voice;
  els.echoTone.innerHTML = toneChipHTML(tone);
  els.echoLead.textContent = entry.lead;
  els.echoMirror.textContent = entry.mirror;
  els.echoStep.textContent = entry.step;
  els.echoNo.textContent = `NO.${pad3(entry.seq || 0)} // ${formatTime(entry.ts)}`;
  els.echoCard.classList.toggle('is-crisis', Boolean(entry.crisis));
  els.echoNote.textContent = entry.crisis
    ? '如果你正处于危险中，请优先联系身边可信任的人，或拨打 120 / 110。'
    : '回响来自你的话语，不是神谕，也不代替专业帮助。';
  els.echoCard.classList.add('has-echo');
  els.echoActive.classList.remove('is-shown');
  void els.echoActive.offsetWidth;
  els.echoActive.classList.add('is-shown');
}

async function handleOffer() {
  if (state.offering || state.entering) return;
  if (!state.entered) return;

  if (voice.isActive) {
    await stopListening();
  }

  let text = els.input.value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) {
    showVoiceHint('还没有可以献上的话。先说一句，或写下一句，再点「献给神」。', 'error');
    els.input.focus({ preventScroll: true });
    return;
  }
  if (text.length > state.charLimit) {
    text = text.slice(0, state.charLimit);
    setInputText(text);
  }

  state.offering = true;
  setOfferingUI(true);
  playChime('offer');

  const fromRect = els.offerBtn.getBoundingClientRect();
  if (backdrop) {
    backdrop.burst({ fromRect, target: getVoidTarget() });
  }

  try {
    await wait(reduceMotion() ? 150 : 860);

    const echo = generateEcho(text, { previousLead: state.previousLead });
    state.previousLead = echo.lead;

    const currentPrefs = loadPrefs();
    const seq = (Number(currentPrefs.prayerSeq) || 0) + 1;
    savePrefs({ prayerSeq: seq });

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      seq,
      ts: Date.now(),
      text,
      toneId: echo.tone.id,
      crisis: Boolean(echo.crisis),
      lead: echo.lead,
      mirror: echo.mirror,
      step: echo.step,
    };

    state.prayers = addPrayer(entry);
    updateBookBadge();
    renderEcho(entry);
    playChime('echo');

    setInputText('');
    state.voicePrefix = '';
    state.offering = false;
    setOfferingUI(false);
    showVoiceHint(voice.supported ? defaultIdleHint() : defaultIdleHint(), 'idle');

    // 把回响带入视野，并把焦点交给它，读屏会朗读新的回响。
    els.echoCard.tabIndex = -1;
    els.echoCard.style.outline = 'none';
    const rect = els.echoCard.getBoundingClientRect();
    if (rect.bottom > window.innerHeight + 12 || rect.top > window.innerHeight - 140) {
      els.echoCard.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' });
    }
    try { els.echoCard.focus({ preventScroll: true }); } catch { /* noop */ }

    showToast(`祷告已封存为 NO.${pad3(seq)} · 只保存在这台设备`);
  } catch (error) {
    console.warn('[offer]', error);
    state.offering = false;
    setOfferingUI(false);
    showToast('献上时出了点问题，请再试一次');
  }
}

els.offerBtn?.addEventListener('click', handleOffer);

els.echoAgain?.addEventListener('click', () => {
  const target = els.console;
  const rect = target.getBoundingClientRect();
  if (rect.top < 0 || rect.top > window.innerHeight - 160) {
    target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  if (voice && voice.supported) {
    setMode('voice', { focus: false });
    showVoiceHint('再说一句吧。点击「开口诉说」开始说话，或直接写在这里。', 'idle');
  } else {
    showVoiceHint(defaultIdleHint(), 'idle');
  }
  els.input.focus({ preventScroll: true });
});

/* -------------------------------------------------------------------------- */
/* 祷告簿                                                                      */
/* -------------------------------------------------------------------------- */

function updateBookBadge() {
  const count = state.prayers.length;
  els.bookCount.textContent = String(count);
  els.bookTotal.textContent = `共 ${count} 条封存的祷告`;
  els.bookClear.disabled = count === 0;
  resetBookClearConfirm();
}

function resetBookClearConfirm() {
  window.clearTimeout(state.bookClearTimer);
  els.bookClear.classList.remove('is-confirming');
  els.bookClear.textContent = '清空全部';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function renderBook() {
  els.bookList.replaceChildren();
  const list = state.prayers;
  if (!list.length) {
    const empty = el('div', 'book-empty');
    empty.innerHTML = '<b>还没有封存的祷告</b>第一次开口之后，它会安静地记在这里。只在这台设备上，不会上传。';
    els.bookList.append(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  list.forEach((entry) => {
    const tone = TONES[entry.toneId] || TONES.voice;
    const card = el('article', `book-card${entry.crisis ? ' is-crisis' : ''}`);
    card.dataset.id = entry.id;

    const top = el('div', 'book-card__top');
    const chipWrap = el('div', 'book-card__tone');
    chipWrap.innerHTML = toneChipHTML(tone, 'tone-chip--sm');
    const meta = el('div', 'book-card__meta');
    meta.append(el('span', 'book-card__no', `NO.${pad3(entry.seq || 0)}`));
    meta.append(el('span', 'book-card__time', formatTime(entry.ts)));
    top.append(chipWrap, meta);

    const text = el('p', 'book-card__text', entry.text);
    const echo = el('p', 'book-card__echo', entry.lead);
    echo.style.setProperty('--tone', tone.color);

    const step = el('div', 'book-card__step');
    step.append(el('b', '', 'STEP // 今日一步'));
    step.append(document.createTextNode(entry.step));

    const foot = el('div', 'book-card__foot');
    foot.append(el('span', 'book-card__date', `${tone.zh} · ${tone.en}`));
    const del = el('button', 'book-card__del', '删除');
    del.type = 'button';
    del.dataset.delete = entry.id;
    del.setAttribute('aria-label', `删除第 ${entry.seq || 0} 条祷告`);
    foot.append(del);

    card.append(top, text, echo, step, foot);
    fragment.append(card);
  });
  els.bookList.append(fragment);
}

els.bookList?.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-delete]');
  if (!button) return;
  const id = button.dataset.delete;
  state.prayers = removePrayer(id);
  updateBookBadge();
  renderBook();
  showToast('已删除这条祷告');
});

els.bookClear?.addEventListener('click', () => {
  if (!state.prayers.length) return;
  if (!els.bookClear.classList.contains('is-confirming')) {
    els.bookClear.classList.add('is-confirming');
    els.bookClear.textContent = '再点一次 · 确认清空';
    window.clearTimeout(state.bookClearTimer);
    state.bookClearTimer = window.setTimeout(resetBookClearConfirm, 3600);
    return;
  }
  state.prayers = clearPrayers();
  updateBookBadge();
  renderBook();
  showToast('祷告簿已清空');
});

/* -------------------------------------------------------------------------- */
/* 抽屉与弹窗                                                                  */
/* -------------------------------------------------------------------------- */

function anyLayerOpen() {
  return state.bookOpen || state.signalOpen;
}

function syncBodyLock() {
  if (!state.entered) {
    document.body.classList.add('is-locked');
    return;
  }
  document.body.classList.toggle('is-locked', anyLayerOpen());
}

function openLayer(kind) {
  if (!state.entered) return;
  const wasAnyOpen = anyLayerOpen();
  if (kind === 'book') {
    if (state.signalOpen) closeLayer('signal', false);
    if (!wasAnyOpen) state.lastFocus = document.activeElement;
    state.bookOpen = true;
    renderBook();
    updateBookBadge();
    els.bookDrawer.classList.add('is-open');
    els.bookDrawer.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    window.setTimeout(() => els.bookClose?.focus({ preventScroll: true }), 90);
  } else {
    if (state.bookOpen) closeLayer('book', false);
    if (!wasAnyOpen) state.lastFocus = document.activeElement;
    state.signalOpen = true;
    syncVolumeControls();
    syncSignalUI();
    els.signalModal.classList.add('is-open');
    els.signalModal.setAttribute('aria-hidden', 'false');
    syncBodyLock();
    window.setTimeout(() => els.signalClose?.focus({ preventScroll: true }), 90);
  }
}

function closeLayer(kind, restoreFocus = true) {
  if (kind === 'book') {
    if (!state.bookOpen) return;
    state.bookOpen = false;
    resetBookClearConfirm();
    els.bookDrawer.classList.remove('is-open');
    els.bookDrawer.setAttribute('aria-hidden', 'true');
  } else {
    if (!state.signalOpen) return;
    state.signalOpen = false;
    els.signalModal.classList.remove('is-open');
    els.signalModal.setAttribute('aria-hidden', 'true');
  }
  syncBodyLock();
  if (!anyLayerOpen() && restoreFocus) {
    const target = state.lastFocus;
    state.lastFocus = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) {
      target.focus({ preventScroll: true });
    }
  }
}

function trapFocus(container, event) {
  if (event.key !== 'Tab' || !container) return;
  const focusables = Array.from(container.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter((node) => node.getClientRects().length > 0);
  if (!focusables.length) {
    event.preventDefault();
    container.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

els.navBook?.addEventListener('click', () => openLayer('book'));
els.navSignal?.addEventListener('click', () => openLayer('signal'));
els.hudLoop?.addEventListener('click', () => openLayer('signal'));
els.bookClose?.addEventListener('click', () => closeLayer('book'));
els.signalClose?.addEventListener('click', () => closeLayer('signal'));
els.bookDrawer?.querySelector('[data-close="book"]')?.addEventListener('click', () => closeLayer('book'));
els.signalModal?.querySelector('[data-close="signal"]')?.addEventListener('click', () => closeLayer('signal'));

els.navSanctuary?.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
});

/* -------------------------------------------------------------------------- */
/* 音律弹窗：循环示意与播放头                                                  */
/* -------------------------------------------------------------------------- */

const MAP = { introW: 12, loopW: 72, tailW: 16 };

function syncSignalUI() {
  const pos = music.getPosition();
  const pct = pos < LOOP_SPEC.loopStart
    ? (pos / LOOP_SPEC.loopStart) * MAP.introW
    : MAP.introW + ((pos - LOOP_SPEC.loopStart) / LOOP_SPEC.loopLength) * MAP.loopW;
  els.playhead.style.left = `${clamp(pct, 0, MAP.introW + MAP.loopW)}%`;

  let label = '等待音乐';
  let extraClass = '';
  if (state.musicError) {
    label = '音乐离线 · 点击 HUD 重试';
    extraClass = 'is-error';
  } else if (state.musicLoading) {
    label = '载入中…';
    extraClass = 'is-paused';
  } else if (!music.isReady) {
    label = '等待进入圣所';
  } else if (!music.playing) {
    label = '已暂停 · 播放头保留';
    extraClass = 'is-paused';
  } else if (pos < LOOP_SPEC.loopStart) {
    label = '前奏 · 仅播放一次';
  } else if (music.loopsDone < 1) {
    label = '主体 · 即将进入循环';
  } else {
    label = `无缝循环中 · 已回环 ${music.loopsDone} 次`;
  }
  if (label !== state.lastSignalText) {
    state.lastSignalText = label;
    els.signalState.textContent = label;
  }
  els.signalState.classList.toggle('is-paused', extraClass === 'is-paused');
  els.signalState.classList.toggle('is-error', extraClass === 'is-error');
}

/* -------------------------------------------------------------------------- */
/* 主循环：声波条、电平表、播放头                                              */
/* -------------------------------------------------------------------------- */

function synthesizeVoiceBars(now) {
  const t = now / 1000;
  const active = voice.isActive;
  const energy = active ? 0.16 + Math.max(voice.getLevel(), state.voicePulse * 0.72) : 0.3;
  const out = new Array(BAR_COUNT);
  for (let i = 0; i < BAR_COUNT; i += 1) {
    const env = Math.sin(((i + 1) / (BAR_COUNT + 1)) * Math.PI);
    const wobbleA = 0.5 + 0.5 * Math.sin(t * (5.1 + (i % 5) * 0.72) + i * 0.63);
    const wobbleB = 0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.13);
    const value = env * (0.25 + energy * (0.52 * wobbleA + 0.34 * wobbleB));
    out[i] = clamp(value, 0, 1);
  }
  return out;
}

function updateTalkMeter(bars, active) {
  if (!active || !els.talkMeterBars.length) return;
  const n = els.talkMeterBars.length;
  for (let i = 0; i < n; i += 1) {
    const idx = Math.floor(((i + 0.5) / n) * BAR_COUNT);
    const value = clamp(bars[idx] ?? 0, 0.08, 1);
    els.talkMeterBars[i].style.height = `${Math.round(16 + value * 76)}%`;
  }
}

function updateSignalLabel(mode) {
  let html;
  if (mode === 'voice') html = SIGNAL_VOICE_HTML;
  else if (state.musicError) html = SIGNAL_OFFLINE_HTML;
  else if (music.isReady && !music.playing) html = SIGNAL_PAUSED_HTML;
  else html = SIGNAL_MUSIC_HTML;
  if (html !== state.lastSignalLabel) {
    state.lastSignalLabel = html;
    if (els.signalLabel) els.signalLabel.innerHTML = html;
  }
}

let lastFrame = performance.now();
function frame(now) {
  const delta = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  state.voicePulse = Math.max(0, state.voicePulse - delta * 1.5);

  music.update();

  const activeVoice = Boolean(voice && (voice.isActive || state.offering));
  let bars;
  let mode;
  if (activeVoice) {
    mode = 'voice';
    const realBars = voice && voice.isActive ? voice.getBars(BAR_COUNT) : null;
    bars = realBars || synthesizeVoiceBars(now);
  } else {
    mode = 'music';
    bars = music.getBars(BAR_COUNT);
  }

  scope?.render(bars, mode);
  updateSignalLabel(mode);
  updateTalkMeter(bars, activeVoice);

  if (state.signalOpen) syncSignalUI();

  window.requestAnimationFrame(frame);
}

/* -------------------------------------------------------------------------- */
/* 全局键盘与页面事件                                                          */
/* -------------------------------------------------------------------------- */

function isTypingTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

document.addEventListener('keydown', (event) => {
  if (!state.entered) return;

  if (event.key === 'Escape') {
    if (state.signalOpen) { closeLayer('signal'); event.preventDefault(); return; }
    if (state.bookOpen) { closeLayer('book'); event.preventDefault(); return; }
  }

  if (state.signalOpen) {
    trapFocus(els.signalModal.querySelector('.modal__card'), event);
    return;
  }
  if (state.bookOpen) {
    trapFocus(els.bookDrawer.querySelector('.drawer__panel'), event);
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    handleOffer();
    return;
  }

  if (event.code === 'Space' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (isTypingTarget(event.target)) return;
    const tag = event.target instanceof Element ? event.target.tagName : '';
    if (tag === 'BUTTON' || tag === 'A') return; // 让按钮自己响应空格
    event.preventDefault();
    toggleVoice();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && voice && voice.isActive) {
    voice.abort();
    showVoiceHint('页面已切到后台，聆听自动停止。回来后可以再试一次。', 'idle');
  }
});

window.addEventListener('resize', () => {
  autoGrowInput();
}, { passive: true });

/* -------------------------------------------------------------------------- */
/* 启动                                                                        */
/* -------------------------------------------------------------------------- */

function hydrateFromPrefs() {
  syncVolumeControls();
  updateMusicUI();
  state.prayers = loadPrayers();
  updateBookBadge();
  renderBook();
  setMode('voice');
  setTalkVisual('idle');
  updateInputState();
  if (!voice.supported) {
    setMode('text');
    showVoiceHint(describeSpeechError('unsupported'), 'idle');
  } else {
    showVoiceHint(defaultIdleHint(), 'idle');
  }
  setPortalStatus('STANDBY / 静候', false);
}

hydrateFromPrefs();
window.requestAnimationFrame((now) => {
  lastFrame = now;
  window.requestAnimationFrame(frame);
});

// 供浏览器自动化测试与调试使用（不影响正常访问）。
window.__ORATIO__ = {
  state,
  music,
  voice,
  openLayer,
  closeLayer,
  handleOffer,
};
