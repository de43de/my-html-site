# my-html-site

个人主页，纯静态：**无框架、无构建、无依赖安装**。一个 `index.html` 加几个原生 JS 模块，双击就能打开。

除主页外还塞了两个彩蛋式的小应用：一组可以玩的小游戏，和一个离线可用的工具箱。

## 特性

### 想法流主页

- 首屏进入时，碎片粒子从画面外飞入并聚合成 `dede`，落定后粒子本身就是字标——静态黑字始终不出现；指针靠近会压出一个有上限的凹坑，移开平滑复位（不会过冲、也不会越推越远）
- 首屏 + 可滚动的「最近的想法」列表，内容全部由 `js/data.js` 驱动，加内容只改这一个文件
- 「在做的东西」项目栏：仓库名、简介、语言、星标、更新日期与仓库 / 在线预览入口，同样由 `data.js` 的 `projects` 数组驱动
- 滚动渐入、复制提示、Toast，交互集中在 `js/main.js`
- 右下角 `43` 按钮触发终端乱码彩蛋（`js/glitch.js`）：无异常遍历的 canvas 雪花，约 4 秒自动收尾，平时 canvas 完全空转
- 43 全站模式只有一个入口：**页脚最下面那行文案**。开启时按节点记原文（WeakMap），所以后渲染出来的游戏/工具面板也能正确复原；双击 logo 与 Konami 码这两条捷径已移除

### 小游戏（入口 `#/game`）

| 游戏 | 玩法要点 |
|---|---|
| 俄罗斯方块 | 键盘 ← → 移动、↑ 旋转、↓ 软降、空格硬降、P 暂停；移动端底部触控条；分数 / 等级 / 消行 / 下一个预览 |
| 五子棋 | 人机对战，三档难度，悔棋、胜负统计、落子动画 |
| 扫雷 | 三档难度，首击必安全，左键翻开 / 右键标旗，计时与胜负统计 |
| 华容道 | 数字滑块拼图，3 / 4 / 5 阶，合法打乱保证有解，计时与步数 |
| 凑 43 | 站点专属：给 5 个数，用 `+ − × ÷` 两两合并凑出 43，每题生成时用求解器验证必有解 |
| 记忆翻牌 | 3 / 4 / 5 对难度，计时、步数、最佳记录、3D 翻牌动画 |
| 2048 | 4×4，支持撤销，达成 2048 或满盘结束 |
| 数独 | 唯一解题目，三难度，笔记模式、提示、检查、计时 |

除俄罗斯方块与五子棋外，其余游戏都由 `js/game.js` 的 `games-panel` 事件驱动生命周期，切页即挂起、不空跑。

### 实用工具（入口 `#/tools`）

| 工具 | 说明 |
|---|---|
| IP 查询 | 公网 IP + 归属信息 + 本机环境 |
| JSON | 格式化 / 压缩 |
| 时间戳 | 当前时间戳，时间戳 ↔ 日期双向转换（秒 / 毫秒） |
| Base64 | 编解码 |
| URL | 编解码 |
| 密码 | 长度与字符集可选的随机密码生成 |
| 43 编码 | 站点专属编码：纯 4 / 3 字节流，字节间用竖线分隔 |
| π 搜索 | 现场计算 π 的前 1 亿位并在其中检索数字串，返回小数点后位置（从 1 起） |

### 面板入场：粒子汇聚 + 淡入淡出

三个面板（小游戏 / 实用工具 / 项目）打开时，标题由粒子从四周汇聚而成，落定后 0.26s 交给清晰的真字；关闭时文字反过来碎成粒子飞散、面板同步淡出 0.26s，320ms 后才真正隐藏。粒子始终只是转场动画，不接管标题文字。引擎在 `js/particle-title.js`，详见「技术要点」。

### 面板钉子与重力（`js/panel-physics.js`）

每个菜单框的左上、右上各钉一颗钉子，点一下就掉（0.46s 掉落动画）。**两颗钉子都掉了**，面板脱离固定：

- 受重力（2200 px/s²）往下坠
- 按住标题栏可以拖，松手按拖动速度抛出，水平速度会换成轻微倾斜
- 完全飞出视口后自动关闭并复位：位移归零、钉子重新钉上

小游戏 / 实用工具的钉子钉在框外，所以挂在 overlay 上按面板矩形定位（窗口缩放会重新贴合）；项目舞台是全屏的，钉子钉在舞台内，`has-pins` 会让标题让出 60px。`prefers-reduced-motion` 下不产生抛掷旋转。
### 项目卡片（入口 `#/projects`）

