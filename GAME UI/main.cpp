// main.cpp —— 蛊道芳媛 后端（C++ + JSON）
// 依赖：cpp-httplib（third_party/httplib.h）+ nlohmann/json（third_party/nlohmann/json.hpp）
// 职责：数据下发 + 全部数值判定（伤害/扣元海/经验/突破/蛊虫上限/存档）。前端只渲染。
#include "httplib.h"
#include <nlohmann/json.hpp>

#include <chrono>
#include <ctime>
#include <fstream>
#include <iostream>
#include <mutex>
#include <random>
#include <string>
#include <unordered_map>
#include <vector>

using json = nlohmann::json;

// ---------------- 全局 ----------------
struct Session {
    json        state = json::object();
    std::string scene_id;
    std::string chapter;
    std::string enemy_key;      // 空 = 当前不在战斗中
    json        enemy = json::object();
    int         shield = 0;
    std::string win_scene;
    std::string lose_scene;
    json        reward = json::object();
};

std::mutex                              g_mtx;
std::unordered_map<std::string, Session> g_sessions;
json        g_gu      = json::object();   // data/gu.json
json        g_enemies = json::object();   // data/enemies.json
json        g_scenes  = json::object();   // 所有 data/scene_*.json 合并：scene_id -> 场景
std::mt19937 g_rng{std::random_device{}()};

const char *kStageSeq[] = {"开窍前", "开窍", "养壳", "凝元"};   // 境界顺序，突破按此推进

// ---------------- 工具 ----------------
json load_json(const std::string &path) {
    std::ifstream f(path, std::ios::binary);
    if (!f.is_open()) {
        std::cerr << "[warn] 打不开配置: " << path << std::endl;
        return json();
    }
    // 第二/三参数：不抛异常，失败返回 discarded —— 绝不因一个坏 JSON 让服务崩掉
    json j = json::parse(f, nullptr, false);
    if (j.is_discarded()) {
        std::cerr << "[warn] JSON 解析失败(查注释/尾逗号/BOM): " << path << std::endl;
        return json();
    }
    return j;
}

std::string new_session_id() {
    static const char *hexd = "0123456789abcdef";
    std::uniform_int_distribution<int> d(0, 15);
    std::string s;
    for (int i = 0; i < 24; ++i) s += hexd[d(g_rng)];
    return s;
}

std::string now_text() {
    auto t = std::chrono::system_clock::to_time_t(std::chrono::system_clock::now());
    std::tm tmv{};
    gmtime_r(&t, &tmv);
    char buf[32];
    std::strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &tmv);
    return buf;
}

// 闭区间随机取值：range 是 json 数组 [lo, hi]
int roll(const json &range, int lo_default, int hi_default) {
    int lo = lo_default, hi = hi_default;
    if (range.is_array() && range.size() == 2 && range[0].is_number() && range[1].is_number()) {
        lo = range[0].get<int>();
        hi = range[1].get<int>();
    }
    if (hi < lo) std::swap(lo, hi);
    std::uniform_int_distribution<int> d(lo, hi);
    return d(g_rng);
}

int gi(const json &obj, const char *key, int def = 0) {
    return obj.contains(key) && obj[key].is_number() ? obj[key].get<int>() : def;
}

void push_log(json &logs, const std::string &type, const std::string &text) {
    logs.push_back({{"type", type}, {"text", text}});
}

json envelope(const json &data) {
    return {{"ok", true}, {"code", 0}, {"msg", ""}, {"data", data}};
}

json fail(int code, const std::string &msg) {
    return {{"ok", false}, {"code", code}, {"msg", msg}, {"data", json::object()}};
}

void send_json(httplib::Response &res, const json &body, int status = 200) {
    // dump 第三参数 false：把中文按 UTF-8 原样输出，而不是转成 \uXXXX
    // 新版 cpp-httplib 的 set_content 必须带第二个参数 content_type
    res.status = status;
    res.set_content(body.dump(-1, ' ', false), "application/json; charset=utf-8");
}

