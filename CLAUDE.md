# claudeniubi-quota - Orca 状态栏的四合一 AI 额度与流量池指示器（「四合一AI额度」插件）

Orca 插件（trusted-worker，manifestVersion 2，engines.orca >=1.4.274，面板页签图标用内联 SVG path 需要它）+ TypeScript（Orca 加载时转译，无构建）+ orca/testing（node 测试运行器）

<directory>
src/ - worker 入口、领域纯函数、配置校验、HTML 面板与样式、HTTP、面板唤起、测试（见 src/AGENTS.md）
</directory>

<config>
orca-plugin.json - 插件清单（id claudeniubi-quota → 开发 key local.claudeniubi-quota，发布 key iuihikilio01-ship-it.claudeniubi-quota）：8 个状态栏项（w5h/w7d/fable/codex/agy/grok/traffic 只展示不可点，后 4 项在纯 Claude 账号下自动隐藏；tier 排最后、唯一可点）、面板 accounts（ui:html，入口 src/panel-view.ts，页签图标为 Claude 星芒 SVG path，Orca 按主题色绘制）、命令 quota.refresh、设置（baseUrl、intervalSeconds、notify、syncNativeClaude）、能力 settings:own + secrets:own + notifications:show
README.md - 面向用户与市场页的说明：功能、安装、两种配置方式（面板 / Agent 导入文件）与 Agent 提示词、安全说明、已知限制
LICENSE - MIT
tsconfig.json - 继承 .orca/types/tsconfig.json，供 `npx -p typescript tsc -p .` 类型检查
.orca/ - `orca plugin types` 生成的类型，禁止手改，已 gitignore
</config>

适用范围：任何与 qorz.cc / claudeniubi.com 同款接口的代理（/api/user/me、/api/user/probe、/api/user/select-slot，Bearer SK 鉴权），兼容纯 Claude 席位与四合一多引擎托管（Claude + GPT/Codex + Antigravity + Grok + 流量池）。
配置：一次只配一个代理。主域名存 settings.baseUrl（规范化为 https 源站）；SK 由 worker 写入加密 secrets，永不回传面板。两个入口：
- 人：面板里的「主域名 + SK」表单。
- Agent：写 ~/.claudeniubi-quota/import.json {"baseUrl","sk"}（两者必填），worker 3 秒内读取并删除，结果见 import.result.json（不含 SK）。
  原因：Orca CLI 不能给已安装插件写设置或调命令（`plugin dev request` 拒绝已安装插件），secrets 只有插件自己能写。

数据流：worker 定时 GET /api/user/me → quota.ts 折叠 → statusBar.update ×8 + quota.changed 推面板 + 越阈值 notifications.show（含四合一流量池与各引擎窗口）+ native-claude-sync.ts 推送当前 Claude 5h/7d 到 Orca 本机 /statusline/claude（需在 Orca 设置 Accounts → Claude 中关闭 Check Claude usage 防止官方 OAuth 检查覆盖为未登录）。
点击状态栏档位项 → quota.refresh → CLI 打开面板 + POST /api/user/probe。面板「设主席位」→ POST /api/user/select-slot {slotId} → GET /api/user/me。

平台约束（2026-12-01 核对 Orca v1.4.284 源码）：
- 状态栏项只有 text(≤64)/icon/tone/tooltip(≤256)/command，不支持浮层（官方需求 #48088、#48465 未实现）；一项只能一种颜色，故拆 4 项。
- 社区目录（stablyai/orca-community-plugins）按 GitHub 数字 repoId/ownerId 绑定插件 ID，且只增不删：
  ⚠⚠ 转移或改名仓库会被 identity-hold 扣住、等维护者手工确认（实测数周无人处理）。换发布者或 id 的做法是：新建仓库重新发布，旧仓库转回原处、删掉新 id 的标签并归档。
  ⚠ 新仓库只推当前 id 的版本标签；推入旧 id 的标签会凭空多出一个条目。版本号一旦收录不可复用（releases.lock.json 先到先得）。
- 手机端不渲染任何插件 UI；插件唯一能触达手机的是 notifications.show（经 dispatchPlugin 转发为推送）。

开发循环：`orca plugin test .` → `npx -p typescript tsc -p .` → `orca plugin dev reload .`。

法则: 极简·稳定·导航·版本精确