按《杀戮尖塔》手牌的思路做的：每个 GitHub 仓库是一张卡，在屏幕底部扇形展开、互相叠压。

- **悬停**：卡片抬起、摆正、放大到 1.08，两侧的卡片自动让位
- **拖动**：按住任意一张卡可以拖着走，倾斜角跟水平位移挂钩，松手弹回原位
- **打出**：向上拖过 150px 松手，卡片飞出并化成灰烬，剩下的牌自动重新摊开；全部打完点右上角「重新发牌」复位
- **轻点**（位移 < 6px）：打开对应仓库；键盘 `Enter` / 空格同样可用
- **关闭**：右上角 × / `Esc` / 点背景

卡片内容：仓库名、简介、语言色点、星标数、更新日期；有 homepage 的仓库右下角多一个「预览」小按钮（点它不会触发拖动）。

列表**不是手写**的，由 `scripts/fetch-projects.mjs` 调 GitHub API 生成到 `js/projects.generated.js`，详见下方「项目列表的构建」。

### 世界观

`world/index.html` 是铜金色齿轮质感的门户页，把资料库分四块摊开：卷首（总览 / 条目索引）、国别（长陆帝国 / 北漠·溯国）、跨域体系（宗教总纲 + 四派）、时间锚点（约公元 520—530 年，临时锚点）。

正文在 `world/wiki/`：一套**由 Markdown 生成**的静态 wiki，9 页 81 个条目，带左栏导航、全文搜索（`/` 聚焦）、右栏页内目录与交叉链接。源稿在 `world/src/`，产物不要手改：

```python
python world/wiki/_build.py    # 输出 broken links: 0 即正常
```

脚本路径全部相对自身（源稿 `../src`、产物 `wiki/`），也可以用 `WORLD_SRC` / `WORLD_OUT` 覆盖。`npm run build` 会顺带给 wiki 的 `assets/*` 打缓存指纹。

## 目录结构

```
.
├── index.html          # 主页：想法流 / 小游戏 / 工具箱 / 项目卡片 / 彩蛋
├── package.json        # 构建脚本入口（npm run build），无任何依赖
├── css/
│   └── style.css       # 全站样式（含各面板与项目卡片）
├── scripts/
│   ├── fetch-projects.mjs  # 拉 GitHub 仓库列表，生成项目数据
│   └── stamp-assets.mjs    # 给 js/css 引用打内容指纹（治 CDN 长缓存）
├── js/
│   ├── data.js         # 站点数据：想法流、社交链接、FAQ、彩蛋文案
│   ├── projects.generated.js # 自动生成：项目列表（勿手改）
│   ├── projects.js     # 项目卡片：扇形手牌 + 悬停抬起 + 拖动
│   ├── main.js         # 主页交互：滚动动效、复制、Toast、hash 路由
│   ├── particle-title.js # 粒子标题引擎（首屏 + 三个面板标题共用）
│   ├── panel-physics.js # 面板钉子与重力（点掉钉子可拖可抛）
│   ├── assemble.js     # 首屏：调用引擎把 dede 聚合成字标
│   ├── glitch.js       # 43 彩蛋：乱码雪花
│   ├── game.js         # 俄罗斯方块 + 小游戏面板调度
│   ├── game2048.js     # 2048
│   ├── gomoku.js       # 五子棋
│   ├── minesweeper.js  # 扫雷
│   ├── slidingpuzzle.js# 华容道
│   ├── number43.js     # 凑 43
│   ├── memoryflip.js   # 记忆翻牌
│   ├── sudoku.js       # 数独
│   ├── tools.js        # 工具箱：8 个工具与面板
│   ├── pi-worker.js    # π 计算 Worker
│   └── vendor/
│       └── gmp-wasm.min.js  # GMP/MPFR 的 WebAssembly 绑定
└── world/
    ├── index.html      # 世界观门户（齿轮质感，指向资料库各卷）
    ├── src/            # 资料库源稿（Markdown，重建用）
    │   ├── README.md
    │   ├── 长陆帝国/ 北漠/ 宗教体系/
    └── wiki/           # 生成的静态 wiki（勿手改）+ _build.py + assets/
```

## 本地运行

直接双击 `index.html` 也能看，但「π 搜索」依赖 Web Worker，`file://` 协议下会被浏览器拦截。想看完整功能就起一个静态服务器：

```bash
# 任选其一，在仓库根目录执行
python -m http.server 8000
npx serve .
```

然后访问 <http://localhost:8000>。

## 项目列表的构建

站点是静态的，但项目列表**由脚本生成**，不在页面里手写：