// ---------------- 场景 ----------------
json scene_view(const std::string &sid) {
    json out = json::object();
    if (!g_scenes.contains(sid) || !g_scenes[sid].is_object()) return out;
    const json &sc = g_scenes[sid];
    out["scene_id"] = sid;
    out["chapter"]  = sc.value("chapter", "");
    out["title"]    = sc.value("title", "");
    out["text"]     = sc.value("text", "");
    out["mini"]     = sc.value("mini", "");
    out["choices"]  = sc.contains("choices") && sc["choices"].is_array() ? sc["choices"] : json::array();
    if (sc.contains("end")) out["end"] = sc["end"];
    if (sc.contains("battle")) {
        const std::string ek = sc["battle"].value("enemy", "");
        json b = json::object();
        b["enemy_key"] = ek;
        b["art"]       = g_enemies.contains(ek) ? g_enemies[ek].value("art", "") : "";
        b["enemy_name"]= g_enemies.contains(ek) ? g_enemies[ek].value("name", ek) : ek;
        int hp = g_enemies.contains(ek) ? gi(g_enemies[ek], "hp", 0) : 0;
        b["hp"] = hp;
        b["max_hp"] = hp;
        out["battle"] = b;
    }
    return out;
}

void clamp_state(json &st) {
    int max_hp = gi(st, "max_hp", 70);
    int max_mp = gi(st, "max_mp", 0);
    int max_exp = gi(st, "max_exp", 100);
    st["hp"]   = std::max(0, std::min(gi(st, "hp", 0), max_hp));
    st["mp"]   = std::max(0, std::min(gi(st, "mp", 0), max_mp));
    st["exp"]  = std::max(0, std::min(gi(st, "exp", 0), max_exp));
    st["stone"] = std::max(0, gi(st, "stone", 0));
}

// 经验满溢自动突破：只改境界与上限，前端不需要自己判断
void breakthrough(json &st, json &logs) {
    for (int guard = 0; guard < 3; ++guard) {
        if (gi(st, "exp", 0) < gi(st, "max_exp", 100)) return;
        std::string cur = st.value("stage", "开窍前");
        std::string next;
        for (int i = 0; i + 1 < 4; ++i) {
            if (cur == kStageSeq[i]) { next = kStageSeq[i + 1]; break; }
        }
        if (next.empty()) {                       // 已到顶级，经验封顶不再突破
            st["exp"] = gi(st, "max_exp", 100);
            return;
        }
        int overflow = gi(st, "exp", 0) - gi(st, "max_exp", 100);
        st["stage"] = next;
        st["max_exp"] = gi(st, "max_exp", 100) + 140;
        st["exp"] = std::max(0, std::min(overflow, gi(st, "max_exp", 240)));
        st["max_mp"] = gi(st, "max_mp", 0) + 20;
        st["mp"] = gi(st, "max_mp", 0);
        push_log(logs, "info", "修为满溢，境界突破至「" + next + "」，元海上限提升至 " + std::to_string(gi(st, "max_mp", 0)) + "。");
    }
}

