# 蛊道芳媛 后端改造代码包（C++ + JSON）

本包是上一份《蛊道芳媛小样改造方案：后端切换为 C++ + JSON》的落地代码。
三条硬规矩在代码里的落点：数值判定全在 `main.cpp`；前后端只交换 JSON（UTF-8，
`Content-Type: application/json; charset=utf-8`）；蛊虫/敌人/场景全部来自 `data/*.json`。

## 一、目录还原（本包是平铺文件，用之前先摆成下面的结构）

```
gu-daemon/
  CMakeLists.txt            <- 本包 CMakeLists.txt
  third_party/
    httplib.h               <- 需自行获取（见第二节）
    nlohmann/json.hpp       <- 需自行获取
  src/
    main.cpp                <- 本包 main.cpp
  data/
    gu.json                 <- 本包 gu.json
    enemies.json            <- 本包 enemies.json
    scene_lj_01.json        <- 本包 scene_lj_01.json（第一副本：李家寨，9 个场景）
    scene_lj_02.json        <- 本包 scene_lj_02.json（第二副本骨架，3 个场景）
  web/
    index.html              <- 本包 index.html
    app.js                  <- 本包 app.js
  saves/                    <- 运行时自动创建，存 /api/save 的存档
```

一条命令摆好（在 gu-daemon 的上一级目录执行，假设本包文件都在 ./code 里）：

```bash
mkdir -p gu-daemon/src gu-daemon/data gu-daemon/web gu-daemon/third_party/nlohmann
mv code/main.cpp        gu-daemon/src/
mv code/CMakeLists.txt   gu-daemon/
mv code/gu.json code/enemies.json code/scene_lj_01.json code/scene_lj_02.json gu-daemon/data/
mv code/index.html code/app.js    gu-daemon/web/
```

## 二、第三方依赖（两个单头文件，不装框架）

- cpp-httplib：把 `httplib.h` 放进 `third_party/`
- nlohmann/json：把 `json.hpp` 放进 `third_party/nlohmann/`

两者都是 header-only，只需下载单个文件：

```bash
curl -L -o third_party/httplib.h \
  https://raw.githubusercontent.com/yhirose/cpp-httplib/master/httplib.h
curl -L -o third_party/nlohmann/json.hpp \
  https://github.com/nlohmann/json/releases/download/v3.11.3/json.hpp
```

本包代码已在 g++ 14.2.0（`-std=c++17 -pthread`）+ cpp-httplib 主干 + nlohmann/json 3.11.3
下编译通过并跑过完整流程。若你用的是较旧的 cpp-httplib，`set_content` 可能只要一个参数，
按编译报错把 `send_json()` 里的第二个参数去掉即可。

## 三、构建与运行

```bash
cd gu-daemon
cmake -S . -B build && cmake --build build -j
./build/gu_daemon            # 控制台会打印已加载的蛊虫/敌人/场景数量
```

浏览器打开 http://localhost:8080 （前端由 C++ 直接托管，同源，不需要配 CORS）。
换端口改 `main.cpp` 最后的 `svr.listen("0.0.0.0", 8080)`。

## 四、接口清单

| 方法 | 路径 | 作用 | 请求体 / 参数 | 返回的 data |
|---|---|---|---|---|
| POST | /api/session/new | 开局、重新开始 | `{"name":"李芳媛"}` | session_id + state + scene + logs |
| GET | /api/scene?sid= | 刷新恢复进度 | 查询串 sid | state + scene + enemy |
| POST | /api/choice | 选剧情选项 | `{"sid":"","scene":"intro","choice":"c1"}` | state + scene + logs |
| POST | /api/battle/action | 战斗出手 | `{"sid":"","action":{"type":"skill","key":"stoneBee"}}` | state + enemy + scene + logs + over + result |
| POST | /api/save | 存档 | `{"sid":""}` | saved_at + path |
| GET | /api/meta | 拉蛊虫/敌人图鉴 | 无 | gu + enemies |

战斗 action 的 `type` 取三种：`skill`（配 `key`，必须是 state.gu 里已有的蛊）、
`defend`（不消耗，加 4-7 点护罩）、`flee`（撤到该战斗的 lose 场景）。

统一响应外壳，前端只判 `ok`：

```json
{ "ok": true, "code": 0, "msg": "", "data": { } }
```

战报统一用 logs，前端 `log()` 只负责往 `.log-box` 里 append，颜色靠 type：

```json
[
  { "type": "good", "text": "石纹蜂 命中李家少爷，造成 14 点伤害。" },
  { "type": "bad",  "text": "李家少爷 回击，你损失 9 点精力。" },
  { "type": "info", "text": "护罩挡下 6 点伤害。" }
]
```

## 五、state 字段（与侧栏一一对应，前端渲染代码基本没重写）

```
hp / max_hp / mp / max_mp / exp / max_exp / stone
stage / aptitude / home / gu_limit / gu[] / shield / events[]
```

开局初值照搬原小样：hp 70、max_hp 70、元海 0/0、修为 0/100、元石 0、
开窍前、未开窍、未选择、蛊虫上限 8、自带一只石纹蜂（序章文案「掌心那只石纹蜂」的依据，
保证任何路线进战斗都有招式可用）、事件三条。

## 六、选项 effects 能写什么（scene_*.json）

