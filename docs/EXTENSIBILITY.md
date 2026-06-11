# ObSync 可拓展性路线图

> 本文档记录 ObSync 的拓展方向与设计草图。每条都基于真实代码的接缝，
> 标注大致工作量（🟢 便宜 / 🟡 中等 / 🔴 架构级）。这是 backlog，不是承诺。

## 为什么这个代码库容易拓展：已设计好的接缝

引擎（`@obsync/engine`）刻意做成 **host 无关、IO 全部走 port**，所以新增能力通常是
“沿接缝加东西”，而不是改核心逻辑。

| 接缝 | 位置 | 加什么 |
|---|---|---|
| 5 个 **ports** | `engine/src/ports/`（`Filesystem` / `Clock` / `Http` / `SecretProvider` / `Logger`） | 新 host / 新平台 |
| `RemoteSource` / `RemoteSink` | `engine/src/remote/` | 新内容源 / 新回推目标 |
| `SourceProviderSchema` | `config/schema.ts`（`github` / `url` / `local`） | 新 provider 配置 |
| `MERGE_MODES` + 纯函数 `decideMerge` | `merge/mergeStrategies.ts` | 新合并策略（`never` 穷尽检查强制处理） |
| `SummaryPlacementSchema` | `summarize/` | 新摘要落点 |
| 每个持久文件的 `schemaVersion` | `config/schema.ts` | 版本迁移 |
| 精选公共 API | `engine/src/index.ts` | 把引擎嵌进任意宿主 |

**当前事实**：ObSync 已经不是 GitHub-only。引擎支持 GitHub、任意文件 URL、本地文件/文件夹三类来源；
回推目标目前仍是 GitHub 私有仓库。生产态 engine 已移除 `node:crypto` / `Buffer` 依赖，仍直接使用少量
`node:path` 做路径拼接。

---

## 已实现基础能力

### 多源 Provider 基线 ✅

- `github`：支持文件和文件夹，支持 branch/ref、分支列表、文件/文件夹预览、commits 信息。
- `url`：支持单个文本/Markdown 文件；没有 branch/tree 概念。
- `local`：支持本地绝对路径的单文件或文件夹；文件夹经 `Filesystem` port 遍历，不直接依赖 Node fs。
- `RemoteSource` / `RemoteSink` 已抽出，`SyncEngine` 通过 provider 工厂读取来源。

### 平台纯净化进展 ✅

- 生产态 engine 不再依赖 `node:crypto` 或 `Buffer`。
- ID 使用 `globalThis.crypto.randomUUID()`。
- 内容指纹和 base64 helper 使用平台可用实现。
- `node:path` 仍存在于 engine 的路径工具/存储组织中，是 Obsidian 插件和浏览器 host 的下一处打包适配点。

### 本地文件夹同步 ✅

- `FileStat.isDirectory` 已进入 Filesystem port。
- CLI、Electron、测试 `MemFs` 都实现了目录识别。
- 目录追踪支持 `includeGlob`，默认 `**/*.md`。

---

## 方向 1 — Provider 体验补齐 🟡

### Provider-aware preview

当前桌面添加页的预览能力仍偏 GitHub：URL / local 来源可以保存同步，但没有保存前预览。

建议下一步：

- 把 preview API 从 GitHub 参数改成 provider-aware source 输入。
- URL/local file 展示前 N 字符和 size。
- local folder 展示匹配文件数和前 N 个文件。
- 保持 GitHub 原有分支/commit/preview 体验。

### 更多远程 Provider

候选：

- **GitLab / Gitea / Bitbucket** 🔴 —— 自建仓库刚需；各自 REST 略不同。
- **Gist** 🟡。
- **SSH / full-clone** 🔴 —— 绕开 Contents/Trees API 的截断问题。

### 回推 Provider 抽象

读取来源已多源化，但 push-back 仍是 GitHub-only。后续可以把回推目标也扩成 provider：
GitHub、GitLab、Gitea、本地目录、PR 式回推等。

---

