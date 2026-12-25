# src/

> L2 | 父级: /CLAUDE.md
> 成员清单
> worker.ts: 唯一状态持有者与副作用边界；配置唯一写入者（主域名→settings，SK→加密 secrets，换域名即清空旧账号与提醒布防）；未配置时只发「额度未配置」；每 3 秒查 Agent 导入文件，读到即删、入库、拉一次 me、写不含 SK 的回执；轮询 me、按需 probe、select-slot 后再拉 me；seq 保证后发请求优先，generation 防止改设置后双轮询；越阈值时调 notifications.show（Orca 转发到已配对手机）；默认同步当前 Claude 主席位 5h/7d 到 Orca 左下角原生 Claude 用量栏（去重日志）
> native-claude-sync.ts: Orca 原生左下角 Claude 用量桥接器；按平台读取 agent-hooks/endpoint.env（Windows 为 endpoint.cmd），将当前挂载 Claude 席位 5h/7d 与未过期 resets_at 封装为 JSON 字符串 payload，经 node:http 2s 超时 POST 到本机 127.0.0.1 /statusline/claude（失败静默不影响插件主流程）
> quota.ts: 领域纯函数；三色阈值（<50 绿、50–79 橙、≥80 红）唯一来源；状态栏拆 8 项（w5h/w7d/fable/codex/agy/grok/traffic/tier）按各自占用着色，纯 Claude 账号自动隐藏后 4 项、只有排在最后的档位项可点；档位 tierOf：PRO→Pro、MAX 5x→Max、MAX 20x→Ultra（⚠ 接口 tierGroup 对 5x/20x 都是 max，须先看倍数），无挂载 Claude 时四合一显示 layers「四合一」；排序为 Claude 主席位置顶、已挂载在前、按 Claude→Codex→AGY→Grok 与最紧窗口降序；快照含 nodes（四合一流量池）、todayTokens、totalTokens 与 logs；nextAlerts 同时覆盖 4 家引擎与四合一流量池（首次观察只布防不提醒）
> protocol.ts: 面板↔worker 契约（panel-view.ts 与 worker.ts 共用），quota.snapshot / quota.probe / quota.selectSlot / quota.saveConfig 与 quota.changed 推送
> panel-view.ts: ui:"html" 面板入口；布局 头部（Claude 星芒标题图标、刷新/控制台/齿轮）→ 统计卡（今日/累计 Token）→ 四合一流量池卡（按需显示）→ 席位账号区（支持 Claude/Codex/AGY/Grok 多引擎徽章与自适应窗口列）→ 可拖分隔条 → 最近请求表；账号区高度存 localStorage；齿轮弹出配置浮层，未配置时同一表单铺在主区域；⚠ 表单只在首次出现时绘制、保存态与错误就地改元素，防止 worker 推送清空输入；重绘保留两个列表的滚动位置；⚠ 改用 HTML 面板是因为 components 的色调背景是半透明淡色、Progress 不能着色
> panel-style.ts: 面板样式表、三色色值 BAR_COLORS 与档位色 TIER_COLORS（徽章与日志账号色块共用），含四合一流量池卡与引擎配色；颜色取 --orca-* 主题变量；⚠ 滚动区 scrollbar-gutter: stable，出现滚动条不挤动布局
> http.ts: 基于 node:https 的 requestJson；⚠⚠ 不用全局 fetch，因 undici 连接超时固定 10 秒且含 DNS，本机 fake-ip DNS 未命中需 11 秒
> open-panel.ts: 借 CLI `orca plugin open` 打开面板（插件 API 无此能力）；自身 key 由 `orca plugin list` 按 id 后缀查得并缓存（开发 local.*、上架后 <owner>.*）；⚠⚠ Orca ≤1.4.278 的 worker 环境缺 APPDATA，spawn 前必须补回
> logs.ts: 最近请求与 Token 计数的领域纯函数：formatTokens（K/M/B/T）、modelOf（claude-opus-5-5→Opus 5.5，并识别 gpt/gemini/grok 家族色）、effortOf（低/中/高/极高，未知原样显示）、logTime、toLogs（倒序、最多 100 条）
> import.ts: Agent 导入协议纯函数；固定路径 ~/.claudeniubi-quota/import.json 与回执 import.result.json；⚠⚠ 必须同时给 baseUrl 与 sk，否则可借已存 SK 把请求引向任意地址；容忍 BOM
> config.ts: normalizeBaseUrl 纯函数，把用户输入规范化为源站；⚠⚠ 只收 https（localhost 例外），因 SK 随 Bearer 头发出
> node-shim.d.ts: node:os、node:path、node:http、node:https、node:child_process 与 process 的最小类型垫片，因 Orca 类型不含 @types/node
> quota.test.ts: 守护响应归一、主席位与实际路由、档位识别、三色阈值、重置时间格式、纯 Claude 与四合一状态栏拆项及长度上限、排序、四合一引擎与流量池提醒布防、未配置态、主域名规范化、Agent 导入文件、自身插件 key、CLI 路径与环境、日志行与 Token 单位、原生左下角 Claude 同步纯函数
> 法则: 成员完整·一行一文件·父级链接·技术词前置
> [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
