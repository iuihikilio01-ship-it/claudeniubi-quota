/**
 * [INPUT]: 依赖 orca/testing 的 test/assert，依赖 ./quota、./logs、./config、./import、./open-panel 的纯函数
 * [OUTPUT]: 无导出；由 `orca plugin test` 执行
 * [POS]: src 的逻辑守护：响应归一、主席位与实际路由、档位识别（20x = Ultra）、三色阈值、字符进度条、重置时间格式、
 *        状态栏拆项与未配置态、排序、阈值提醒、主域名规范化、Agent 导入文件、自身插件 key、CLI 路径与环境、日志行与 Token 单位
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { assert, test } from 'orca/testing'
import { importPaths, parseImport } from './import'
import { effortOf, formatTokens, logTime, modelOf, toLogs } from './logs'
import { cliCandidates, cliEnv, pickOwnKey } from './open-panel'
import {
  buildClaudeRateLimitsPayload,
  configDirCandidates,
  hookEndpointPath,
  parseHookEndpoint
} from './native-claude-sync'
import {
  currentSlot,
  formatReset,
  nextAlerts,
  pickMe,
  sortAccounts,
  staleItems,
  textBar,
  tierOf,
  toAccounts,
  toneFor,
  toSnapshot,
  toStatusItems,
  unconfiguredItems,
  type Me
} from './quota'
import { normalizeBaseUrl } from './config'

// 用本地时间构造，测试不受机器时区影响：2026-12-01 周二 16:47
const NOW = new Date(2026, 11, 1, 16, 47).getTime()
const at = (min: number) => new Date(NOW + min * 60_000).toISOString()

const me: Me = {
  effectiveSlotEmail: 'max@x.com',
  preferredSlotEmail: 'max@x.com',
  dailyUsedUsd: 132.7,
  total: 3,
  ready: 3,
  slots: [
    { email: 'pro@x.com', tierLabel: 'PRO', tierGroup: 'pro', status: 'healthy', status_text: '正常运行', util_5h: 13, util_7d: 28, has_fable_limit: false },
    {
      email: 'max@x.com',
      tierLabel: 'MAX 5x',
      tierGroup: 'max',
      status: 'healthy',
      status_text: '正常运行',
      util_5h: 30,
      util_7d: 55,
      util_fable_7d: 92,
      has_fable_limit: true,
      resets_5h_at: at(213),
      resets_7d_at: at((2 * 24 + 5) * 60 + 13)
    },
    { email: 'cool@x.com', tierLabel: 'MAX 20x', status: 'healthy', util_5h: 80, util_7d: 70, cooldown_seconds: 30, has_fable_limit: true, util_fable_7d: 10 }
  ]
}

test('probe 响应的 .me 与 me 响应归一为同一形状', () => {
  assert.equal(pickMe({ ok: true, slots: [], me }), me)
  assert.equal(pickMe(me), me)
})

test('状态栏账号取 effectiveSlot，而非第一个槽位', () => {
  assert.equal(currentSlot(me)?.email, 'max@x.com')
})

test('档位识别：PRO → Pro，MAX 5x → Max，MAX 20x → Ultra（即使 tierGroup 都是 max）', () => {
  const t = (slot: { tierGroup?: string; tierLabel?: string }) => {
    const r = tierOf(slot)
    return [r.kind, r.name, r.multiplier]
  }
  assert.deepEqual(t({ tierGroup: 'pro', tierLabel: 'PRO' }), ['pro', 'Pro', null])
  assert.deepEqual(t({ tierGroup: 'max', tierLabel: 'MAX 5x' }), ['max', 'Max', '5x'])
  // ⚠ 接口对 20x 的 tierGroup 也是 max，必须靠倍数判成 Ultra
  assert.deepEqual(t({ tierGroup: 'max', tierLabel: 'MAX 20x' }), ['ultra', 'Ultra', '20x'])
  assert.deepEqual(t({ tierLabel: 'ULTRA' }), ['ultra', 'Ultra', null])
  assert.deepEqual(t({ tierLabel: 'X' }), ['other', 'X', null])
})

test('三色阈值：<50 绿，50–79 橙，≥80 红', () => {
  assert.deepEqual([toneFor(49), toneFor(50), toneFor(79), toneFor(80), toneFor(null)], ['success', 'warning', 'warning', 'danger', 'neutral'])
})

test('字符进度条 5 格，四舍五入并夹在 0–5 格', () => {
  assert.deepEqual([textBar(0), textBar(10), textBar(55), textBar(100), textBar(130), textBar(null)], ['▱▱▱▱▱', '▰▱▱▱▱', '▰▰▰▱▱', '▰▰▰▰▰', '▰▰▰▰▰', '▱▱▱▱▱'])
})

test('重置时间：当天只写时刻，跨天带星期', () => {
  assert.equal(formatReset(at(213), NOW), '3h33m (20:20)')
  assert.equal(formatReset(at((2 * 24 + 5) * 60 + 13), NOW), '2天5h (周四 22:00)')
  assert.equal(formatReset(at(-1), NOW), '已到重置点')
  assert.equal(formatReset(null, NOW), '')
})

test('状态栏纯 Claude 账号：只显示 5h/7d/Fable/档位，四合一新项自动隐藏；Pro 隐藏 Fable', () => {
  const items = toStatusItems(me, NOW)
  assert.equal(items.length, 8)
  assert.deepEqual(
    items.filter((i) => i.visible).map((i) => [i.id, i.text, i.tone]),
    [
      ['w5h', '5h ▰▰▱▱▱ 30%', 'success'],
      ['w7d', '7d ▰▰▰▱▱ 55%', 'warning'],
      ['fable', 'Fable ▰▰▰▰▰ 92%', 'danger'],
      ['tier', 'Max', 'accent']
    ]
  )
  assert.deepEqual(
    items.filter((i) => !i.visible).map((i) => i.id),
    ['codex', 'agy', 'grok', 'traffic']
  )
  // 档位项靠图标区分三档：Pro 星、Max 闪电、Ultra 火箭；Pro 用中性色
  const byId = (list: typeof items, id: string) => list.find((i) => i.id === id)!
  assert.equal(byId(items, 'tier').icon, 'zap')
  const tierItem = (email: string) => byId(toStatusItems({ ...me, effectiveSlotEmail: email }, NOW), 'tier')
  assert.deepEqual([tierItem('pro@x.com').text, tierItem('pro@x.com').icon, tierItem('pro@x.com').tone], ['Pro', 'star', 'neutral'])
  assert.deepEqual([tierItem('cool@x.com').text, tierItem('cool@x.com').icon, tierItem('cool@x.com').tone], ['Ultra', 'rocket', 'accent'])
  assert.ok(byId(items, 'w5h').tooltip.includes('3h33m (20:20)'))
  // 进度项不可点，提示里不能诱导点击；只有档位项是入口
  assert.deepEqual(items.filter((i) => i.tooltip.includes('点击')).map((i) => i.id), ['tier'])
  const pro = toStatusItems({ ...me, effectiveSlotEmail: 'pro@x.com' }, NOW)
  assert.deepEqual(
    pro.filter((i) => i.visible).map((i) => [i.id, i.text]),
    [
      ['w5h', '5h ▰▱▱▱▱ 13%'],
      ['w7d', '7d ▰▱▱▱▱ 28%'],
      ['tier', 'Pro']
    ]
  )
  // Orca 源码限制 text ≤64、tooltip ≤256
  assert.ok(items.every((i) => i.text.length <= 64 && i.tooltip.length <= 256))
})

test('主席位与实际路由分离时两者各自标记', () => {
  const split = toAccounts({ ...me, preferredSlotEmail: 'pro@x.com' }, NOW)
  assert.deepEqual(split.map((a) => [a.email, a.primary, a.inUse]), [
    ['pro@x.com', true, false],
    ['max@x.com', false, true],
    ['cool@x.com', false, false]
  ])
})

test('排序：主席位默认置顶，其余按最紧的窗口降序', () => {
  const list = toAccounts(me, NOW)
  assert.deepEqual(sortAccounts(list).map((a) => a.email), ['max@x.com', 'cool@x.com', 'pro@x.com'])
  // 比的是各自三个窗口里的最大值：a 的 7d 70 > b 的 5h 60，所以 a 在前，尽管 b 的 5h 更高
  const slots = [{ email: 'p', util_5h: 0, util_7d: 0 }, { email: 'b', util_5h: 60, util_7d: 5 }, { email: 'a', util_5h: 10, util_7d: 70 }]
  const three = toAccounts({ slots, preferredSlotEmail: 'p', effectiveSlotEmail: 'p' }, NOW)
  assert.deepEqual(sortAccounts(three).map((x) => x.email), ['p', 'a', 'b'])
  // 主席位即使最空闲也置顶
  const seat = toAccounts({ ...me, preferredSlotEmail: 'pro@x.com' }, NOW)
  assert.equal(sortAccounts(seat)[0].email, 'pro@x.com')
  const cool = list.find((a) => a.email === 'cool@x.com')
  assert.deepEqual([cool?.status, cool?.statusTone], ['冷却中', 'warning'])
  const banned = toAccounts({ slots: [{ email: 'b', is_banned: true }] }, NOW)[0]
  assert.deepEqual([banned.status, banned.selectable], ['已封禁', false])
})

test('提醒：首次观察只布防；进入红区提醒一次；回落绿区再提醒并重新布防', () => {
  const withFable = (p: number): Me => ({ ...me, slots: me.slots?.map((s) => (s.email === 'max@x.com' ? { ...s, util_fable_7d: p } : s)) })
  const first = nextAlerts({}, withFable(92), NOW)
  assert.equal(first.alerts.length, 0)
  const again = nextAlerts(first.state, withFable(95), NOW)
  assert.equal(again.alerts.length, 0)
  const low = nextAlerts({}, withFable(60), NOW)
  const up = nextAlerts(low.state, withFable(85), NOW)
  assert.deepEqual(up.alerts.map((a) => a.title), ['Fable 额度已用 85%'])
  const mid = nextAlerts(up.state, withFable(60), NOW)
  assert.equal(mid.alerts.length, 0)
  const reset = nextAlerts(mid.state, withFable(3), NOW)
  assert.deepEqual(reset.alerts.map((a) => a.title), ['Fable 额度已恢复'])
})

test('快照在无数据时给出空列表与 null 汇总', () => {
  const s = toSnapshot(
    null,
    { updatedAt: null, refreshing: true, switching: null, error: null, configured: false, baseUrl: '', hasSk: false },
    NOW
  )
  assert.deepEqual([s.accounts, s.dailyUsedUsd, s.total, s.ready, s.configured], [[], null, null, null, false])
})

test('未配置时只留档位项作为入口，进度项全部隐藏', () => {
  const items = unconfiguredItems()
  assert.deepEqual(items.filter((i) => i.visible).map((i) => [i.id, i.text]), [['tier', '额度未配置']])
})

test('主域名规范化：补 https、去路径、只收 https（localhost 例外）', () => {
  const url = (s: string) => {
    const r = normalizeBaseUrl(s)
    return r.ok ? r.url : `ERR:${r.error}`
  }
  assert.equal(url('example.com'), 'https://example.com')
  assert.equal(url(' https://example.com/api/user/me '), 'https://example.com')
  assert.equal(url('https://a.example.com:8443/'), 'https://a.example.com:8443')
  assert.equal(url('http://localhost:3000'), 'http://localhost:3000')
  // ⚠⚠ SK 走 Bearer 头，明文 http 会泄露
  assert.ok(url('http://example.com').startsWith('ERR:'))
  assert.ok(url('').startsWith('ERR:'))
  assert.ok(url('not a url').startsWith('ERR:'))
  assert.ok(url('intranet').startsWith('ERR:'))
})

test('失败时保留上次数据，只把档位项降级为警示', () => {
  const last = toStatusItems(me, NOW)
  const stale = staleItems(last, 'HTTP 502')
  assert.deepEqual(stale.map((i) => i.text), last.map((i) => i.text))
  const byId = (id: string) => stale.find((i) => i.id === id)
  assert.equal(byId('tier')?.tone, 'warning')
  assert.equal(byId('fable')?.tone, 'danger')
  assert.deepEqual(staleItems(null, 'x').map((i) => i.text), ['额度离线'])
})

test('Orca CLI 路径：环境变量优先，其次由 Orca.exe 位置推导', () => {
  assert.deepEqual(cliCandidates({ ORCA_CLI_COMMAND: 'C:\\o\\orca.exe' }, 'C:\\node.exe'), ['C:\\o\\orca.exe'])
  assert.equal(cliCandidates({}, 'F:\\Apps\\Orca\\Orca.exe').length, 1)
  assert.deepEqual(cliCandidates({}, 'C:\\node.exe'), [])
})

test('CLI 环境：worker 缺 APPDATA 时按 home 补回，已有则不动', () => {
  assert.ok(cliEnv({}, 'C:\\Users\\u').APPDATA?.endsWith('Roaming'))
  assert.equal(cliEnv({ APPDATA: 'D:\\x' }, 'C:\\Users\\u').APPDATA, 'D:\\x')
})

test('导入文件：主域名与 SK 必须同时给出，主域名按同一规则规范化', () => {
  assert.deepEqual(parseImport('{"baseUrl":"example.com","sk":" sk-1 "}'), { ok: true, baseUrl: 'https://example.com', sk: 'sk-1' })
  // Windows 记事本 / PowerShell 5 写出的 BOM
  assert.equal(parseImport(String.fromCharCode(0xfeff) + '{"baseUrl":"example.com","sk":"sk-1"}').ok, true)
  // ⚠⚠ 只给主域名会沿用已存 SK，等于把 SK 引向任意地址，必须拒绝
  assert.equal(parseImport('{"baseUrl":"evil.example"}').ok, false)
  assert.equal(parseImport('{"baseUrl":"example.com","sk":"  "}').ok, false)
  assert.equal(parseImport('{"baseUrl":"http://example.com","sk":"sk-1"}').ok, false)
  assert.equal(parseImport('not json').ok, false)
  assert.ok(importPaths('/home/u').file.endsWith('.claudeniubi-quota/import.json') || importPaths('/home/u').file.endsWith('.claudeniubi-quota\\import.json'))
})

test('自身插件 key：按 id 后缀匹配，优先正在运行的那份', () => {
  const list = (plugins: unknown[]) => ({ ok: true, result: { plugins } })
  assert.equal(pickOwnKey(list([{ pluginKey: 'local.claudeniubi-quota', status: 'running' }]), 'claudeniubi-quota'), 'local.claudeniubi-quota')
  assert.equal(
    pickOwnKey(list([{ pluginKey: 'local.claudeniubi-quota', status: 'idle' }, { pluginKey: 'acme.claudeniubi-quota', status: 'running' }]), 'claudeniubi-quota'),
    'acme.claudeniubi-quota'
  )
  // 不能把 id 相似的别人插件当成自己
  assert.equal(pickOwnKey(list([{ pluginKey: 'acme.my-claudeniubi-quota', status: 'running' }]), 'claudeniubi-quota'), null)
  assert.equal(pickOwnKey(null, 'claudeniubi-quota'), null)
})

test('Token 用英文单位 K / M / B / T，保留 3–4 位有效数字', () => {
  assert.deepEqual(
    [formatTokens(174_179_562), formatTokens(14_052_503_991), formatTokens(1_500), formatTokens(999), formatTokens(2.5e12), formatTokens(null)],
    ['174.2M', '14.05B', '1.5K', '999', '2.5T', '—']
  )
})

test('日志：模型简称、思考强度分级、未知取值原样显示', () => {
  assert.deepEqual(modelOf('claude-opus-5-5'), { family: 'opus', name: 'Opus 5.5' })
  assert.deepEqual(modelOf('claude-fable-5-2'), { family: 'fable', name: 'Fable 5.2' })
  assert.deepEqual(modelOf('gpt-x'), { family: '', name: 'gpt-x' })
  assert.deepEqual([effortOf('高 (High)').level, effortOf('高 (High)').label], ['high', '高'])
  assert.deepEqual([effortOf('低 (Low)').level, effortOf('中 (Medium)').level, effortOf('极高 (Max)').level], ['low', 'mid', 'max'])
  // 没见过的取值不猜，原样显示
  assert.deepEqual([effortOf('超强').level, effortOf('超强').label], ['other', '超强'])
})

test('日志：当天只写时刻，跨天带日期；按时间倒序；非 2xx 标失败', () => {
  assert.equal(logTime(new Date(2026, 11, 1, 9, 5, 7).getTime(), NOW), '09:05:07')
  assert.equal(logTime(new Date(2026, 10, 30, 23, 59, 0).getTime(), NOW), '11-30 23:59')
  const logs = toLogs([
    { epoch_ms: 1, model: 'claude-opus-5-5', status_code: 200, cost_usd: 0.1, cache_hit_pct: 99.5 },
    { epoch_ms: 3, model: 'claude-opus-5-5', status_code: 529 },
    { created_at: 2, model: 'claude-opus-5-5' }
  ])
  assert.deepEqual(logs.map((l) => l.at), [2000, 3, 1])
  assert.deepEqual(logs.map((l) => l.ok), [true, false, true])
  assert.equal(toLogs(Array.from({ length: 150 }, (_, i) => ({ epoch_ms: i }))).length, 100)
  assert.deepEqual(toLogs('not an array'), [])
})

test('快照带上今日 / 累计 Token 与日志', () => {
  const s = toSnapshot(
    { ...me, totalTokens: 14_052_503_991, publicPoolBoard: { dailyAccountStars: { myTodayTokens: 174_179_562 } }, recentLogs: [{ epoch_ms: 5, model: 'claude-opus-5-5' }] },
    { updatedAt: NOW, refreshing: false, switching: null, error: null, configured: true, baseUrl: 'https://x.example', hasSk: true },
    NOW
  )
  assert.deepEqual([s.todayTokens, s.totalTokens, s.logs.length, s.nodes.length], [174_179_562, 14_052_503_991, 1, 0])
})

test('四合一托管节点：状态栏同时展示 Claude + Codex + AGY + Grok + 50G 流量池，且符合长度上限', () => {
  const quadMe: Me = {
    effectiveSlotEmail: 'claude-seat-1',
    preferredSlotEmail: 'claude-seat-1',
    total: 4,
    ready: 4,
    nodes: [
      {
        nodeId: 'node_1',
        status: 'ACTIVE',
        egressIpMasked: '73.15.*.*',
        trafficUsedGb: 12.34,
        trafficQuotaGb: 50,
        trafficPct: 24.7,
        expiresAt: NOW + 28 * 86_400_000,
        breakdown: { claudeBytes: 8 * 1073741824, codexBytes: 2 * 1073741824, agyBytes: 1500 * 1048576, grokBytes: 300 * 1048576, tunnelBytes: 50 * 1048576 }
      }
    ],
    slots: [
      { email: 'claude-seat-1', provider: 'claude', tierLabel: 'PRO', tierGroup: 'pro', status: 'healthy', util_5h: 18, util_7d: 32, has_fable_limit: false, resets_5h_at: at(120) },
      { email: 'codex-seat-1', provider: 'codex', providerLabel: 'Codex', providerTier: 'plus', status: 'healthy', util_5h: 4, util_7d: 55, resets_5h_at: at(180), resets_7d_at: at(4000) },
      { email: 'agy-seat-1', provider: 'antigravity', providerLabel: 'Antigravity', providerTier: 'standard-tier', status: 'healthy', util_5h: 27, resets_5h_at: at(240), providerQuota: { usedPct: 27, geminiUsedPct: 27, thirdPartyUsedPct: 5 } },
      { email: 'grok-seat-1', provider: 'grok', providerLabel: 'Grok', providerTier: 'supergrok', status: 'healthy', util_7d: 82, resets_7d_at: at(5000), providerQuota: { usedPct: 82, modelsCount: 8, subscriptionTier: 'SuperGrok' } }
    ]
  }

  const items = toStatusItems(quadMe, NOW)
  assert.deepEqual(
    items.filter((i) => i.visible).map((i) => [i.id, i.text, i.tone]),
    [
      ['w5h', '5h ▰▱▱▱▱ 18%', 'success'],
      ['w7d', '7d ▰▰▱▱▱ 32%', 'success'],
      ['codex', 'Codex 55%', 'warning'],
      ['agy', 'AGY 27%', 'success'],
      ['grok', 'Grok 82%', 'danger'],
      ['traffic', '流量 12.3/50G', 'success'],
      ['tier', 'Pro', 'neutral']
    ]
  )
  assert.ok(items.every((i) => i.text.length <= 64 && i.tooltip.length <= 256))
  // 只有非 Claude 节点（Claude 尚未挂载）时，档位项显示「四合一」而不报「无账号」
  const noClaude: Me = {
    ...quadMe,
    slots: quadMe.slots?.map((s) => (s.provider === 'claude' ? { ...s, status: 'awaiting_oauth', state: 'EMPTY', util_5h: null, util_7d: null } : s))
  }
  const noClaudeItems = toStatusItems(noClaude, NOW)
  const tier = noClaudeItems.find((i) => i.id === 'tier')!
  assert.deepEqual([tier.text, tier.icon, tier.tone], ['四合一', 'layers', 'accent'])
  assert.equal(noClaudeItems.find((i) => i.id === 'w5h')?.visible, false)
  assert.equal(noClaudeItems.find((i) => i.id === 'codex')?.visible, true)

  // 面板快照正确透出 nodes 与 4 家席位（非 Claude 不可设主席位）
  const snap = toSnapshot(quadMe, { updatedAt: NOW, refreshing: false, switching: null, error: null, configured: true, baseUrl: 'https://claudeniubi.com', hasSk: true }, NOW)
  assert.equal(snap.nodes.length, 1)
  assert.equal(snap.nodes[0].trafficPct, 25)
  assert.equal(snap.nodes[0].breakdown.claude, '8G')
  assert.deepEqual(snap.accounts.map((a) => [a.provider, a.selectable]), [
    ['claude', true],
    ['codex', false],
    ['antigravity', false],
    ['grok', false]
  ])
})

test('四合一提醒：Codex/AGY/Grok 与流量池同样支持 80% 预警与 50% 恢复布防', () => {
  const makeQuad = (codexPct: number, trafficPct: number): Me => ({
    nodes: [{ nodeId: 'n1', status: 'ACTIVE', egressIpMasked: '73.15.*.*', trafficUsedGb: trafficPct / 2, trafficQuotaGb: 50, trafficPct }],
    slots: [{ email: 'codex-1', provider: 'codex', status: 'healthy', util_5h: codexPct, util_7d: 10 }]
  })
  const init = nextAlerts({}, makeQuad(40, 40), NOW)
  assert.equal(init.alerts.length, 0)
  const high = nextAlerts(init.state, makeQuad(85, 88), NOW)
  assert.deepEqual(high.alerts.map((a) => a.title), ['Codex 5h 额度已用 85%', '四合一流量已用 88%'])
  const recover = nextAlerts(high.state, makeQuad(10, 20), NOW)
  assert.deepEqual(recover.alerts.map((a) => a.title), ['Codex 5h 额度已恢复', '四合一流量已补充'])
})

test('日志模型家族：识别 gpt-5.4 / gemini / grok 配色', () => {
  assert.deepEqual(modelOf('gpt-5.4'), { family: 'codex', name: 'gpt-5.4' })
  assert.deepEqual(modelOf('gemini-2.5-pro'), { family: 'gemini', name: 'gemini-2.5-pro' })
  assert.deepEqual(modelOf('grok-4'), { family: 'grok', name: 'grok-4' })
})

test('原生左下角 Claude 同步：hookEndpointPath 支持 macOS / Windows / Linux 与环境变量覆盖', () => {
  assert.equal(
    hookEndpointPath('darwin', {}, '/Users/demo'),
    '/Users/demo/Library/Application Support/orca/agent-hooks/endpoint.env'
  )
  assert.equal(
    hookEndpointPath('win32', { APPDATA: 'C:\\Users\\demo\\AppData\\Roaming' }, 'C:\\Users\\demo'),
    'C:\\Users\\demo\\AppData\\Roaming/orca/agent-hooks/endpoint.cmd'.replace(/\//g, hookEndpointPath('win32', { APPDATA: 'X' }, 'Y').includes('\\') ? '\\' : '/')
  )
  assert.ok(hookEndpointPath('win32', {}, '/home/demo').endsWith('AppData/Roaming/orca/agent-hooks/endpoint.cmd') || hookEndpointPath('win32', {}, '/home/demo').endsWith('AppData\\Roaming\\orca\\agent-hooks\\endpoint.cmd'))
  assert.equal(
    hookEndpointPath('linux', {}, '/home/demo'),
    '/home/demo/.config/orca/agent-hooks/endpoint.env'
  )
  assert.equal(
    hookEndpointPath('linux', { XDG_CONFIG_HOME: '/tmp/xdg' }, '/home/demo'),
    '/tmp/xdg/orca/agent-hooks/endpoint.env'
  )
  assert.equal(
    hookEndpointPath('darwin', { ORCA_AGENT_HOOK_ENDPOINT: '/custom/endpoint.env' }, '/Users/demo'),
    '/custom/endpoint.env'
  )
})

test('原生左下角 Claude 同步：parseHookEndpoint 兼容 POSIX 与 Windows endpoint 文件', () => {
  assert.deepEqual(
    parseHookEndpoint('ORCA_AGENT_HOOK_PORT=50863\nORCA_AGENT_HOOK_TOKEN=abc-123\nORCA_AGENT_HOOK_ENV=production\nORCA_AGENT_HOOK_VERSION=2\n'),
    { port: 50863, token: 'abc-123', env: 'production', version: '2' }
  )
  assert.deepEqual(
    parseHookEndpoint('@echo off\r\nset ORCA_AGENT_HOOK_PORT=49152\r\nset ORCA_AGENT_HOOK_TOKEN=win-tok-9\r\n'),
    { port: 49152, token: 'win-tok-9', env: 'production', version: '1' }
  )
  assert.equal(parseHookEndpoint('ORCA_AGENT_HOOK_PORT=abc\nORCA_AGENT_HOOK_TOKEN=tok'), null)
  assert.equal(parseHookEndpoint('ORCA_AGENT_HOOK_PORT=70000\nORCA_AGENT_HOOK_TOKEN=tok'), null)
  assert.equal(parseHookEndpoint('ORCA_AGENT_HOOK_PORT=50863\n'), null)
})

test('原生左下角 Claude 同步：buildClaudeRateLimitsPayload 仅输出有效挂载 Claude 窗口并过滤过期重置时间', () => {
  const futureIso = at(120)
  const pastIso = at(-10)
  const sample: Me = {
    effectiveSlotEmail: 'c@x.com',
    slots: [
      {
        email: 'c@x.com',
        provider: 'claude',
        status: 'healthy',
        util_5h: 120,
        util_7d: -5,
        resets_5h_at: futureIso,
        resets_7d_at: pastIso
      }
    ]
  }
  const parsed = JSON.parse(buildClaudeRateLimitsPayload(sample, NOW)!)
  assert.deepEqual(parsed, {
    rate_limits: {
      five_hour: { used_percentage: 100, resets_at: Math.floor(Date.parse(futureIso) / 1000) },
      seven_day: { used_percentage: 0 }
    }
  })

  // 非 Claude 席位返回 null
  assert.equal(
    buildClaudeRateLimitsPayload({ slots: [{ email: 'cx', provider: 'codex', status: 'healthy', util_5h: 20, util_7d: 30 }] }, NOW),
    null
  )
  // EMPTY / awaiting_oauth Claude 席位返回 null
  assert.equal(
    buildClaudeRateLimitsPayload({ slots: [{ email: 'c2', provider: 'claude', status: 'awaiting_oauth', state: 'EMPTY', util_5h: 10 }] }, NOW),
    null
  )
  // 两个窗口均无数值时返回 null
  assert.equal(
    buildClaudeRateLimitsPayload({ slots: [{ email: 'c3', provider: 'claude', status: 'healthy', util_5h: null, util_7d: null }] }, NOW),
    null
  )
  // currentSlot 为 Codex/AGY，但 slots 同时含已挂载 Claude 时仍回退同步 Claude 席位
  const mixed: Me = {
    effectiveSlotEmail: 'codex-1',
    slots: [
      { email: 'codex-1', provider: 'codex', status: 'healthy', util_5h: 15, util_7d: 25 },
      { email: 'agy-1', provider: 'antigravity', status: 'healthy', util_5h: 35 },
      { email: 'claude-1', provider: 'claude', status: 'healthy', util_5h: 12.5, util_7d: 44, resets_5h_at: futureIso }
    ]
  }
  assert.deepEqual(JSON.parse(buildClaudeRateLimitsPayload(mixed, NOW)!), {
    rate_limits: {
      five_hour: { used_percentage: 12.5, resets_at: Math.floor(Date.parse(futureIso) / 1000) },
      seven_day: { used_percentage: 44 }
    }
  })
  // 只有非 Claude 席位时返回 null
  const nonClaudeOnly: Me = {
    effectiveSlotEmail: 'codex-1',
    slots: [
      { email: 'codex-1', provider: 'codex', status: 'healthy', util_5h: 15 },
      { email: 'agy-1', provider: 'antigravity', status: 'healthy', util_5h: 35 },
      { email: 'grok-1', provider: 'grok', status: 'healthy', util_7d: 5 }
    ]
  }
  assert.equal(buildClaudeRateLimitsPayload(nonClaudeOnly, NOW), null)
})

test('原生左下角 Claude 同步：configDirCandidates 去重并包含默认空串与 ~/.claude', () => {
  assert.deepEqual(configDirCandidates({}, '/Users/demo'), ['', '/Users/demo/.claude'])
  assert.deepEqual(configDirCandidates({ CLAUDE_CONFIG_DIR: '/Users/demo/.claude' }, '/Users/demo'), ['', '/Users/demo/.claude'])
  assert.deepEqual(configDirCandidates({ CLAUDE_CONFIG_DIR: ' /Users/demo/.qorz ' }, '/Users/demo'), ['', '/Users/demo/.qorz', '/Users/demo/.claude'])
})

