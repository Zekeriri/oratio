# 祈求吧，汝将得偿所愿

一个最简单的祈祷页面，视觉风格参考《斯普拉顿 3：秩序篇》：漂白底色、珊瑚粉地平线、硬切角黑色按钮、飘落的灰白方块。

- **页面上只有一句话**：「祈求吧，汝将得偿所愿」。
- **只有一个按钮**：「祈祷」。点一下就送出去，不保存、不记录、不上传任何东西。
- **开口说给神听**：按住「祈祷」可以说话（浏览器自带中文听写），松开即献上；不支持听写的浏览器直接点击也能送出。
- **无缝循环背景音乐**：`Σntrance: Dynamis`（Free Association，《斯普拉顿 3：秩序篇》原声）：
  - `0.000s – 4.000s` 为前奏，只播放一次；
  - `4.000s – 124.000s` 为主体，长度恰好 `120.000s`；
  - `124.000s` 之后是前奏的渐弱重奏，循环时跳过。
  - 使用 Web Audio API 的 `loopStart = 4.0` / `loopEnd = 124.0` 采样级无缝回环。
  - 页面一打开就尝试自动播放；若被浏览器自动播放策略拦截，会在第一次点击 / 触摸 / 按键 / 滚动时立刻接上。
  - 音频直接由原始音源压成 **48 kbps Opus**（`ogg`，约 863 KB），Safari 等不认 Ogg Opus 的浏览器使用 64 kbps AAC 兜底（`m4a`，约 996 KB）。

## 本地预览

```bash
python -m http.server 8137 --directory public --bind 127.0.0.1
# 打开 http://127.0.0.1:8137/
```

## 部署

推送到 `main` 分支后，GitHub Actions 会自动把 `public/` 发布到 GitHub Pages。

## 目录

```
public/
  index.html
  css/style.css   全部样式（纯 CSS 几何背景，没有图片）
  js/app.js       按钮、发送动画、按住说话
  js/music.js     Web Audio 无缝循环播放器
  audio/          4s 前奏 + 120s 循环主体（ogg + m4a）
  fonts/          Smiley Sans Oblique
```
