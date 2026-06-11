# ObSync

把 **GitHub 仓库文件 / 任意文件 URL / 本地文件或文件夹** 同步到本地 **Obsidian vault**；
保留你的编辑、展示版本差异、可选 **AI 摘要**，并可把结果**回推到你自己的 GitHub 私有仓库**。
Windows 原生桌面应用（Electron），也提供无头 CLI。

> 解决的痛点：外部 Markdown 资料进入 vault 后不会自动更新；而你又常会改原文，单纯覆盖会丢编辑。

---

## 功能

- 🔺 **多源跟踪 + 定时更新**：跟踪 GitHub 文件/文件夹、公开文本 URL、本地文件/文件夹，并能查看「上一版 vs 新版」的 **diff**。
- ⏫ **三种合并模式（按追踪项可配）**
  - **覆盖** — 用上游覆盖本地（丢弃本地编辑）。
  - **增量合并** — 三方合并，保留你的编辑同时并入上游；冲突会写入 `<<<<<<<` 标记，应用内可视化解决。
  - **两版都留** — 你的文件原样不动，上游另存为 `xxx.upstream.md`。
- 🔼 **AI 摘要（可选，OpenAI 兼容）** — 对变更生成摘要，写入 Callout / frontmatter / 单独 `.summary.md`。
- 🔁 **GitHub 回推** — 把（编辑/摘要后的）结果用 GitHub Contents API 推到你自己的私有仓库。
- ⏰ **定时** — 应用常驻按间隔自动同步；并可一键注册 **Windows 计划任务**，关掉界面/重启也能跑。
- 🕒 **版本与回滚** — 每次同步留快照，可在任意两个版本间看 diff，并回滚。

---

## 来源能力矩阵

| 来源 | 文件 | 文件夹 | 分支 / ref | 添加前预览 | 鉴权 / 网络 | 备注 |
|---|---:|---:|---:|---:|---|---|
| GitHub 仓库 | ✅ | ✅ | ✅ | ✅ | PAT 可选；私有仓库需要 PAT | 支持解析 GitHub 链接、列分支、目录展开。 |
| 文件 URL | ✅ | ❌ | ❌ | ❌ | 需要可直接 GET 文本 / Markdown | 单文件来源，没有 tree/branch 概念。 |
| 本地路径 | ✅ | ✅ | ❌ | ❌ | 不需要网络；路径必须是宿主机绝对路径 | 文件夹默认用 glob `**/*.md` 过滤。 |
| GitHub 回推 | ✅ | ✅ | ✅ | 不适用 | 需要 PAT + 私有仓库配置 | 回推目标当前只支持 GitHub。 |

---

## 架构（monorepo / npm workspaces）

```
packages/engine   纯 TS 引擎：多源读取、三方合并、版本/快照、摘要、GitHub 回推。零 Electron 依赖。
packages/cli      无头同步器 obsync-sync（复用引擎），供 Windows 计划任务或命令行调用。
packages/desktop  Electron + React 桌面应用（主进程薄壳 + UI + 调度/计划任务）。
```

引擎通过「端口/适配器」注入文件系统、密钥、时钟、HTTP，所以同一套逻辑在测试、CLI、桌面里完全一致。

> 实现说明：GitHub 访问用原生 `fetch`（无 octokit，依赖更少、更易 mock）；diff 视图用引擎产出的统一 diff 自绘（无 Monaco，免 CDN/worker）；密钥用 Electron `safeStorage`（Windows DPAPI）加密存储。

---

## 先决条件

- **Windows 10/11 x64**（vault 所在、应用运行的机器）。
- **Node.js ≥ 18（建议 20）** —— 仅「开发模式运行」或「本地打包」时需要；用云端 CI 出包则本机无需 Node。
- 一个 **GitHub Personal Access Token（PAT，repo 权限）** —— 访问私有源、提高限流、GitHub 回推都需要。
- （可选）一个 **OpenAI 兼容**接口的 baseURL + key + 模型名（用于摘要）。

> 仓库自带 `.npmrc` 默认使用国内镜像（npmmirror）。不在中国大陆可删除其中三行走官方源。

---

## 快速开始（开发模式，最快用上）

```bash
git clone <你的仓库地址> obsync
cd obsync
npm install
npm run dev        # 启动桌面应用（electron-vite dev）
```

首次使用：

1. 进入 **设置** → 选择你的 **Obsidian vault 文件夹**。
2. 如需 GitHub 私有仓库、GitHub 来源预览或回推，填入 **GitHub PAT**（点「测试」确认有效）。
3. （可选）打开 **回推**，填你的私有仓库 owner/repo/branch；打开 **AI 摘要**，填 baseURL/模型/key。
4. 设置好后点 **保存设置**。
5. 回到 **追踪文件** → **+ 添加文件**，选择来源类型：
   - **GitHub 仓库**：粘贴 GitHub 链接或填 owner/repo/path/ref，点「预览上游」确认。
   - **任意文件 URL**：填可直接 GET 的 Markdown/文本 URL，设置目标路径。
   - **本地文件 / 文件夹**：填绝对路径；文件夹可设置 include glob。
6. 点某行的 **同步**，或右上角 **全部同步**。用「差异 / 历史 / 解决冲突」管理版本。

---

## 三种合并模式（细节）

设上游当前内容 `theirs`、你本地文件 `ours`、上次同步基线 `base`。