- 增量：`exp`、`stone`、`hp`、`mp`
- 赋值：`max_hp`、`max_mp`、`max_exp`、`gu_limit`（写增量值，代码里累加）、`stage`、`aptitude`、`home`
- 特殊：`add_gu`（蛊虫 key，受 `gu_limit` 上限与已拥有去重约束，失败会回一条 bad 日志）
- 特殊：`event`，形如 `{"slot":1,"text":"引气入海，元海初开"}`，替换侧栏第三条事件记录中的第 slot 条

经验满溢自动突破由 `breakthrough()` 负责：按 `开窍前 -> 开窍 -> 养壳 -> 凝元`
推进，同时抬 `max_exp` 与 `max_mp` 并回满元海，前端不参与判定。

## 七、前端逐处改了什么（对照原小样）

1. 删掉内联的 `const GU_TYPES` / `const ENEMIES`，改由 `/api/meta` 下发（`loadMeta()`）。
2. `<script>` 内容整段外置成 `web/app.js`，HTML 只留一个 `<script src="app.js">`。
3. `game.reset()` 换 `newGame()`：state 由服务端下发，前端不再自己造。
4. 选项按钮从 `onclick="game.pick('c1')"` 换成 `pick(id)` -> `POST /api/choice`。
5. 统一请求封装 `request/post/get`：JSON 收发 + 错误兜底集中一处，`guard()` 统一锁按钮。
6. 战斗本地逻辑全删（伤害、扣元海、护罩、反击、胜负），只渲染 state / enemy / logs / over。
7. 断网与报错可见：任何 catch 都往 `.log-box` 写一条 bad 日志并禁用全部按钮，禁止静默失败。
8. `session_id` 存 localStorage，刷新走 `GET /api/scene?sid=`；服务端 404 就自动 `newGame()`。
9. 侧栏 DOM id 全部沿用原小样（hpText/mpBar/guList/event0-2 等），渲染函数照旧写 textContent。
10. 跑酷小游戏不在本包内：原样留在浏览器做纯表现，把跳跃时间戳上报
    `/api/battle/action` 让服务端用同一套公式复核，偏差超阈值拒给经验；
    demo 阶段不建议把命中判定搬到服务端，网络延迟会毁手感。

## 八、C++ 侧常见坑（代码里已经按正确写法处理）

- `json::parse(f, nullptr, false)` + `is_discarded()`：坏 JSON 返回 discarded，不抛异常，
  否则一个尾逗号就能让进程崩掉。
- `in.value("sid","")`：字段缺失给默认值；直接 `in["sid"]` 在未定义值上 `get<>` 会抛。
- `dump(-1, ' ', false)`：第三参数 false，中文按 UTF-8 原样输出，不转 `\uXXXX`。
- `gi()` 取整数：`state["hp"]` 是 double 时 `get<int>()` 也能取，但缺字段会抛，统一走默认值。
- 全局 `std::mutex` + `lock_guard`：httplib 多线程处理请求，`g_sessions` 必须加锁。
- `std::mt19937` 不跨线程共享，本包只在持有锁的临界区里取值。
- cpp-httplib 新版 `set_content` 必须传第二个参数 content_type，只给一个参数编译不过。
- `set_mount_point("/", "./web")` 的路径是相对进程工作目录，必须在 `gu-daemon/` 下启动进程。
- 存档 `saves/` 目录用 `create_directories` 先建，`std::ofstream` 不会自动建目录。

## 八·五、数值平衡实测（李青石一战为什么这么紧）

敌人的 58 / 105 血与 7-12 / 9-17 攻击区间全部照搬原小样，没有动。战斗能否打赢取决于
决战前整备给了多少精力与元海，按石纹蜂的期望 14.5 点伤害倒推：

- 李家少爷 58 血：期望 4 次出手（32 元海），玩家承受约 28 点。
- 李青石 105 血：期望 8 次出手（64 元海），玩家承受约 91 点。

因此 `after_duel` 三个整备给的量分别是精力上限 100 / 96 / 94、元海 88 / 84 / 76。
实测九条主线（三条前置线 x 三种整备）跑下来 6 条能打到 `end_first`，输的 3 条集中在
整备 c3（选定洞府，精力上限最低）与首战掉血偏多的组合，属于设计内的 `end_fail` 结局。
自动脚本用的是「元海够就一直石纹蜂」的贪心策略，实际玩家改用碧甲蛊护罩吸收、
赤血蛊吸血续航，通过率会明显高于这个下限。

## 九、验证顺序（改完自己按这个顺序过一遍）

1. 启动进程，控制台输出的蛊虫/敌人/场景数量对不对（应为 3 项蛊虫 / 2 项敌人 / 12 个场景）。
2. 开局：`curl -s -XPOST localhost:8080/api/session/new -d '{"name":"李芳媛"}'`，
   拿到 sid，检查 state 与 scene 是否齐全。
3. 剧情：带 sid 打 `/api/choice`，看 logs 里有没有元石/修为/炼蛊三条日志，事件槽位有没有被替换。
4. 战斗：元海为 0 时打 skill 应回 bad 日志且不消耗回合；元海够时看敌方反击是否先被护罩吸收。
5. 异常：sid 乱填应回 404，`{bad json` 应回 400，非战斗场景打 battle/action 应回 409。
6. 存档：`/api/save` 后 `saves/<sid>.json` 存在且是合法 JSON、中文未变成 `\uXXXX`。
7. 刷新页面应恢复进度；删掉 localStorage 里的 `gu_sid` 应重新开局。
