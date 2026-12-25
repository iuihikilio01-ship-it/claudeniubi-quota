# 账号额度 · Orca 插件

在 [Orca](https://www.onorca.dev) 的状态栏实时显示代理网关的 **Claude（5h / 7d / Fable）** 以及四合一托管环境下的 **GPT/Codex、反重力 (Antigravity)、Grok 与流量池** 实时占用（绿 / 橙 / 红三色），在右侧栏面板里查看全部席位、切换主席位、浏览最近请求日志。

适用于与 qorz.cc / claudeniubi.com 同款接口的代理网关：`/api/user/me`、`/api/user/probe`、`/api/user/select-slot`，Bearer SK 鉴权。

## 功能

- **状态栏**：
  - 纯 Claude 账号：`5h ▰▰▱▱▱ 45% · 7d ▰▱▱▱▱ 32% · Fable ▰▰▰▰▰ 92% · ☆ Pro / ⚡ Max / 🚀 Ultra`（自动隐藏未开通的四合一项，清爽无干扰）。
  - 四合一托管账号：自动按实际挂载并行显示 `Codex 12% · AGY 27% · Grok 8% · 流量 12.3/50G`，每项各自按占用三色着色（<50% 绿、50–79% 橙、≥80% 红）；点击末尾档位项打开面板并立即刷新全部引擎。
- **面板**
  - 今日 Token / 累计 Token 统计卡（K / M / B / T 单位），四合一账号额外展示流量池进度条与四家引擎分项流量。
  - 全部席位账号：引擎彩色徽章、三色进度条、重置倒计时与重置时刻、Claude 档位徽章与一键「设主席位」。
  - 最近请求：时间、模型（Claude / GPT / Gemini / Grok 配色）、思考强度、缓存命中、折合官方价；悬停查看 token 明细。
  - 席位区与日志区之间可拖动调整高度。
- **额度提醒**：任一引擎窗口或四合一流量池升到 80% 以上、或回落到 50% 以下（重置 / 续充）时推送一次通知；已配对的 Orca 手机端同样会收到。
- **点亮左下角原生 Claude 栏（v1.2.0）**：插件默认将当前 Claude 主席位的 5h/7d 进度与重置时间同步到 Orca 本机 `/statusline/claude`。在 Orca 打开「设置 (Settings) → Accounts → Claude」，关闭 **Check Claude usage**（关闭官方 OAuth 轮询），左下角就不再显示「未登录」，直接展示实时 5h/7d 进度与倒计时。

## 安装

使用 Orca CLI 一键安装（直接从 GitHub 拉取最新版）：

```sh
orca plugin install iuihikilio01-ship-it/claudeniubi-quota
```

或待 Orca 社区市场索引后，在 Orca 设置 → 插件 搜索「四合一AI额度」安装。

插件需要你批准以下权限：运行自己的 worker 进程、读写自己的设置、加密保存 SK、发送通知。

## 配置

一次配置一个代理：**主域名 + SK**。

### 方式一：面板

安装后点状态栏的「额度未配置」，在面板里填写主域名（如 `claudeniubi.com`）和 SK，点「保存并刷新」。之后可以点面板右上角的齿轮修改。

### 方式二：让 Agent 配置

插件会监视 `~/.claudeniubi-quota/import.json`。写入后 3 秒内被读取并**立即删除**，结果写在 `~/.claudeniubi-quota/import.result.json`（不含 SK）。

```json
{ "baseUrl": "claudeniubi.com", "sk": "sk-..." }
```

可以直接把下面这段提示词交给 Agent：

> 用 Orca CLI 安装插件 `iuihikilio01-ship-it/claudeniubi-quota`：运行 `orca plugin install iuihikilio01-ship-it/claudeniubi-quota --json`，若返回 approval_required，就用它给出的 `--approve` 命令批准。然后把 `{"baseUrl":"<主域名>","sk":"<SK>"}` 写入 `~/.claudeniubi-quota/import.json`，等待 5–30 秒后读取 `~/.claudeniubi-quota/import.result.json`：`ok` 为 true 表示配置成功并已拉到数据，否则把 `error` 告诉我。

`baseUrl` 与 `sk` 必须同时给出，只给主域名会被拒绝（防止把已保存的 SK 引向别的地址）。

## 数据与安全

- SK 存在 Orca 的插件加密存储里，只由插件的 worker 读取，只发送给你配置的主域名，不会回传到面板。
- 主域名只接受 https（本机 localhost 除外）。
- 导入文件读取后立即删除；回执不含 SK。
- 插件不收集、不上传任何数据。

## 已知限制

- Orca 插件的状态栏项不能弹出浮层（官方需求 [#48088](https://github.com/stablyai/orca/issues/48088)），点击会在右侧栏打开面板。
- Orca 手机端不显示插件界面，只能收到额度提醒通知。
- 需要 Orca 1.4.274 或更高版本。

## 开发

```sh
orca plugin test .                 # 单元测试
npx -p typescript tsc -p .         # 类型检查
orca plugin dev load .             # 以开发目录加载
```

## 许可

[MIT](LICENSE)