| 模式 | 上游有更新且你也改过同一文件时 |
|---|---|
| **覆盖** overwrite | 用 `theirs` 覆盖（覆盖前会把 `ours` 存为可回滚的备份）。 |
| **增量合并** incremental | `base/ours/theirs` 三方合并：能干净合并就直接合并；冲突则写入 `<<<<<<< / ======= / >>>>>>>` 标记，**不推进基线**，在「解决冲突」里处理后再推进。 |
| **两版都留** keepBoth | **你的文件不动**；上游写到兄弟文件 `xxx.upstream.md`（可选每版带时间戳）。 |

首次跟踪一个你已编辑过、且与上游不同的文件时：覆盖→取上游；两版都留→存副本；增量→生成一次性整文件冲突让你确认一次。

---

## 定时同步

- **常驻**：应用开着（可最小化到托盘）时，按「间隔（分钟）」自动同步。
- **Windows 计划任务**：设置里设好频率/时间 → **保存设置** → **注册/更新计划任务**。
  到点会以 `<app>.exe --sync-once` 无界面运行一次同步，**关掉界面/重启也生效**。
  - 用计划任务做无人值守时，请用下方 **zip 解压版**（exe 路径稳定）；portable 单文件版每次运行解压到临时目录，路径会变。

---

## 打包成独立应用

> ⚠️ 本仓库的代码引擎已在 Linux 沙箱里完整单测并跑通；但 Windows 安装包**必须在 Windows（或云端 Windows runner）上产出**——Linux 上用 electron-builder 出 Windows 包需要 wine，不在支持范围内。下面三条任选其一：

### A. 本地一键打包（推荐想要独立 app 的人）
在 Windows 上：
```powershell
./build-windows.ps1
```
产物在 `packages/desktop/release/`：`*.zip`（解压即用）与 `*.exe`（portable）。无需 wine、无需签名。

### B. 云端出包（本机不想装 Node/工具链）
把本仓库推到你的（私有）GitHub 仓库，到 **Actions → build-windows → Run workflow**（或推一个 `v*` 标签）。
用原生 `windows-latest` runner 构建，完成后在该次运行的 **Artifacts** 里下载 `obsync-windows`（含 zip）。

### C. 开发模式直接用
`npm run dev` 即可日常使用，不必打包。

---

## 命令行无人值守（可选）

桌面应用之外，CLI 可用环境变量提供密钥，独立跑（无需 Electron）：

```bash
npm run build                       # 构建 engine + cli
set OBSYNC_GITHUB_TOKEN=ghp_xxx     # Windows: set ；bash: export
set OPENAI_API_KEY=sk-xxx           # 可选
node packages/cli/dist/run.js --once
# 可选： --data-dir <目录>   --file <追踪项id>
```

CLI 默认读取与桌面应用相同的数据目录（`%APPDATA%/obsync`），所以两者共享配置与状态。旧版 `%APPDATA%/obsidian-github-sync` 会在默认路径启动时自动迁移到新目录。

---

## 数据与安全

- 配置 / 清单 / 快照 / 日志都在 **数据目录**：Windows `%APPDATA%/obsync/`（设置页可一键打开）。
  - `settings.json`、`watch-config.json`、`manifest.json`、`snapshots/`、`logs/`。
- 从旧版升级时，ObSync 会把旧数据目录合并到新目录；同名冲突时旧数据优先，新目录冲突文件会保留 `.pre-obsync-migration` 备份，迁移成功后清理旧目录。
- **密钥**（GitHub PAT、LLM key）用 Electron `safeStorage`（Windows DPAPI，按当前用户加密）保存在 `settings.json`，引擎只拿到解密后的明文、从不接触密文。若系统加密不可用，会回退为「明文(已告知)」并在设置页标注。
- 所有 JSON 都是**原子写**（临时文件 + rename）并用 zod 校验，损坏不会让应用崩溃。
- 每次写入前会把被覆盖的本地内容存为快照，可在「历史」里回滚（默认保留最近 20 个版本）。

---

## 故障排查

- **OpenAI 不可达 / 摘要失败**：摘要是「尽力而为」，失败只记日志、绝不影响同步。把 LLM 的 **Base URL** 换成你能访问的兼容端点（自建网关/代理/第三方）。
- **GitHub 403 限流**：配置 PAT 后限流大幅提高。
- **冲突（增量模式）**：状态显示「待解决」，点「解决冲突」去掉标记保存即可；在解决前重复同步不会丢你的编辑。
- **计划任务用了 portable 版不触发**：portable 的 exe 路径每次都变；改用 zip 解压版后重新「注册计划任务」。
- **文件 URL 不能同步文件夹**：URL 来源是单文件来源；目录同步请用 GitHub 文件夹或本地文件夹。
- **>1MB 的大文件**：读取会自动走 raw 接口；回推大文件的 Git Data 分块通道为 v1 预留接口（暂用 Contents API）。

---

## 开发与测试

```bash
npm test                                   # 引擎全部单测
npm run typecheck                           # 全 workspace 类型检查
npm run build                               # 构建 engine + cli
npm run build --workspace @obsync/desktop   # 打包桌面前端（electron-vite）
```

引擎是 100% 可在无界面环境单测的核心；GUI（托盘、DPAPI、真计划任务、最终 exe）需在 Windows 上做人工验收。

---

## 目录结构

```
packages/
  engine/   src/{ports,github,remote,merge,versioning,summarize,config,sync,util}  + *.test.ts
  cli/      src/{run.ts,nodeAdapters.ts}
  desktop/  src/{main,preload,renderer,shared}  electron-builder.yml  build/icon.png
.github/workflows/build-windows.yml          # 云端 Windows 出包
build-windows.ps1                            # 本地 Windows 出包
```

> 想用「云端出包」或在 GitHub 托管：在仓库根 `git init && git add . && git commit` 后推到你的私有 GitHub 仓库即可。
