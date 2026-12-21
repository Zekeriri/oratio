// 一个页面，一句话，一个按钮。
// 点击「祈祷」打开对话框，写下祷告（也可以用输入法自带的语音输入）后发送；
// 话语化作微光飞向天上，随即消失——不保存、不上传、不留任何记录。
// 背景音乐由 music.js 负责：每次随机挑一首无缝循环，右下角可暂停 / 换一首。

import { SeamlessMusic } from './music.js';

const VERSE = '祈求吧，汝将得偿所愿';
const PALETTE = ['#b7a6e3', '#a5d6c5', '#ebd99b', '#f6b3aa', '#c8f169', '#faf9f5'];
const MAX_PRAYER = 120;

const stage = document.getElementById('stage');
const verse = document.getElementById('verse');
const prayBtn = document.getElementById('pray-btn');
const chips = document.getElementById('chips');
const ash = document.getElementById('ash');
const dialog = document.getElementById('pray-dialog');
const form = document.getElementById('pray-form');
const input = document.getElementById('pray-input');
const cancelBtn = document.getElementById('pray-cancel');
const musicCtl = document.getElementById('music-ctl');
const musicToggle = document.getElementById('music-toggle');
const musicNext = document.getElementById('music-next');

const reducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* -------------------------------------------------------------------------- */
/* 背景音乐：能自动播放就直接播；被浏览器拦截时，第一次触碰立刻接上           */
/* -------------------------------------------------------------------------- */

const music = new SeamlessMusic();
music.volume = 0.52;

function syncMusicUI() {
  const audible = Boolean(music.playing && music.ctx && music.ctx.state === 'running');
  musicCtl.classList.toggle('is-playing', audible);
  musicToggle.setAttribute('aria-label', audible ? '暂停音乐' : '播放音乐');
}
music.onStateChange = syncMusicUI;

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
    syncMusicUI();
  }
}

// 页面一打开就尝试自动播放（已允许自动播放的浏览器会直接响）。
startMusic(1.2);

// 大多数浏览器默认拦截无交互的自动播放：第一次点击、触摸、按键或滚动时立刻接上。
const wakeMusic = (event) => {
  // 点音乐按钮时由按钮自己处理，避免同时触发两次切换。
  if (event?.target?.closest?.('.music-ctl')) return;
  startMusic(0.9);
};
window.addEventListener('pointerdown', wakeMusic, { passive: true, capture: true });
window.addEventListener('touchstart', wakeMusic, { passive: true, capture: true });
window.addEventListener('keydown', wakeMusic, { capture: true });
window.addEventListener('wheel', wakeMusic, { passive: true, capture: true });
window.addEventListener('scroll', wakeMusic, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) startMusic(0.6);
});
window.addEventListener('pageshow', () => startMusic(0.6));

musicToggle.addEventListener('click', async () => {
  if (music.playing && music.ctx && music.ctx.state === 'running') {
    music.pause();
    syncMusicUI();
    return;
  }
  await startMusic(music.hasStarted ? 0.25 : 0.9);
});

musicNext.addEventListener('click', async () => {
  try {
    await music.next({ fadeIn: 0.4 });
  } catch (error) {
    console.warn('[music]', error);
  }
  syncMusicUI();
});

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
/* 献上：光晕 + 小方块飞向天上 + 祷告升起消散                                  */
/* -------------------------------------------------------------------------- */

let sendLock = false;
let restoreTimer = 0;

function burst(cx, cy, rect) {
  if (reducedMotion() || !chips) return;
  const spreadW = rect ? rect.width : 150;
  const spreadH = rect ? rect.height : 70;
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
      `left:${(cx + (Math.random() - 0.5) * spreadW * 0.55).toFixed(1)}px`,
      `top:${(cy + (Math.random() - 0.5) * spreadH * 0.55).toFixed(1)}px`,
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

function send(text = '', originRect = null) {
  if (sendLock) return;
  sendLock = true;
  window.setTimeout(() => {
    sendLock = false;
  }, 480);

  const line = text ? text : VERSE;
  verse.textContent = line;
  verse.classList.toggle('is-prayer', Boolean(text));

  stage.classList.remove('is-sending');
  void stage.offsetWidth;
  stage.classList.add('is-sending');

  const rect = originRect || prayBtn.getBoundingClientRect();
  burst(rect.left + rect.width / 2, rect.top + rect.height / 2, rect);

  window.clearTimeout(restoreTimer);
  restoreTimer = window.setTimeout(() => {
    stage.classList.remove('is-sending');
    verse.classList.remove('is-prayer');
    verse.textContent = VERSE;
    verse.classList.remove('is-returning');
    void verse.offsetWidth;
    verse.classList.add('is-returning');
    verse.addEventListener('animationend', () => verse.classList.remove('is-returning'), { once: true });
  }, 900);
}

/* -------------------------------------------------------------------------- */
/* 对话框：写下祷告后发送。内容只存在于输入框里，关闭即清空，不写入任何地方   */
/* -------------------------------------------------------------------------- */

function openDialog() {
  if (typeof dialog.showModal !== 'function') {
    // 极老浏览器不支持 <dialog>：退回直接献上。
    send('');
    return;
  }
  if (dialog.open) return;
  input.value = '';
  dialog.showModal();
  window.requestAnimationFrame(() => {
    try {
      input.focus({ preventScroll: true });
    } catch {
      input.focus();
    }
  });
}

function closeDialog() {
  input.value = ''; // 先清空再关闭：祷告不留痕迹。
  if (dialog.open) dialog.close();
}

dialog.addEventListener('click', (event) => {
  // 点背景遮罩关闭
  if (event.target === dialog) closeDialog();
});

dialog.addEventListener('cancel', (event) => {
  // Esc 关闭走同一条路：清空输入框，不留痕迹。
  event.preventDefault();
  closeDialog();
});

dialog.addEventListener('close', () => {
  // 关闭即清空：祷告不留痕迹。
  input.value = '';
  try {
    prayBtn.focus({ preventScroll: true });
  } catch {
    prayBtn.focus();
  }
});

cancelBtn.addEventListener('click', closeDialog);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = input.value.replace(/\s+/g, ' ').trim().slice(0, MAX_PRAYER);
  const rect = form.getBoundingClientRect();
  input.value = '';
  closeDialog();
  send(text, rect);
});

input.addEventListener('keydown', (event) => {
  if (event.isComposing) return; // 输入法选词时的回车不触发发送
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (typeof form.requestSubmit === 'function') form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { cancelable: true }));
  }
});

prayBtn.addEventListener('click', openDialog);

// 调试用（不影响正常访问）。
window.__ORATIO__ = {
  music,
  send,
  openDialog,
  closeDialog,
  state: {
    get dialogOpen() { return dialog.open; },
    get prayerText() { return input.value; },
  },
};
