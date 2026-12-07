# dsh-localdesk

[English](README.md) | 简体中文

一个面向编码 Harness 的本地任务雷达：看清楚什么正在执行、什么在等你、什么已经完成但还没 review——所有数据都留在本机。

![使用虚构演示任务的工作台总览](assets/hero.png)

工作台按「任务」而不是按「来源」组织。一个 DSH 会话会带着它的后台作业、目标、团队任务和定时任务；其他 Harness 的会话按项目归组。桌面胶囊用更紧凑的常驻形式展示同样的三个数字。

## Harness 能力矩阵

| Harness | 执行中 | 等我 | 待 review | 直达会话 | 可选 Hook |
| --- | --- | --- | --- | --- | --- |
| DSH | 支持 | 审批与提问 | 支持 | DSH 会话 | 原生 |
| Claude Code | 支持 | 提问与审批 | 支持 | — | 支持 |
| Codex | 支持 | 审批与输入 | 支持 | 本地线程（`codex://`） | 支持 |
| Cursor | 支持 | Hook 事件 | 支持 | 打开 App | 支持 |
| OpenCode | 支持 | Hook 事件 | 支持 | — | 事件总线 |
| Gemini CLI | 支持 | Hook 事件 | 支持 | — | 支持 |
| Antigravity | 支持 | `BUSY` / `WAITING` | 支持 | 打开 App | —（WAL 轮询） |

## 桌面胶囊

![真实 PillView 与 CardView 的离屏演示渲染](assets/capsule.png)

Swift 胶囊是一个独立的常驻置顶小工具：读取 Host 生成的快照，并通过文件动作完成 review 和打开操作；不会截图，也不会采集屏幕内容。上图直接复用真实的 `PillView` / `CardView` 代码离屏渲染，数据全部是虚构演示数据。

## 读取哪些内容

- **DSH** — 从运行中的 Host 读取实时 Agent、后台作业、定时任务、目标和团队任务。
- **Claude Code** — 项目下的 JSONL 会话记录，只读文件头尾。
- **Codex** — `codex.db` 中的 active turns 和最近会话目录，以及 rollout JSONL 尾部。
- **Cursor** — `~/.cursor/projects/*/agent-transcripts/*/*.jsonl`。
- **OpenCode** — 通过 WAL 安全副本读取本地 `opencode.db`。
- **Gemini CLI** — 只读 `~/.gemini/tmp/*/chats/*.json` 和 `*.jsonl`。
- **Antigravity** — 通过私有 WAL 安全副本读取 `conversation_summaries.db`。
- **本机** — 白名单内的本地应用和文件变动时间。

## 安全与隐私

- **不联网。** 任何数据都不会离开本机。
- **只读数据源。** 会话记录和数据库只被读取，不会自动改写外部工具的配置。
- **优先元数据。** 只处理标题、状态、时间戳和短摘要。
- **本地状态原子写入。** 缓存和注意力状态写在 `~/Library/Application Support/dsh-localdesk/` 下，权限为 `0600`。
- **子进程使用固定 argv。** 不执行 shell 字符串；打开应用或 URL 也必须经过白名单。
- **Hook 必须显式安装。** 只有 `helper/hooks.mjs install` 会修改外部 Hook 配置，并且修改前会先备份。

## 安装

```bash
# 从本地 checkout 安装
npm install
npm run preflight

# DSH 插件：通过 DSH profile 的插件管理器安装此目录
#（或使用等价的本地 bundle 入口）。

# 桌面胶囊
bash helper/install.sh
```

插件和胶囊彼此独立运行；胶囊读取 `status.json`，再把文件动作写回 Host。

## 卸载

```bash
# 桌面胶囊
launchctl bootout "gui/$UID/com.dsh.localdesk.island" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.dsh.localdesk.island.plist"
rm -f "$HOME/Library/Application Support/dsh-localdesk/LocalDeskIsland"

# 可选 Hook
node helper/hooks.mjs uninstall all
```

通过 DSH 插件管理器移除插件。缓存状态会留在 `~/Library/Application Support/dsh-localdesk/`，直到你手动删除。

## 可选 Hook

Hook 能提升状态准确度，但绝不会自动安装。

```bash
node helper/hook-report.mjs claude   # 从 stdin 读取一条 JSON 事件
node helper/hooks.mjs status
node helper/hooks.mjs install claude|codex|cursor
node helper/hooks.mjs uninstall claude|codex|cursor|all
```

Hook 事件文件位于 `~/Library/Application Support/dsh-localdesk/events/`（`0600`）。`waiting` 事件 30 分钟后过期，`running` 事件 15 分钟后过期；如果对应的源文件有了更新，旧事件会自动失效。上报脚本严格 fail-open，并且不输出 stdout。

## 私有本地扩展源

在下面的目录新增一个模块，例如 `~/Library/Application Support/dsh-localdesk/custom-sources/my-source.mjs`：

```js
export default {
  id: 'my-source',
  label: 'My Source',
  kind: 'session',
  scope: 'machine',
  depth: 'L1',
  jumpApps: ['My App'],
  jumpThreadSchemes: ['myapp'],
  probe: () => ({ available: true, confidence: 'high' }),
  scan: (now) => [{
    kind: 'session',
    key: 'demo-1',
    title: 'my task',
    subtitle: '/tmp/project',
    status: 'running',
    changedAt: now,
    jump: { kind: 'url', url: 'myapp://threads/demo-1' },
  }],
}
```

Host 会自动加载该目录下属于当前用户的合法 `*.mjs` 文件，把扩展源接入 section、Harness 覆盖列表和 `/open` 白名单，并为桌面胶囊写入 `custom-schemes.json`。自定义线程链接不允许 query string 或 fragment。私有扩展源只属于本机，不会进入本仓库，也不会被打包发布。

## 开发与测试

```bash
npm run preflight
npm pack --dry-run
```

测试只使用合成 fixture。新增适配器请参考 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 代码结构

- `index.js` — Host 端数据源注册、状态流水线和 HTTP 路由。
- `lib/paths.js` — 路径 seam 和公开数据源注册表。
- `lib/custom-sources.js` — 用户私有适配器加载器与 scheme 白名单写入。
- `lib/sources/*.js` — 公开数据源适配器。
- `client.js` — 工作台 UI 和侧边栏面板。
- `helper/` — Swift 胶囊与可选 Hook 工具。
- `assets/` — 生成的虚构演示图片。

## 许可证

MIT。
