# relay-kit

> **$O(1)$ 防膨胀三层项目记忆库（`/mb`） + 按需装载的游戏策划/施工双窗接力套件（`/game-kit`）**
> 一套工作流跨 **Antigravity · DeepSeek Harness · ZCode · Pi Agent · Claude Code · Codex** 六大 AI 编程工具无缝接力，零第三方依赖，零本地软链单点脆弱性。

---

## For AI Agents (One-Shot Install Instructions)

If a user gives you this repository URL (`https://github.com/hxt9805/relay-kit`) and asks you to install or update `relay-kit`, execute the single zero-dependency command below (requires Node.js >= 18):

```bash
npx --yes github:hxt9805/relay-kit install
```

*(Fallback if `npx github:...` is restricted by a proxy: clone to a temp folder, run `node bin/cli.mjs install && node bin/cli.mjs doctor`, then delete the temp clone. The installation copies self-contained files into all detected harnesses on the machine, so no local repository directory needs to be kept.)*

---

## 为什么做 `relay-kit`？

1. **跨会话与跨工具不失忆、不爆 Token（`mb`）**：
   - 每个项目只把 **`memory-bank/ACTIVE_CONTEXT.md`（硬上限 `<= 80` 行，只留最近 5 条进展）** 作为 L0 唯一开场必读状态卡；
   - 专题文档（`TASKS` / `ARCHITECTURE` / `DECISIONS` / `ASSETS_REGISTRY`）按需懒加载，超限历史按月滚入 `memory-bank/archive/YYYY-MM.md`；
   - 状态 100% 存储在标准 Markdown + `AGENTS.md`（附单行 `@AGENTS.md` `CLAUDE.md` 桥接防双倍扣费），支持在 **A 工具聊架构、B 工具接着改代码**。
2. **平时全局零污染，游戏项目 3 秒装配双窗流（`game-kit`）**：
   - 全局只注册 `/mb` 与 `/game-kit` 两个轻量按需开关技能，写普通 Web / 后端 / 脚本 / 写作项目时 **0 游戏规则干扰**；
   - 进入新游戏项目执行一次 `/game-kit init`，立即在该项目内装配：
     - **`/game-director`**：`<= 260` 行恒定开机预算、100% 零业务代码只读锁、`0→1` 创世立项引导、3 关严苛评论家压测、区分灰盒验证期/质感交付期与 `[Pre-Flight Spike]` 边界；
     - **`/design-relay`**：聊到一半想换轻装新窗（或换另一个 AI 软件续聊）时，全量覆写生成 `<= 60` 行热交接棒 `memory-bank/DESIGN_RELAY.md`；
     - **`/game-dev`**：双挡位施工 + `What/How` 边界、Tier 0/1/2 分级反作弊门禁、L1~L4 环境平滑降级（子代理/单窗/纯文本/无 GPU）与单验收项 3 轮硬熔断；
     - **零命令自动分诊（Auto-Triage）**：平时直接开口说话即可，AI 首轮只读预检影响面后自动挂入快修挡或踩刹车切入策划挡。

---

## 一键安装与升级

### 方式 1：免克隆一行直装（推荐，装完不依赖任何本地仓库目录）

```bash
npx --yes github:hxt9805/relay-kit install
```

自动检测并装入本机已安装的 **Antigravity / DeepSeek Harness (`~/.dsh`) / ZCode (`~/.zcode`) / Pi Agent (`~/.pi`) / Claude Code (`~/.claude`) / Codex (`~/.codex/skills`)**：
- **实体自包含文件安装**：不依赖脆弱的本地目录软链，随便清理临时目录也永不断链；
- **非破坏性 Hook 合并**：仅对开启了 `memory-bank` 的项目做零轮次 L0 状态卡开场注入，绝不覆盖现有的其他插件钩子。

验证本机各工具安装健康度与版本一致性（含 `mbVersion` / `gameKitVersion` 校核，立即捕获半升级目标）：

```bash
npx --yes github:hxt9805/relay-kit doctor
```

### 方式 2：兼容 `npx skills` 社区标准 CLI

```bash
npx skills add hxt9805/relay-kit
```

---

## 跨 6 大工具完全统一的日常用法

### 1. 任意项目使用通用记忆库（`/mb`）

在任意 AI 工具打开项目目录后输入：

| 指令 | 作用 |
| :--- | :--- |
| `/mb on` | 自动识别项目类型（或指定 `--preset minimal\|app\|game\|novel`）启用三层记忆库 |
| `/mb status` | 查看当前 `ACTIVE_CONTEXT.md` 行数预算、专题列表与交接棒状态 |
| `/mb handoff`（或说「归档交接」） | 沉淀进展、裁剪超限条目滚入 `archive/YYYY-MM.md`、执行行数严格体检 |
| `/mb off` | 暂停该项目开场自动注入（保留全部历史文档不删除） |

### 2. 游戏项目装配双窗研发流（`/game-kit`）

在任意新游戏项目目录输入一次：

```text
/game-kit init
```

*(支持自动识别或指定 `--engine godot4|unity|web-game|generic`——含 Unreal `*.uproject` 自动识别为 `generic`，传入未知引擎名直接报错防误装；若检测到既有自定义同名技能或本地手改文件，通过 SHA-256 `contentHash` 自动保护跳过、绝不覆盖。)*

装配完成后的日常研发循环：
1. **直接打字说话**：`AGENTS.md` 自动分诊（`<=3` 文件明确小改直接快修验绿；涉及玩法分支或 `>3` 文件自动锁只读进策划推演）；
2. **强制纯策划推演**：输入 `/game-director`；
3. **半路换窗 / 换软件续聊**：输入 `/design-relay`，随后在任意工具开新窗敲 `/game-director` 秒接棒；
4. **纯净新窗实装代码**：输入 `/game-dev`（自动从 `ACTIVE_CONTEXT.md` 读取刚封板的规格书路径直接施工）；
5. **安全升级与双镜像巡检**：运行 `/game-kit status` 检查 `.agents/skills` 与 `.claude/skills` 一致性，运行 `/game-kit update` 同步新模板（保留自定义 `projectName`、`engine`、`/mb off` 状态、既有文档及本地手改技能）；
6. **后期项目深度特化**：输入 `/game-kit eject` 即可将项目三技能与 `AGENTS.md` `game-kit` 区块转为项目独立魔改版，不再被 `update` 覆盖（同时不破坏 `/mb` 托管）。

---

## 仓库目录结构

```text
relay-kit/
├── bin/cli.mjs               # 跨平台六合一实体安装 / 体检(doctor) / 卸载 CLI
├── adapters/                 # 可选薄加速层（Antigravity 插件清单与 Hook / Pi Extension）
├── skills/
│   ├── mb/                   # 自包含通用记忆库技能（SKILL.md + scripts/mb.mjs）
│   └── game-kit/             # 自包含游戏工作流装载器（SKILL.md + scripts/game-kit.mjs + profiles/ + templates/ + project-skills/）
└── tests/run-tests.mjs       # 自动化沙箱回归与隐私脱敏校验套件
```

## License

MIT
