// 祷告簿：只写入浏览器本地存储（localStorage），永远不会离开这台设备。

const KEY = 'oratio.prayers.v1';
const PREFS_KEY = 'oratio.prefs.v1';
const MAX_ENTRIES = 80;

function safeParse(raw, fallback) {
  try {
    const value = JSON.parse(raw);
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function loadPrayers() {
  try {
    const data = safeParse(localStorage.getItem(KEY), []);
    return Array.isArray(data) ? data.filter((item) => item && typeof item.text === 'string') : [];
  } catch {
    return [];
  }
}

export function savePrayers(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
    return true;
  } catch {
    return false;
  }
}

export function addPrayer(entry) {
  const list = loadPrayers();
  const next = [{ ...entry }, ...list].slice(0, MAX_ENTRIES);
  savePrayers(next);
  return next;
}

export function removePrayer(id) {
  const next = loadPrayers().filter((item) => item.id !== id);
  savePrayers(next);
  return next;
}

export function clearPrayers() {
  savePrayers([]);
  return [];
}

export function loadPrefs() {
  try {
    const data = safeParse(localStorage.getItem(PREFS_KEY), {});
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export function savePrefs(patch) {
  const next = { ...loadPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // 忽略无痕模式等无法写入的情况
  }
  return next;
}

export function formatTime(ts) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
