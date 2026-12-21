// 一个页面，一句话，一个按钮。
// 点击「祈祷」把祷告送出去；不保存任何内容，也不留下任何记录。
// 按住按钮可以开口说出来，松手即献上。
// 背景音乐使用 music.js 里的采样级无缝循环（4.000s ↔ 124.000s，120 秒）。

import { SeamlessMusic } from './music.js';

const VERSE = '祈求吧，汝将得偿所愿';
const PALETTE = ['#b7a6e3', '#a5d6c5', '#ebd99b', '#f6b3aa', '#c8f169', '#faf9f5'];

const stage = document.getElementById('stage');
const verse = document.getElementById('verse');
const prayBtn = document.getElementById('pray-btn');
const chips = document.getElementById('chips');
const ash = document.getElementById('ash');

const reducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* -------------------------------------------------------------------------- */
/* 背景音乐：能自动播放就直接播；被浏览器拦截时，第一次触碰立刻接上           */
/* -------------------------------------------------------------------------- */

const music = new SeamlessMusic();
music.volume = 0.52;

let starting = false;

async function startMusic(fadeIn = 0.9) {
  if (starting) return;
  if (music.playing && (!music.ctx || music.ctx.state === 'running')) return;
  starting = true;
  try {
    await music.prime();
    if (!music.isReady) await music.load();
    if (!music.playing) await music.start({ fadeIn });
    if (music.ctx && music.ctx.state === 'suspended') {
      music.ctx.resume().catch(() => { /* 等下一次手势 */ });
    }
  } catch (error) {
    console.warn('[music]', error);
  } finally {
    starting = false;
  }
}

// 页面一打开就尝试自动播放（已允许自动播放的浏览器会直接响）。
startMusic(1.2);

// 大多数浏览器默认拦截无交互的自动播放：第一次点击、触摸、按键或滚动时立刻接上。
const wakeMusic = () => startMusic(0.9);
window.addEventListener('pointerdown', wakeMusic, { passive: true, capture: true });
window.addEventListener('touchstart', wakeMusic, { passive: true, capture: true });
window.addEventListener('keydown', wakeMusic, { capture: true });
window.addEventListener('wheel', wakeMusic, { passive: true, capture: true });
window.addEventListener('scroll', wakeMusic, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) startMusic(0.6);
});
window.addEventListener('pageshow', () => startMusic(0.6));

/* -------------------------------------------------------------------------- */
/* 飘落的灰白方块                                                              */
/* -------------------------------------------------------------------------- */

function seedAsh() {
  if (!ash || reducedMotion()) return;
  const compact = window.innerWidth < 720;
  const count = compact ? 14 : 26;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const flake = document.createElement('i');
    flake.className = 'flake';
    if (i % 9 === 0) flake.classList.add('is-tint');
    else if (i % 11 === 0) flake.classList.add('is-chip');
    const size = 4 + Math.random() * 6;
    flake.style.cssText = [
      `left:${(Math.random() * 100).toFixed(2)}%`,
      `width:${size.toFixed(1)}px`,
      `height:${size.toFixed(1)}px`,
      `--dur:${(8 + Math.random() * 10).toFixed(1)}s`,
      `--delay:${(-Math.random() * 18).toFixed(1)}s`,
      `--drift:${(-50 + Math.random() * 100).toFixed(0)}px`,
      `--spin:${(Math.random() * 720 - 360).toFixed(0)}deg`,
      `--o:${(0.4 + Math.random() * 0.45).toFixed(2)}`,
    ].join(';');
    frag.appendChild(flake);
  }
  ash.replaceChildren(frag);
}

seedAsh();

/* -------------------------------------------------------------------------- */
/* 献上：光晕 + 小方块飞向天上 + 句子升起                                      */
/* -------------------------------------------------------------------------- */

let sendLock = false;
let restoreTimer = 0;

function burst() {
  if (reducedMotion() || !chips) return;
  const rect = prayBtn.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < 18; i += 1) {
    const chip = document.createElement('i');
    chip.className = 'chip';
    const size = 5 + Math.random() * 9;
    const dx = (Math.random() - 0.5) * 240;
    const rise = 40 + Math.random() * 54; // 负的 vh
    const rot = (Math.random() - 0.5) * 540;
    const dur = 0.75 + Math.random() * 0.55;
    const delay = Math.random() * 0.12;
    chip.style.cssText = [
      `left:${(cx + (Math.random() - 0.5) * rect.width * 0.55).toFixed(1)}px`,
      `top:${(cy + (Math.random() - 0.5) * rect.height * 0.55).toFixed(1)}px`,
      `width:${size.toFixed(1)}px`,
      `height:${size.toFixed(1)}px`,
      `background:${PALETTE[i % PALETTE.length]}`,
      `--dx:${dx.toFixed(0)}px`,
      `--rise:-${rise.toFixed(0)}vh`,
      `--rot:${rot.toFixed(0)}deg`,
      `--dur:${dur.toFixed(2)}s`,
      `--delay:${delay.toFixed(2)}s`,
    ].join(';');
    chips.appendChild(chip);
    chip.addEventListener('animationend', () => chip.remove(), { once: true });
  }
}

