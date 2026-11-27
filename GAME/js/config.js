/**
 * config.js — 全局可调项（改这里即可换标题/菜单/版本号）
 */

export const CONFIG = {
  title: 'NEBULA DRIFT',
  version: '0.1.0',
  build: '0.1.0-nightly',

  /** 菜单动作 → 运行时行为，便于后续替换为真正的场景切换 */
  actions: {
    start: 'new-game',
    continue: 'load-game',
    saves: 'open-saves',
    settings: 'open-settings',
    credits: 'open-credits',
    quit: 'quit',
  },

  /** 启动加载假进度（后续接真实资源加载时替换 boot 逻辑） */
  boot: {
    durationMs: 1600,
    steps: [
      'INITIALIZING CORE…',
      'LINKING NAVIGATION GRID…',
      'SYNCING PILOT DATA…',
      'READY',
    ],
  },

  storageKey: 'nebula.settings.v1',

  audio: {
    bgm: 0.6,
    sfx: 0.8,
  },
};
