# NEBULA DRIFT — 开始界面

游戏启动界面的原始工程文件。**纯 HTML/CSS/JS，零构建、零依赖**，双击 `index.html` 即可运行；也可挂到任意静态服务器。

## 目录结构

```
GAME/
├─ index.html               # 页面骨架：品牌区 / 主菜单 / 设置弹窗 / 名单弹窗 / 启动加载层
├─ css/
│  ├─ tokens.css            # 设计令牌：颜色、字体、间距、动效时长（换皮肤只改这里）
│  ├─ base.css              # 复位、基础排版、按钮、轻提示、动效降级
│  ├─ start-screen.css      # 开始界面布局：HUD 边角、标题、菜单、状态栏、启动层
│  └─ modal.css             # 设置 / 名单面板、滑块、开关
├─ js/
│  ├─ config.js             # 标题、版本号、菜单动作映射、启动节奏（最常改）
│  ├─ background.js         # Canvas 星空：三层视差星点 + 星云 + 流星，隐藏页面暂停
│  ├─ audio.js              # WebAudio 合成音效与环境底噪，无需音频素材
│  ├─ menu.js               # 菜单键鼠导航（↑↓/W/S、Enter、数字直达）
│  ├─ save.js               # 存档数据层：三槽位增删查（localStorage）
│  ├─ save-ui.js            # 存档面板渲染：新建 / 载入 / 覆盖 / 删除确认
│  ├─ settings.js           # 设置读写（localStorage）+ 表单双向绑定
│  └─ main.js               # 入口：启动流程、模块装配、动作派发
└─ assets/
   ├─ icons/favicon.svg     # 站点图标
   ├─ img/                  # 美术资源（logo、背景、立绘）占位
   ├─ audio/                # 真实 BGM / 音效占位
   └─ fonts/                # 本地字体占位（离线时替换 Google Fonts）
```

## 运行

```bash
# 方式 1：直接双击 index.html
# 方式 2：任意静态服务器（推荐，避免个别浏览器对模块的 file:// 限制）
python -m http.server 8080 -d F:\GAME
# 打开 http://127.0.0.1:8080
```

## 已实现

- 启动加载进度层（0→100%，文案分段切换）
- 星空视差背景 + 星云 + 偶发流星，`prefers-reduced-motion` 自动降级
- 主菜单：鼠标悬停高亮、方向键/WASD 切换、Enter 确认、数字键 1–6 直达
- 「继续游戏」无存档时禁用，有存档则读取最近更新的一格
- 存档面板（菜单 03）：3 个槽位，支持新建 / 载入 / 覆盖 / 删除
  - 删除需二次确认，4 秒未确认自动取消；「全部删除」也需连点两次
  - 顶栏 SAVE 显示已占用格数（如 `1/3`），无存档显示 `EMPTY`
  - 开始游戏时写入第一个空槽；三格全满则覆盖最旧的一格并提示
- 设置面板：BGM/音效音量、动态效果开关、扫描线开关，改动即时生效并持久化
- 合成音效与低频环境底噪（首次点击/按键后启动，浏览器自动播放策略）
- 响应式：1440 / 1024 / 768 / 375 四档；键盘焦点可见、弹窗原生 `<dialog>` 焦点托管
- 右下状态栏：FPS、时钟、版本号

## 常见改动位置

| 想改什么 | 改哪里 |
|---|---|
| 标题 / 版本号 / 菜单文案映射 | `js/config.js`、`index.html` |
| 配色 / 字体 / 圆角 | `css/tokens.css` |
| 菜单项增减 | `index.html` 的 `.menu__list` + `config.js` 的 `actions` |
| 存档槽位数量 / 字段 | `js/save.js` → `SLOT_COUNT`、`create()` |
| 存档面板样式 | `css/modal.css` → `.slot` 系列 |
| 菜单按下后干什么 | `js/main.js` → `handleAction()` |
| 星空密度 / 流星频率 | `js/background.js` → `_buildStars()`、`_render()` |
| 音色 | `js/audio.js` → `blip()` 与 `startBgm()` |

## 接引擎（下一步）

- **Unity / Godot / Cocos**：把 `index.html` 当作 UI 参考稿，`tokens.css` 的颜色与字体直接对应到引擎主题；或用 WebView 面板直接内嵌本页。
- **Web 引擎（Phaser / Pixi）**：`handleAction` 里把 `toast(...)` 换成 `game.scene.start('Boot')`；`runBoot()` 换成真实资源 `preload` 的进度回调即可。