```bash
npm run build      # 生成项目数据 + 给静态资源打指纹，发布前跑这一条
npm run projects   # 只刷新项目列表（node scripts/fetch-projects.mjs）
npm run stamp      # 只重新打资源指纹（node scripts/stamp-assets.mjs）
```

它调 `https://api.github.com/users/<user>/repos`，把结果写进 `js/projects.generated.js`（`window.GITHUB_PROJECTS`）。
生成文件已随仓库提交，**不跑构建也能正常打开页面**；只有想刷新项目列表、或改了 js/css 需要换缓存时才要执行。

- 想改某个仓库在站内显示的中文简介：改脚本顶部的 `DESC_OVERRIDES`，再重跑
- 想换用户：`node scripts/fetch-projects.mjs someuser`，或设 `GITHUB_USER`
- 匿名调 API 上限 60 次/小时，需要频繁生成时设 `GITHUB_TOKEN`（5000 次/小时）

## 技术要点

- 原生 JS，无打包器；每个功能一个 IIFE 模块，靠 DOM 事件与自定义事件通信（项目列表走脚本生成数据，不参与打包）
- `js/particle-title.js` 是粒子标题引擎：把一段文字渲染到离屏 canvas，按字号等比采样成点阵，粒子从四周缓动飞入（`play()`），也能散开（`disperse()`）。首屏 `dede` 与三个面板标题共用它，参数只有 `density / maxParticles / flight / stagger / mode`
- 首屏用 `mode: 'stay'`——落定后粒子就是字标（你要的效果）；面板标题用 `mode: 'handoff'`——粒子只做转场：汇聚完成 0.26s 后淡出、交给清晰真字，关闭时真字再碎成粒子飞散，20px 小字不会被点阵糊掉
- `assemble.js` 只是首屏引导层：`h1` 用 `color: transparent` 视觉抹掉（保留给读屏与采样），禁用 JS 时由 `<noscript>` 放回真字；`prefers-reduced-motion` 下不跑飞行，粒子直接摆到字形上
- Canvas 2D 绘制俄罗斯方块、五子棋棋盘与彩蛋雪花
- `pi-worker.js` 用 `importScripts` 加载 `gmp-wasm`（GMP/MPFR 的 WASM 绑定），走 MPFR 的 `const_pi`（Brent–Salamin AGM 迭代）+ GMP 的 FFT 大数乘法算 π，比纯 JS `BigInt` 快几十倍；同一 Worker 生命周期内结果缓存，不重算
- Hash 路由：`#/game`、`#/tools`、`#/projects`（关闭时先播 0.26s 淡出 + 粒子散开，再 `history.replaceState` 清 hash，避免浏览器跳回顶部）
- 页脚最下面是版本号 `v1.1.0`，值来自 `package.json`：HTML 里写 `__VERSION__` 占位符，`npm run build` 时由 `scripts/stamp-assets.mjs` 注入，不用两处手改
- Font Awesome 的 CSS 用 `media="print" onload="this.media='all'"` 异步加载：CDN 挂住时不会卡死后面的 `<script>`（浏览器执行脚本前会等前面未完成的样式表，整页会停在 loading）
- 移动端适配：`viewport-fit=cover`、触控操作区、按 UA / 视口宽度降级特效

## 外部依赖

运行时不请求任何自有后端，只用两处外部服务（构建期另有 GitHub API）：

| 用途 | 地址 |
|---|---|
| 图标字体 Font Awesome 6.5.0 | `cdnjs.cloudflare.com` |
| IP 查询 | `api.ipify.org`、`ipapi.co` |

断网时图标会退化为文字，IP 工具会显示加载失败，其余功能不受影响。

## 浏览器支持

面向现代浏览器（Chrome / Edge / Safari / Firefox 近两年版本）。用到 Canvas 2D、Web Worker、WebAssembly 与 CSS 变量，IE 不可用。

## 说明

仓库未附许可证文件，默认保留所有权利。想复用其中某段实现，先开个 issue 说一声。

### 为什么资源 URL 带 `?v=hash`

站点部署在 CDN 上，`js` / `css` 的响应头是 `Cache-Control: max-age=31536000`（一年），
而 `index.html` 是 `max-age=0`。这就埋了一个坑：**HTML 更新了，JS 还在浏览器缓存里**。
新结构配旧脚本，典型症状是「点进去啥也没有」——旧的 `projects.js` 找不到新结构里的节点，直接 return，面板永远不打开。

`scripts/stamp-assets.mjs` 会把 `<script src>`、`<link href>` 改成 `文件?v=内容md5前8位`：
内容变了 URL 就变，缓存自然失效；内容没变则继续吃缓存。**改完 js/css 记得跑一次 `npm run build` 再提交。**