// effects 支持的 key：
// 增量：exp / stone / hp / mp          赋值：max_hp / max_mp / max_exp / gu_limit / stage / aptitude / home
// 特殊：add_gu（蛊虫 key，受 gu_limit 与已拥有去重约束）、event（{"slot":0,"text":"..."}）
void apply_effects(json &st, const json &fx, json &logs) {
    if (!fx.is_object()) return;
    if (fx.contains("max_hp"))  st["max_hp"]  = fx["max_hp"];
    if (fx.contains("max_mp"))  st["max_mp"]  = fx["max_mp"];
    if (fx.contains("max_exp")) st["max_exp"] = fx["max_exp"];
    if (fx.contains("gu_limit")) {
        st["gu_limit"] = std::max(1, gi(st, "gu_limit", 8) + gi(fx, "gu_limit", 0));
    }
    if (fx.contains("stage"))    st["stage"]    = fx["stage"];
    if (fx.contains("aptitude")) st["aptitude"] = fx["aptitude"];
    if (fx.contains("home"))     st["home"]     = fx["home"];

    if (fx.contains("hp"))   st["hp"]   = gi(st, "hp", 0)   + gi(fx, "hp", 0);
    if (fx.contains("mp"))   st["mp"]   = gi(st, "mp", 0)   + gi(fx, "mp", 0);
    if (fx.contains("stone")) {
        int delta = gi(fx, "stone", 0);
        if (delta < 0 && gi(st, "stone", 0) + delta < 0) {
            push_log(logs, "bad", "元石不足，这一条路走不通。");
        } else {
            st["stone"] = gi(st, "stone", 0) + delta;
            push_log(logs, delta >= 0 ? "good" : "info",
                     (delta >= 0 ? "获得" : "支出") + std::to_string(std::abs(delta)) + " 元石。");
        }
    }
    if (fx.contains("exp")) {
        int delta = gi(fx, "exp", 0);
        st["exp"] = gi(st, "exp", 0) + delta;
        if (delta > 0) push_log(logs, "good", "修为增加 " + std::to_string(delta) + " 点。");
    }
    if (fx.contains("add_gu")) {
        const std::string key = fx["add_gu"].get<std::string>();
        json arr = st.contains("gu") && st["gu"].is_array() ? st["gu"] : json::array();
        bool owned = false;
        for (const auto &k : arr) if (k.get<std::string>() == key) owned = true;
        if (owned) {
            push_log(logs, "info", "此蛊已在身，无需重炼。");
        } else if (static_cast<int>(arr.size()) >= gi(st, "gu_limit", 8)) {
            push_log(logs, "bad", "蛊虫已满（上限 " + std::to_string(gi(st, "gu_limit", 8)) + "），无法继续炼蛊。");
        } else if (!g_gu.contains(key)) {
            push_log(logs, "bad", "蛊虫表里没有这一项：check data/gu.json");
        } else {
            arr.push_back(key);
            st["gu"] = arr;
            push_log(logs, "good", "炼成「" + g_gu[key].value("name", key) + "」。");
        }
    }
    if (fx.contains("event") && fx["event"].is_object()) {
        int slot = gi(fx["event"], "slot", -1);
        std::string text = fx["event"].value("text", "");
        json events = st.contains("events") && st["events"].is_array() ? st["events"] : json::array();
        if (slot >= 0) {
            while (static_cast<int>(events.size()) <= slot) events.push_back("");
            events[slot] = text;
            st["events"] = events;
        }
    }
    clamp_state(st);
    breakthrough(st, logs);
}

// 进入场景：带 battle 的场景顺手把敌人实例化到 session 里
void enter_scene(Session &s, const std::string &sid, json &logs) {
    s.scene_id = sid;
    if (!g_scenes.contains(sid)) {
        push_log(logs, "bad", "服务端缺少场景配置：" + sid);
        return;
    }
    const json &sc = g_scenes[sid];
    s.chapter = sc.value("chapter", s.chapter);
    if (!sc.contains("battle") || !sc["battle"].is_object()) {
        s.enemy = json::object();
        s.enemy_key.clear();
        return;
    }
    const json &b = sc["battle"];
    const std::string ek = b.value("enemy", "");
    if (!g_enemies.contains(ek)) {
        push_log(logs, "bad", "敌人表里没有 " + ek + "：check data/enemies.json");
        s.enemy = json::object();
        s.enemy_key.clear();
        return;
    }
    s.enemy_key = ek;
    s.enemy = g_enemies[ek];
    s.enemy["hp"] = gi(g_enemies[ek], "hp", 50);
    s.enemy["max_hp"] = s.enemy["hp"];
    s.shield = 0;
    s.win_scene = b.value("win", sid);
    s.lose_scene = b.value("lose", sid);
    s.reward = b.contains("reward") && b["reward"].is_object() ? b["reward"] : json::object();
    push_log(logs, "info", "战斗开始：" + s.enemy.value("name", ek) + " 拦在面前。");
}

// 战斗胜利结算
void finish_win(Session &s, json &logs) {
    push_log(logs, "good", s.enemy.value("name", "对手") + " 倒下，此战得胜。");
    apply_effects(s.state, s.reward, logs);
    s.enemy = json::object();
    s.enemy_key.clear();
    enter_scene(s, s.win_scene.empty() ? s.scene_id : s.win_scene, logs);
}