## 方向 2 — Obsidian 插件 host 🔴（战略首选）

### 为什么最自然

引擎的 IO 全走 port，所以“让同步逻辑跑进 Obsidian 本体”主要是实现宿主适配器，核心同步逻辑无需重写。
比独立 Electron 壳更原生，也更接近移动端场景。

### Port → Obsidian API 映射

| Port | Obsidian 实现 | 备注 |
|---|---|---|
| `Filesystem` | `Vault` / `vault.adapter`（`read/write/exists/list/stat`） | vault 相对路径天然契合；原子写需 temp+rename 或接受非原子。 |
| `Http` | `requestUrl()` | 绕过 CORS，移动端可用；适配成 `FetchLike`。 |
| `SecretProvider` | 插件数据 `loadData/saveData` | 明文存 `.obsidian/plugins/.../data.json`，需要明确提示用户。 |
| `Clock` | `systemClock` 直接用 | 无特殊需求。 |
| `Logger` | console + 插件目录日志文件 | 可先简化。 |
| `dataDir` | 插件数据目录 | settings/watch-config/manifest/snapshots 落这里。 |

### 主要摩擦点

- `node:path` → `path-browserify` 别名，或把路径操作进一步收进 host/platform seam。
- `gray-matter` 等依赖在 Obsidian 移动端的打包兼容性需要 spike 验证。
- UI 可以先做最小命令/设置页，不必一次复用 Electron React UI。

---

## 方向 3 — 渐进增强 🟢🟡

### 新 merge 模式 🟢

在 `MERGE_MODES` 加值、在 `decideMerge` 加分支，用 `MemFs/fixedClock` 加测试：

- `manualReview` —— 永远进待审队列，绝不自动写入目标。
- `appendOnly` —— 上游变更追加到文末。
- `sectionMerge` —— 按 Markdown 标题分段三方合并。
- `frontmatterMerge` —— YAML 头智能合并、正文分开。

### 认证升级 🟡

PAT → **GitHub App / OAuth device flow**：主要动 host 侧 `SecretProvider` + 设备码 UI，
引擎继续只消费 token。

### LLM / 摘要 🟡

现有 `summarize/` + OpenAI-compatible `LlmClient` 可继续扩展：

- 同步即翻译。
- 自动打标签 / 分类写入 frontmatter。
- 本地 LLM（Ollama）预设。

### CLI 功能补齐 🟢🟡

CLI 现在主要是 `syncAll/syncEntry`。可暴露引擎已有能力：
add/remove/update tracked、resolve-conflict、list/diff/revert versions。

---

## 更小但实用的 backlog

| 项 | 接缝 | 工作量 |
|---|---|---|
| **schema 迁移框架** | `schemaVersion` 占了位但无完整迁移 pipeline；任何破坏性 schema 改动前必须先有 | 🟡 |
| **i18n** | UI 硬编码中文，抽字符串 | 🟡 |
| **vault 文件监听 → 即时回推** | 本地改动触发 push-back（现在只在同步时） | 🟡 |
| **GitHub webhook 触发** | push 即同步（需公网端点/中继） | 🔴 |
| **按源独立调度** | 不同 tracked 项不同间隔 | 🟡 |
| **PR 式回推** | 开 PR 而非直接 commit | 🟡 |
| **macOS / Linux 桌面** | Keychain/libsecret `SecretProvider` + launchd/cron 调度（登录项已跨平台） | 🟡 |
| **git-backed 快照库** | 用真 git 仓库存历史替代 JSON+文件 | 🔴 |
| **多 vault / 多目标** | 一个源同步到多处 | 🟡 |

---

## 建议顺序

1. **Provider-aware preview** 🟡 —— 直接补齐刚完成的 URL/local provider 体验。
2. **schema 迁移框架** 🟡 —— 在下一批破坏性配置变更前补上。
3. **Obsidian 插件 host spike** 🔴 —— 验证打包、port 适配和移动端边界。
4. 穿插做渐进增强：manualReview、CLI 管理能力、LLM metadata。
