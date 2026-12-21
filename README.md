# 祷域 ORATIO // ORDO

一个无像、有声、有序的静默祈祷空间，视觉风格参考《斯普拉顿 3：秩序篇》。

- **神没有具体的样子**：页面中央是「聆听窗」，里面只有一处空白（此处无像 / NO IMAGE），不造任何塑像。
- **开口祈祷**：点击「开口诉说」用浏览器自带的语音听写（中文普通话）把祷告说出来；也可以直接写下来。浏览器不支持听写时会自动引导到文字输入。
- **无缝循环背景音乐**：`Σntrance: Dynamis`（Free Association，《斯普拉顿 3：秩序篇》原声）在游戏里是循环曲。分析得出：
  - `0.000s – 4.000s`：前奏，只播放一次；
  - `4.000s – 124.000s`：主体，长度恰好 `120.000s`；
  - `124.000s` 之后是前奏的渐弱重奏，循环时跳过。
  - 页面用 Web Audio API 的 `AudioBufferSourceNode`（`loop = true`、`loopStart = 4.0`、`loopEnd = 124.0`）做采样级回环，没有 crossfade，也没有定时器拼接。
- **回响与会话**：每次献上祷告会得到一段基于语气的镜像回响与「今日一步」，并只保存在本机 `localStorage` 的祷告簿里，不上传服务器。

## 本地预览

```bash
python -m http.server 8137 --directory public --bind 127.0.0.1
# 打开 http://127.0.0.1:8137/
```

需要与用户手势配合的音乐会从点击「进入圣所」开始播放。

## 部署

推送到 `main` 分支后，GitHub Actions 会自动把 `public/` 发布到 GitHub Pages。

## 目录

```
public/
  index.html
  css/style.css
  js/app.js       入口与交互总控
  js/music.js     Web Audio 无缝循环播放器
  js/voice.js     语音听写与麦克风电平
  js/visuals.js   飘灰 / 代码雨 / 线框方块 / 声波条
  js/echoes.js    语气识别与回响生成
  js/tone-ui.js   秩序篇风格色片
  js/store.js     本机祷告簿存储
  audio/          4s 前奏 + 120s 循环主体（ogg + m4a）
  fonts/          Smiley Sans Oblique
```