// 敌方反击：护罩先吸收，溢出才扣精力
void enemy_strike(Session &s, json &logs) {
    int raw = roll(s.enemy.value("attack", json::array()), 6, 11);
    int absorbed = std::min(s.shield, raw);
    int left = raw - absorbed;
    s.shield -= absorbed;
    if (absorbed > 0) push_log(logs, "info", "护罩挡下 " + std::to_string(absorbed) + " 点伤害。");
    if (left > 0) {
        s.state["hp"] = gi(s.state, "hp", 0) - left;
        clamp_state(s.state);
        push_log(logs, "bad", s.enemy.value("name", "对手") + " 回击，你损失 " + std::to_string(left) + " 点精力。");
    }
    if (gi(s.state, "hp", 0) <= 0) {
        s.state["hp"] = 0;
        push_log(logs, "bad", "精力耗尽，这一局折在这里。");
        s.enemy = json::object();
        s.enemy_key.clear();
        enter_scene(s, s.lose_scene.empty() ? s.scene_id : s.lose_scene, logs);
    }
}

// 玩家出手：type = skill / defend / flee
// 返回 true 表示本回合已经推进（需要敌方反击或已结束）
bool player_action(Session &s, const json &action, json &logs) {
    const std::string type = action.value("type", "skill");

    if (type == "flee") {
        push_log(logs, "info", "你退出这一场，退回安全处。");
        s.enemy = json::object();
        s.enemy_key.clear();
        enter_scene(s, s.lose_scene.empty() ? s.scene_id : s.lose_scene, logs);
        return false;
    }

    if (type == "defend") {
        int sh = roll(json::array({4, 7}), 4, 7);
        s.shield += sh;
        push_log(logs, "info", "运功护身，护罩 +" + std::to_string(sh) + "（当前 " + std::to_string(s.shield) + "）。");
        return true;
    }

    const std::string key = action.value("key", "");
    if (!g_gu.contains(key)) {
        push_log(logs, "bad", "没有这个招式：check data/gu.json");
        return false;
    }
    bool owned = false;
    if (s.state.contains("gu") && s.state["gu"].is_array()) {
        for (const auto &k : s.state["gu"]) if (k.get<std::string>() == key) owned = true;
    }
    if (!owned) {
        push_log(logs, "bad", "尚未炼成「" + g_gu[key].value("name", key) + "」。");
        return false;
    }
    const json &def = g_gu[key];
    const int cost = gi(def, "cost", 0);
    if (gi(s.state, "mp", 0) < cost) {
        push_log(logs, "bad", "元海不足：需 " + std::to_string(cost) + " 点，当前 " + std::to_string(gi(s.state, "mp", 0)) + " 点。");
        return false;
    }
    s.state["mp"] = gi(s.state, "mp", 0) - cost;
    const std::string gname = def.value("name", key);

    if (def.contains("damage")) {
        int dmg = roll(def["damage"], 5, 9);
        int nhp = std::max(0, gi(s.enemy, "hp", 0) - dmg);
        s.enemy["hp"] = nhp;
        push_log(logs, "good", gname + " 命中" + s.enemy.value("name", "对手") + "，造成 " + std::to_string(dmg) + " 点伤害。");
    }
    if (def.contains("shield")) {
        int sh = roll(def["shield"], 5, 9);
        s.shield += sh;
        push_log(logs, "info", gname + " 结罩，护罩 +" + std::to_string(sh) + "。");
    }
    if (def.contains("heal")) {
        int h = roll(def["heal"], 4, 8);
        s.state["hp"] = gi(s.state, "hp", 0) + h;
        clamp_state(s.state);
        push_log(logs, "good", gname + " 反哺，回复 " + std::to_string(h) + " 点精力。");
    }

    if (gi(s.enemy, "hp", 0) <= 0) { finish_win(s, logs); return false; }
    return true;
}

