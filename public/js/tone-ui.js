// 将“祷告色调”渲染成《秩序篇》色彩芯片风格的小标签（所有内容均为内置常量）。

const PATTERNS = {
  zigzag: `
    <path d="M6 24 L16 10 L26 24 L36 10 L46 24 L54 14"/>
    <path d="M6 44 L16 30 L26 44 L36 30 L46 44 L54 34"/>
  `,
  arch: `
    <path d="M6 48 V42 A18 18 0 0 1 42 42 V48"/>
    <path d="M20 48 V42 A9 9 0 0 1 38 42 V48"/>
    <path d="M2 48 H58"/>
    <rect x="28" y="46" width="4" height="4" fill="currentColor" stroke="none"/>
  `,
  loops: `
    <path d="M30 30 C23 14 5 16 5 30 C5 44 23 46 30 30 C37 14 55 16 55 30 C55 44 37 46 30 30 Z"/>
    <circle cx="30" cy="30" r="3.5" fill="currentColor" stroke="none"/>
    <path d="M14 8 H46 M14 52 H46"/>
  `,
  circles: `
    <circle cx="14" cy="18" r="6"/>
    <circle cx="39" cy="15" r="10"/>
    <circle cx="22" cy="43" r="11"/>
    <circle cx="47" cy="43" r="6"/>
    <circle cx="22" cy="43" r="3" fill="currentColor" stroke="none"/>
  `,
  squares: `
    <rect x="7" y="9" width="17" height="17"/>
    <rect x="28" y="26" width="23" height="23"/>
    <rect x="12" y="38" width="11" height="11" fill="currentColor" stroke="none"/>
    <path d="M40 9 H53 V22"/>
  `,
  triangles: `
    <path d="M4 48 L20 16 L36 48 Z"/>
    <path d="M24 48 L40 16 L56 48 Z"/>
    <path d="M20 48 L28 32 L36 48 Z" fill="currentColor" stroke="none"/>
  `,
  waves: `
    <path d="M4 17 C18 3 26 31 40 17 S56 7 56 7"/>
    <path d="M4 31 C18 17 26 45 40 31 S56 21 56 21"/>
    <path d="M4 45 C18 31 26 59 40 45 S56 35 56 35"/>
  `,
};

export function tonePatternSVG(pattern) {
  const body = PATTERNS[pattern] || PATTERNS.squares;
  return `<svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter" focusable="false">${body}</svg>`;
}

export function toneChipHTML(tone, modifier = '') {
  const cls = ['tone-chip', modifier].filter(Boolean).join(' ');
  return `<span class="${cls}" style="--tone:${tone.color}">
    <span class="tone-chip__art" aria-hidden="true">${tonePatternSVG(tone.pattern)}</span>
    <span class="tone-chip__label"><b>${tone.zh}</b><small>${tone.en}</small></span>
  </span>`;
}
