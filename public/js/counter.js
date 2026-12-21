// 全网祈祷次数：使用免费的公共计数服务 abacus.jasoncameron.dev。
// 每次献上祷告只发送一次「+1」，不包含任何祷告内容、身份信息或设备信息。
// 点击发送时先乐观 +1 立即反馈，服务器返回后以全网总数为准校正；
// 接口不可用时保留本机 +1，下次联网读取时再对齐服务器总数。

const API_BASE = 'https://abacus.jasoncameron.dev';
const NAMESPACE = 'zekeriri-oratio';
const KEY = 'prayers';
const CACHE_KEY = 'oratio-prayer-count';

export class PrayerCounter {
  constructor() {
    this.value = 0; // 界面显示值 = _confirmed + _pending + _local
    this._confirmed = 0; // 最近一次从服务器确认的总数
    this._pending = 0; // 已点击但还没等到服务器确认的次数
    this._local = 0; // 请求失败时仅记在本机的次数
    this._queue = Promise.resolve();
    this._onChange = null;
  }

  onChange(handler) {
    this._onChange = typeof handler === 'function' ? handler : null;
  }

  _render() {
    const next = this._confirmed + this._pending + this._local;
    if (!Number.isFinite(next) || next < 0) return;
    const value = Math.floor(next);
    if (value === this.value) return;
    this.value = value;
    this._onChange?.(this.value);
  }

  _set(next) {
    if (!Number.isFinite(next) || next < 0) return;
    const value = Math.floor(next);
    if (value === this.value) return;
    this.value = value;
    this._onChange?.(this.value);
  }

  _cache() {
    try {
      localStorage.setItem(CACHE_KEY, String(this.value));
    } catch { /* 隐私模式或禁用存储时忽略 */ }
  }

  /** 先用上次缓存的值点亮界面，避免等待网络时的空白。 */
  restore() {
    try {
      const cached = Number(localStorage.getItem(CACHE_KEY));
      if (Number.isFinite(cached) && cached > 0) {
        this._confirmed = Math.floor(cached);
        this._set(this._confirmed);
      }
    } catch { /* noop */ }
    return this.value;
  }

  async _request(action) {
    const res = await fetch(`${API_BASE}/${action}/${NAMESPACE}/${KEY}`, { cache: 'no-store' });
    if (res.status === 404) return { value: 0 }; // 还没有人祈祷过
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const value = Number(data?.value);
    if (!Number.isFinite(value)) throw new Error('响应格式异常');
    return { value };
  }

  /** 读取全网当前总数（不会增加计数）。 */
  async refresh() {
    try {
      const { value } = await this._request('get');
      this._confirmed = Math.max(this._confirmed, Math.floor(value));
      this._local = 0;
      this._render();
      this._cache();
    } catch (error) {
      console.warn('[counter] 读取失败', error);
    }
    return this.value;
  }

  /** 献上一次祈祷：立刻 +1，同时请求服务器 +1；多次调用按顺序执行。 */
  hit() {
    this._pending += 1;
    this._render();
    this._cache();

    this._queue = this._queue.then(async () => {
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const { value } = await this._request('hit');
          this._pending = Math.max(0, this._pending - 1);
          this._confirmed = Math.max(this._confirmed, Math.floor(value));
          this._render();
          this._cache();
          return this.value;
        } catch (error) {
          lastError = error;
          if (attempt === 0) await new Promise((resolve) => window.setTimeout(resolve, 700));
        }
      }
      console.warn('[counter] 递增失败', lastError);
      // 离线兜底：把这次 +1 转为本机计数，下次联网读取时对齐服务器总数。
      this._pending = Math.max(0, this._pending - 1);
      this._local += 1;
      this._render();
      return this.value;
    });
    return this._queue;
  }
}
