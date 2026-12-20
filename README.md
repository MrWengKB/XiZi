# XiZi · 习字

面向新加坡《欢乐伙伴 2.0》小学华文一至四年级识写字（666 字）的触控习字应用，适配各类平板、手机与电脑，集成仿真毛笔、实色马克笔、田字格/米字格、楷体临摹、实时笔顺侦测、拼音发音与听写模式。

A touch-friendly Chinese handwriting practice web app for Singapore Primary 1–4 writing characters (666 characters) across tablets, phones, and desktops, featuring a realistic brush engine, solid marker, Tian/Mi character grids, Kaiti tracing templates, real-time stroke-order detection, pinyin audio, and dictation mode.

---

## 核心特性 / Features

**三种红线习字格**：白板中央红框支持一键切换 **田字格 / 米字格 / 无内线方框**，内置淡红色标准**楷体**范字，适合描红与临摹。

**Three Red Guide Grids**: Toggle the central red practice box between **Tian-zi-ge**, **Mi-zi-ge**, and **plain box**, with a faint red **Kaiti** template character inside.

**实时笔顺侦测与纠错提示**：基于本地离线 666 字标准笔顺轨迹，逐笔即时侦测；写错时具体指出错误原因（笔顺先后、运笔方向写反、起笔位置偏离、笔画过短或形状偏差），自动撤回错笔并在格子内动画演示正确笔画；写对全字时给予肯定与轻快音效鼓励。

**Real-Time Stroke-Order Detection**: Uses an offline 666-character stroke trajectory dataset to validate each stroke live—identifying wrong stroke order, reversed direction, off-target starting position, or incomplete strokes, auto-reverting the mistake with an animated red stroke hint, and celebrating with a chime when the full character is written accurately.

**按年级与课次范围练字**：右下角上拉菜单可选择一年级至四年级及同年级内任意「开始课次 – 结束课次」范围；左侧竖排自动列出对应识写字（已完成自动打勾）。

**Grade & Lesson Range Selector**: A bottom-right pull-up menu filters by Grade 1–4 and any lesson range within the same grade; matching characters appear in a vertical scrollable rail on the left with completion checkmarks.

**快捷操作与听写模式**：红格子右侧从上到下依次提供 **上一个字、下一个字、发音、听写** 四个按键；开启听写后自动隐藏楷体范字与拼音并朗读读音。

**Quick Actions & Dictation Mode**: Four vertical buttons on the right of the grid provide **Previous**, **Next**, **Pronounce** (offline pinyin MP3 audio), and **Dictation** (hides the red template and pinyin while reading the character aloud).

**笔画历史与撤销 / 重做**：保留毛笔、马克笔、橡皮擦、7 色选色器与全局粗细滑块，并新增**撤销上一笔**与**重做刚撤销的一笔**（同步回退/恢复笔顺进度），以及一键清空 + 3 秒撤销清空。

**Stroke History, Undo & Redo**: Retains the brush, marker, eraser, 7-color palette, and global stroke-size slider, adding per-stroke **Undo** and **Redo** (synced with stroke-order progress) plus one-tap Clear with 3-second Undo Clear.

**PWA 离线可用**：内置 Web App Manifest 与 Service Worker，支持添加到平板、手机或电脑主屏幕全屏离线使用。

**Offline-Ready PWA**: Includes Web App Manifest and Service Worker for standalone full-screen installation and offline use on tablets, phones, and desktops.