function send() {
  if (sendLock) return;
  sendLock = true;
  window.setTimeout(() => {
    sendLock = false;
  }, 480);

  stage.classList.remove('is-sending');
  void stage.offsetWidth;
  stage.classList.add('is-sending');
  burst();

  window.clearTimeout(restoreTimer);
  restoreTimer = window.setTimeout(() => {
    stage.classList.remove('is-sending');
    verse.textContent = VERSE;
    verse.classList.remove('is-returning');
    void verse.offsetWidth;
    verse.classList.add('is-returning');
    verse.addEventListener('animationend', () => verse.classList.remove('is-returning'), { once: true });
  }, 900);
}

/* -------------------------------------------------------------------------- */
/* 按住说话（可选增强）：同一枚按钮，按住开口，松开献上                       */
/* -------------------------------------------------------------------------- */

let SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const HOLD_MS = 260;

let rec = null;
let listening = false;
let spoken = '';
let holdTimer = 0;
let suppressClick = false;

function collectTranscript(event) {
  let text = '';
  for (let i = 0; i < event.results.length; i += 1) {
    text += event.results[i][0]?.transcript || '';
  }
  return text.replace(/\s+/g, ' ').trim();
}

function startListening() {
  if (!SR || listening) return;
  spoken = '';
  let r;
  try {
    r = new SR();
    r.lang = 'zh-CN';
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
  } catch {
    return;
  }

  r.onresult = (event) => {
    if (rec !== r) return;
    const text = collectTranscript(event);
    if (text) {
      spoken = text;
      verse.textContent = text;
    }
  };
  r.onerror = () => {
    // 听写不可用时保持安静：松开按钮仍然会把祷告送出去。
  };
  r.onend = () => {
    if (rec === r) {
      listening = false;
      stage.classList.remove('is-listening');
      rec = null;
    }
  };

  rec = r;
  listening = true;
  stage.classList.add('is-listening');
  try {
    r.start();
  } catch {
    listening = false;
    rec = null;
    stage.classList.remove('is-listening');
  }
}

function stopListening() {
  if (!listening || !rec) return Promise.resolve();
  listening = false;
  const r = rec;
  rec = null;
  stage.classList.remove('is-listening');
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    r.onend = finish;
    r.onerror = finish;
    r.onresult = (event) => {
      const text = collectTranscript(event);
      if (text) {
        spoken = text;
        verse.textContent = text;
      }
    };
    try {
      r.stop();
    } catch {
      finish();
    }
    window.setTimeout(finish, 280);
  });
}

function resetListening() {
  window.clearTimeout(holdTimer);
  if (listening) {
    listening = false;
    const r = rec;
    rec = null;
    stage.classList.remove('is-listening');
    if (r) {
      r.onresult = null;
      r.onerror = null;
      r.onend = null;
      try {
        r.abort();
      } catch {
        /* noop */
      }
    }
  }
  spoken = '';
  if (!stage.classList.contains('is-sending')) verse.textContent = VERSE;
}

prayBtn.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  suppressClick = false;
  spoken = '';
  try {
    prayBtn.setPointerCapture(event.pointerId);
  } catch {
    /* noop */
  }
  window.clearTimeout(holdTimer);
  if (!SR) return;
  holdTimer = window.setTimeout(() => {
    startListening();
  }, HOLD_MS);
});

prayBtn.addEventListener('pointerup', async () => {
  window.clearTimeout(holdTimer);
  if (!listening) return; // 短按：交给 click 处理
  suppressClick = true;
  await stopListening();
  send();
});

prayBtn.addEventListener('pointercancel', () => {
  window.clearTimeout(holdTimer);
  if (listening) {
    suppressClick = true;
    resetListening();
  }
});

prayBtn.addEventListener('click', () => {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  send();
});

prayBtn.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('blur', () => {
  if (listening) resetListening();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && listening) resetListening();
});

// 调试用（不影响正常访问）。
window.__ORATIO__ = {
  music,
  send,
  setSpeechCtor(ctor) {
    SR = ctor || window.SpeechRecognition || window.webkitSpeechRecognition || null;
  },
  state: {
    get listening() { return listening; },
    get spoken() { return spoken; },
  },
};