// ---------------- 开局 ----------------
json initial_state() {
    return {
        {"hp", 70}, {"max_hp", 70},
        {"mp", 0},  {"max_mp", 0},
        {"exp", 0}, {"max_exp", 100},
        {"stone", 0},
        {"stage", "开窍前"},
        {"aptitude", "未开窍"},
        {"home", "未选择"},
        {"gu_limit", 8},
        {"gu", json::array({"stoneBee"})},   // 序章文案已给：掌心那只石纹蜂，保证开局就有招式可用
        {"shield", 0},
        {"events", json::array({"等待开窍……", "学堂尚未进入", "山寨生活继续"})}
    };
}

// 启动时把 data/scene_*.json 合并进 g_scenes；scene_id 冲突时后加载的加前缀隔离
void merge_scenes(const std::string &path) {
    json d = load_json(path);
    if (!d.is_object() || !d.contains("scenes") || !d["scenes"].is_object()) return;
    const std::string chapter = d.value("chapter", "");
    for (auto &item : d["scenes"].items()) {
        json sc = item.value();
        if (!sc.contains("chapter")) sc["chapter"] = chapter;
        g_scenes[item.key()] = sc;
    }
}

int main() {
    g_gu      = load_json("data/gu.json");
    g_enemies = load_json("data/enemies.json");
    merge_scenes("data/scene_lj_01.json");
    merge_scenes("data/scene_lj_02.json");   // 接第三副本：再加一行 merge_scenes("data/scene_lj_03.json")
    std::cout << "[info] 蛊虫 " << g_gu.size() << " 项 / 敌人 " << g_enemies.size()
              << " 项 / 场景 " << g_scenes.size() << " 个" << std::endl;

    httplib::Server svr;

    // 开局 / 重新开始
    svr.Post("/api/session/new", [](const httplib::Request &req, httplib::Response &res) {
        json in = json::parse(req.body.empty() ? "{}" : req.body, nullptr, false);
        if (in.is_discarded()) { send_json(res, fail(400, "请求体不是合法 JSON"), 400); return; }
        Session s;
        s.state = initial_state();
        std::string home = in.value("name", "");
        if (!home.empty()) s.state["aptitude_owner"] = home;   // 玩家名，可选
        std::string start = "intro";
        if (in.contains("chapter") && g_scenes.contains(in["chapter"].get<std::string>() + "." + in.value("scene", ""))) {
            start = in["chapter"].get<std::string>() + "." + in.value("scene", "");
        }
        json logs = json::array();
        enter_scene(s, start, logs);
        std::string sid = new_session_id();
        std::lock_guard<std::mutex> lk(g_mtx);
        g_sessions[sid] = s;
        send_json(res, envelope({{"session_id", sid}, {"state", s.state},
                                {"scene", scene_view(s.scene_id)}, {"logs", logs}}));
    });

    // 刷新页面恢复进度
    svr.Get("/api/scene", [](const httplib::Request &req, httplib::Response &res) {
        std::string sid = req.get_param_value("sid");
        std::lock_guard<std::mutex> lk(g_mtx);
        auto it = g_sessions.find(sid);
        if (it == g_sessions.end()) { send_json(res, fail(404, "会话不存在，请重新开局"), 404); return; }
        send_json(res, envelope({{"state", it->second.state},
                                {"scene", scene_view(it->second.scene_id)},
                                {"enemy", it->second.enemy_key.empty() ? json() : it->second.enemy}}));
    });

    // 剧情选项
    svr.Post("/api/choice", [](const httplib::Request &req, httplib::Response &res) {
        json in = json::parse(req.body, nullptr, false);
        if (in.is_discarded()) { send_json(res, fail(400, "请求体不是合法 JSON"), 400); return; }
        std::string sid = in.value("sid", "");
        std::lock_guard<std::mutex> lk(g_mtx);
        auto it = g_sessions.find(sid);
        if (it == g_sessions.end()) { send_json(res, fail(404, "会话不存在，请重新开局"), 404); return; }
        Session &s = it->second;
        if (!g_scenes.contains(s.scene_id)) { send_json(res, fail(409, "当前场景无效"), 409); return; }
        const json &sc = g_scenes[s.scene_id];
        if (!sc.contains("choices") || !sc["choices"].is_array()) {
            send_json(res, fail(409, "当前场景没有可选项"), 409);
            return;
        }
        const std::string want = in.value("choice", "");
        const json *picked = nullptr;
        for (const auto &ch : sc["choices"]) {
            if (ch.value("id", "") == want) { picked = &ch; break; }
        }
        if (!picked) { send_json(res, fail(422, "选项不存在：" + want), 422); return; }
        json logs = json::array();
        apply_effects(s.state, picked->contains("effects") ? (*picked)["effects"] : json::object(), logs);
        enter_scene(s, picked->value("next", s.scene_id), logs);
        send_json(res, envelope({{"state", s.state}, {"scene", scene_view(s.scene_id)}, {"logs", logs}}));
    });

    // 战斗出手：伤害、扣元海、护罩、反击、胜负全部在服务端
    svr.Post("/api/battle/action", [](const httplib::Request &req, httplib::Response &res) {
        json in = json::parse(req.body, nullptr, false);
        if (in.is_discarded()) { send_json(res, fail(400, "请求体不是合法 JSON"), 400); return; }
        std::string sid = in.value("sid", "");
        std::lock_guard<std::mutex> lk(g_mtx);
        auto it = g_sessions.find(sid);
        if (it == g_sessions.end()) { send_json(res, fail(404, "会话不存在，请重新开局"), 404); return; }
        Session &s = it->second;
        if (s.enemy_key.empty() || gi(s.enemy, "hp", 0) <= 0) {
            send_json(res, fail(409, "当前没有进行中的战斗"), 409);
            return;
        }
        json logs = json::array();
        bool need_strike = player_action(s, in.contains("action") ? in["action"] : json::object(), logs);
        if (need_strike && !s.enemy_key.empty()) enemy_strike(s, logs);
        s.state["shield"] = s.shield;
        clamp_state(s.state);
        bool over = s.enemy_key.empty();
        std::string result = "ongoing";
        if (over) {
            result = gi(s.state, "hp", 0) <= 0 ? "lose" : "win";
            s.shield = 0;
        }
        send_json(res, envelope({{"state", s.state},
                                {"enemy", over ? json::object() : s.enemy},
                                {"scene", scene_view(s.scene_id)},
                                {"logs", logs},
                                {"over", over},
                                {"result", result}}));
    });

    // 存档：写 saves/<sid>.json
    svr.Post("/api/save", [](const httplib::Request &req, httplib::Response &res) {
        json in = json::parse(req.body.empty() ? "{}" : req.body, nullptr, false);
        if (in.is_discarded()) { send_json(res, fail(400, "请求体不是合法 JSON"), 400); return; }
        std::string sid = in.value("sid", "");
        std::lock_guard<std::mutex> lk(g_mtx);
        auto it = g_sessions.find(sid);
        if (it == g_sessions.end()) { send_json(res, fail(404, "会话不存在，请重新开局"), 404); return; }
        Session &s = it->second;
        json snap = {{"session_id", sid}, {"scene_id", s.scene_id},
                     {"chapter", s.chapter}, {"saved_at", now_text()}, {"state", s.state}};
        std::error_code ec;
        std::filesystem::create_directories("saves", ec);
        std::ofstream f("saves/" + sid + ".json", std::ios::binary);
        if (!f.is_open()) { send_json(res, fail(500, "存档目录不可写"), 500); return; }
        f << snap.dump(-1, ' ', false);
        f.close();
        send_json(res, envelope({{"saved_at", snap["saved_at"]}, {"path", "saves/" + sid + ".json"}}));
    });

    // 图鉴：给侧栏和战斗按钮用
    svr.Get("/api/meta", [](const httplib::Request &req, httplib::Response &res) {
        send_json(res, envelope({{"gu", g_gu}, {"enemies", g_enemies}}));
    });

    svr.set_mount_point("/", "./web");   // 托管前端，同源，省掉 CORS
    std::cout << "[info] listening on http://localhost:8080" << std::endl;
    svr.listen("0.0.0.0", 8080);
    return 0;
}
