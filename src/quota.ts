/**
 * [INPUT]: 依赖 ./logs 的 toLogs；输入为代理网关 /api/user/me 或 /api/user/probe 的 JSON 响应体（qorz.cc / claudeniubi.com 四合一接口）
 * [OUTPUT]: 对外提供 pickMe、currentSlot、providerOf、tierOf、toneFor、textBar、formatReset、formatBytesCompact、
 *           toAccounts、toNodes、sortAccounts、toSnapshot、toStatusItems、unconfiguredItems、staleItems、nextAlerts 及其类型
 * [POS]: src 的领域层纯函数，把网关响应折叠成状态栏项（Claude + Codex + AGY + Grok + 四合一流量池）、面板快照与提醒；worker.ts 与 panel-view.ts 消费，quota.test.ts 守护
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */

import { toLogs, type LogView } from './logs'

export type ProviderKind = 'claude' | 'codex' | 'antigravity' | 'grok'

export type ProviderQuota = {
  usedPct?: number | null
  geminiUsedPct?: number | null
  thirdPartyUsedPct?: number | null
  modelsCount?: number
  planType?: string
  subscriptionTier?: string
  resetAtMs?: number
  status?: string
}

export type Slot = {
  email?: string
  provider?: string
  providerLabel?: string
  providerTier?: string
  providerQuota?: ProviderQuota | null
  nodeId?: string
  state?: string
  tierLabel?: string
  tierGroup?: string
  status?: string
  status_text?: string
  is_banned?: boolean
  cooldown_seconds?: number
  util_5h?: number | null
  util_7d?: number | null
  util_fable_7d?: number | null
  has_fable_limit?: boolean
  resets_5h_at?: string | null
  resets_7d_at?: string | null
  resets_fable_7d_at?: string | null
}

export type RawNode = {
  nodeId?: string
  status?: string
  ipMode?: string
  egressIpMasked?: string
  trafficQuotaBytes?: number
  trafficUsedBytes?: number
  trafficRemainingBytes?: number
  trafficQuotaGb?: number
  trafficUsedGb?: number
  trafficPct?: number
  expiresAt?: number
  breakdown?: {
    claudeBytes?: number
    codexBytes?: number
    agyBytes?: number
    grokBytes?: number
    tunnelBytes?: number
  }
}

export type Me = {
  slots?: Slot[]
  nodes?: RawNode[]
  effectiveSlot?: string
  effectiveSlotEmail?: string
  preferredSlot?: string
  preferredSlotEmail?: string
  dailyUsedUsd?: number
  total?: number
  ready?: number
  totalTokens?: number
  publicPoolBoard?: { dailyAccountStars?: { myTodayTokens?: number } }
  recentLogs?: unknown
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger'
export type ClaudeWindowKey = '5h' | '7d' | 'Fable'
export type WindowKey = ClaudeWindowKey | '模型配额' | 'Credits'
export const WINDOW_KEYS: readonly ClaudeWindowKey[] = ['5h', '7d', 'Fable']

export type WindowView = { key: WindowKey; pct: number | null; tone: Tone; reset: string }

export type TierKind = 'pro' | 'max' | 'ultra' | 'other'
/** name：展示名（Pro / Max / Ultra / Codex / AGY / Grok）；multiplier：倍数小字（5x / 20x），无则为 null */
export type Tier = { kind: TierKind; name: string; multiplier: string | null }

export type AccountView = {
  email: string
  provider: ProviderKind
  providerLabel: string
  tier: Tier
  status: string
  statusTone: Tone
  /** 主席位：用户在 select-slot 里选定的 preferredSlot（仅 Claude） */
  primary: boolean
  /** 网关此刻实际路由到的 effectiveSlot；主席位打满时会与 primary 分离 */
  inUse: boolean
  selectable: boolean
  /** 只含该引擎/档位真实存在的窗口 */
  windows: WindowView[]
  /** 补充摘要，例如 AGY 的 Gemini/3P 明细或 Grok 在线模型数 */
  subInfo: string
}

export type NodeView = {
  nodeId: string
  status: string
  egressIpMasked: string
  trafficUsedGb: number
  trafficQuotaGb: number
  trafficPct: number
  tone: Tone
  expiresText: string
  breakdown: {
    claude: string
    codex: string
    agy: string
    grok: string
    tunnel: string
  }
}

/** 面板快照：worker 持有、经 quota.snapshot / quota.changed 交给面板；必须是纯 JSON */
export type Snapshot = {
  accounts: AccountView[]
  nodes: NodeView[]
  dailyUsedUsd: number | null
  total: number | null
  ready: number | null
  updatedAt: number | null
  refreshing: boolean
  /** 正在切换为主席位的账号邮箱；切换期间面板禁用其它「设主席位」按钮 */
  switching: string | null
  error: string | null
  /** 主域名与 SK 都已配置；否则面板显示配置表单、状态栏显示「未配置」 */
  configured: boolean
  /** 已规范化的主域名（源站），未配置时为空串；同时是「控制台」打开的地址 */
  baseUrl: string
  /** ⚠⚠ 只告诉面板「SK 是否已存」，SK 本身永不出 worker */
  hasSk: boolean
  /** 今日 token：publicPoolBoard.dailyAccountStars.myTodayTokens */
  todayTokens: number | null
  /** 累计 token：totalTokens */
  totalTokens: number | null
  /** 最近请求，新到旧，最多 MAX_LOGS 条 */
  logs: LogView[]
}

export type StatusItemId = 'w5h' | 'w7d' | 'fable' | 'codex' | 'agy' | 'grok' | 'traffic' | 'tier'
export type StatusItem = {
  id: StatusItemId
  text: string
  /** 进度项用三色 Tone；档位项额外可用 accent 区分 Max/Ultra/四合一（绿黄红已被额度占用，档位不能借用） */
  tone: Tone | 'accent'
  tooltip: string
  icon?: 'gauge' | 'warning' | 'refresh' | 'star' | 'zap' | 'rocket' | 'bot' | 'globe' | 'activity' | 'cloud' | 'layers'
  visible: boolean
}

// ⚠⚠ 三色阈值是状态栏、面板进度条与提醒的唯一来源：<50 绿、50–79 橙(warning)、≥80 红
export const WARN_PCT = 50
export const DANGER_PCT = 80
const BAR_CELLS = 5
// Orca 源码限制：状态栏 text ≤64 字符、tooltip ≤256 字符，超出会被拒
const TOOLTIP_MAX = 256

const ITEM_OF: Record<ClaudeWindowKey, StatusItemId> = { '5h': 'w5h', '7d': 'w7d', Fable: 'fable' }
const PROVIDER_LABEL: Record<ProviderKind, string> = {
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'Antigravity',
  grok: 'Grok'
}
const PROVIDER_ORDER: Record<ProviderKind, number> = { claude: 0, codex: 1, antigravity: 2, grok: 3 }

// ⚠ probe 响应把用户对象包在 .me 里，me 响应直接就是用户对象；两条路径必须汇成同一形状
export function pickMe(body: unknown): Me {
  const root = (body ?? {}) as { me?: Me } & Me
  return root.me && typeof root.me === 'object' ? root.me : root
}

export function providerOf(slot: Pick<Slot, 'provider'> | undefined): ProviderKind {
  const p = String(slot?.provider ?? 'claude').toLowerCase().trim()
  if (p === 'codex' || p === 'openai') return 'codex'
  if (p === 'antigravity' || p === 'agy') return 'antigravity'
  if (p === 'grok' || p === 'xai') return 'grok'
  return 'claude'
}

function isMounted(slot: Slot | undefined): boolean {
  if (!slot) return false
  return slot.status !== 'awaiting_oauth' && slot.state !== 'EMPTY'
}

function findSlot(me: Me, key: string | undefined): Slot | undefined {
  return key ? (me.slots ?? []).find((s) => s.email === key) : undefined
}

// 「当前账号」优先取 Claude 路由结果 effectiveSlot（兼容旧版与纯 Claude 客户），不让非 Claude 席位误占 Claude 进度项
export function currentSlot(me: Me): Slot | undefined {
  const eff = findSlot(me, me.effectiveSlotEmail ?? me.effectiveSlot)
  if (eff && providerOf(eff) === 'claude' && isMounted(eff)) return eff
  const claudeMounted = (me.slots ?? []).find((s) => providerOf(s) === 'claude' && isMounted(s))
  if (claudeMounted) return claudeMounted
  return eff && isMounted(eff) ? eff : (me.slots ?? []).find((s) => providerOf(s) === 'claude') ?? me.slots?.[0]
}

function primarySlot(me: Me): Slot | undefined {
  const pref = findSlot(me, me.preferredSlotEmail ?? me.preferredSlot)
  if (pref && providerOf(pref) === 'claude') return pref
  const cur = currentSlot(me)
  return cur && providerOf(cur) === 'claude' ? cur : undefined
}

function activeProviderSlot(me: Me, prov: ProviderKind): Slot | undefined {
  const list = (me.slots ?? []).filter((s) => providerOf(s) === prov && isMounted(s))
  return list.find((s) => s.status === 'healthy') ?? list[0]
}

// 档位三类：PRO → Pro；MAX 5x → Max；MAX 20x → Ultra（用户口径，2026-12-01 确认）。
// ⚠ 接口的 tierGroup 对 5x 与 20x 都是 "max"，所以必须先看 tierLabel 里的倍数，再看 tierGroup
export function tierOf(slot: Pick<Slot, 'tierGroup' | 'tierLabel' | 'provider' | 'providerTier'>): Tier {
  const prov = providerOf(slot)
  if (prov !== 'claude') {
    const rawTier = String(slot.providerTier || slot.tierLabel || PROVIDER_LABEL[prov]).trim()
    return { kind: 'other', name: rawTier || PROVIDER_LABEL[prov], multiplier: null }
  }
  const label = slot.tierLabel ?? ''
  const n = /(\d+)\s*x/i.exec(label)?.[1]
  const multiplier = n ? `${n}x` : null
  const raw = `${slot.tierGroup ?? ''} ${label}`
  if (/ultra/i.test(raw) || n === '20') return { kind: 'ultra', name: 'Ultra', multiplier }
  if (/max/i.test(raw)) return { kind: 'max', name: 'Max', multiplier }
  if (/pro/i.test(raw)) return { kind: 'pro', name: 'Pro', multiplier: null }
  return { kind: 'other', name: label || '未知档位', multiplier }
}

const TIER_ICON: Record<TierKind, StatusItem['icon']> = { pro: 'star', max: 'zap', ultra: 'rocket', other: 'gauge' }

export function toneFor(pct: number | null): Tone {
  if (pct === null) return 'neutral'
  return pct >= DANGER_PCT ? 'danger' : pct >= WARN_PCT ? 'warning' : 'success'
}

// 状态栏只能放文字，进度条用字符拼；每格 20%，四舍五入
export function textBar(pct: number | null): string {
  const filled = pct === null ? 0 : Math.min(BAR_CELLS, Math.max(0, Math.round((pct / 100) * BAR_CELLS)))
  return '▰'.repeat(filled) + '▱'.repeat(BAR_CELLS - filled)
}

function num(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// 「剩余时长 (重置时刻)」：当天只写时刻，跨天带星期，如 3h33m (20:20)、2天5h (周四 22:00)
// ⚠ 用本机时区：重置时刻是给人看的挂钟时间
export function formatReset(iso: string | null | undefined, now: number): string {
  if (!iso) return ''
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const ms = at - now
  if (ms <= 0) return '已到重置点'
  const total = Math.round(ms / 60_000)
  const d = Math.floor(total / 1440)
  const h = Math.floor((total % 1440) / 60)
  const m = total % 60
  const left = d > 0 ? `${d}天${h}h` : h > 0 ? `${h}h${m}m` : `${m}m`
  const date = new Date(at)
  const sameDay = date.toDateString() === new Date(now).toDateString()
  return `${left} (${sameDay ? '' : `${WEEKDAYS[date.getDay()]} `}${hhmm(date)})`
}

export function formatBytesCompact(bytes: number | null | undefined): string {
  const n = Math.max(0, Number(bytes ?? 0))
  if (!Number.isFinite(n) || n === 0) return '0B'
  if (n >= 1073741824) {
    const g = n / 1073741824
    return `${Number(g.toFixed(g >= 10 ? 1 : 2))}G`
  }
  if (n >= 1048576) {
    const m = n / 1048576
    return `${Number(m.toFixed(m >= 100 ? 0 : 1))}M`
  }
  if (n >= 1024) return `${Math.round(n / 1024)}K`
  return `${Math.round(n)}B`
}

function formatGbShort(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0) return '0'
  return String(Number(gb.toFixed(gb >= 10 ? 1 : 2)))
}

function windowsOf(slot: Slot, now: number): WindowView[] {
  const prov = providerOf(slot)
  const win = (key: WindowKey, v: number | null | undefined, at: string | null | undefined): WindowView => {
    const pct = num(v)
    return { key, pct, tone: toneFor(pct), reset: formatReset(at, now) }
  }
  if (!isMounted(slot)) return []
  if (prov === 'codex') {
    return [win('5h', slot.util_5h, slot.resets_5h_at), win('7d', slot.util_7d, slot.resets_7d_at)]
  }
  if (prov === 'antigravity') {
    const used = num(slot.util_5h) ?? num(slot.providerQuota?.usedPct)
    return [win('模型配额', used, slot.resets_5h_at)]
  }
  if (prov === 'grok') {
    const used = num(slot.util_7d) ?? num(slot.providerQuota?.usedPct)
    return used !== null ? [win('Credits', used, slot.resets_7d_at)] : []
  }
  const list: WindowView[] = [win('5h', slot.util_5h, slot.resets_5h_at), win('7d', slot.util_7d, slot.resets_7d_at)]
  // Fable 只对有独立限额的档位有意义，PRO 档的 util_fable_7d 恒为 null
  if (slot.has_fable_limit === true) list.push(win('Fable', slot.util_fable_7d, slot.resets_fable_7d_at))
  return list
}

function subInfoOf(slot: Slot): string {
  const prov = providerOf(slot)
  const pq = slot.providerQuota
  if (!isMounted(slot) || !pq) return ''
  if (prov === 'antigravity') {
    const parts: string[] = []
    if (typeof pq.geminiUsedPct === 'number') parts.push(`Gemini ${Math.round(pq.geminiUsedPct)}%`)
    if (typeof pq.thirdPartyUsedPct === 'number') parts.push(`3P ${Math.round(pq.thirdPartyUsedPct)}%`)
    if (parts.length > 0) return parts.join(' · ')
    if (typeof pq.modelsCount === 'number' && pq.modelsCount > 0) return `${pq.modelsCount} 个模型可用`
  }
  if (prov === 'grok') {
    const parts: string[] = []
    if (pq.subscriptionTier) parts.push(pq.subscriptionTier)
    if (typeof pq.modelsCount === 'number' && pq.modelsCount > 0) parts.push(`${pq.modelsCount} 个模型在线`)
    return parts.join(' · ')
  }
  if (prov === 'codex' && pq.planType) return `套餐 ${pq.planType}`
  return ''
}

function statusOf(slot: Slot): { status: string; statusTone: Tone } {
  if (slot.is_banned) return { status: '已封禁', statusTone: 'danger' }
  if (!isMounted(slot)) return { status: slot.status_text || '待挂载账号', statusTone: 'neutral' }
  if ((slot.cooldown_seconds ?? 0) > 0) return { status: '冷却中', statusTone: 'warning' }
  return { status: slot.status_text || slot.status || '未知', statusTone: slot.status === 'healthy' ? 'success' : 'warning' }
}

export function toAccounts(me: Me, now: number): AccountView[] {
  const primary = primarySlot(me)
  const inUse = currentSlot(me)
  return (me.slots ?? []).map((slot) => {
    const provider = providerOf(slot)
    return {
      email: slot.email ?? '未知账号',
      provider,
      providerLabel: slot.providerLabel || PROVIDER_LABEL[provider],
      tier: tierOf(slot),
      ...statusOf(slot),
      primary: provider === 'claude' && slot === primary,
      inUse: provider === 'claude' && slot === inUse,
      selectable: provider === 'claude' && !slot.is_banned && isMounted(slot),
      windows: windowsOf(slot, now),
      subInfo: subInfoOf(slot)
    }
  })
}

export function toNodes(me: Me, now: number): NodeView[] {
  if (!Array.isArray(me.nodes)) return []
  return me.nodes
    .filter((n) => n && typeof n === 'object')
    .map((n) => {
      const quotaGb = finite(n.trafficQuotaGb) ?? (finite(n.trafficQuotaBytes) ? Number(((n.trafficQuotaBytes ?? 0) / 1073741824).toFixed(2)) : 0)
      const usedGb = finite(n.trafficUsedGb) ?? (finite(n.trafficUsedBytes) ? Number(((n.trafficUsedBytes ?? 0) / 1073741824).toFixed(3)) : 0)
      const pct = finite(n.trafficPct) ?? (quotaGb > 0 ? Math.min(100, Number(((usedGb / quotaGb) * 100).toFixed(1))) : 0)
      const exp = finite(n.expiresAt) ?? 0
      const remainDays = exp > 0 ? Math.ceil((exp - now) / 86_400_000) : null
      const expiresText = remainDays === null ? '' : remainDays <= 0 ? '已到期' : `剩 ${remainDays} 天`
      const bd = n.breakdown ?? {}
      return {
        nodeId: String(n.nodeId ?? ''),
        status: String(n.status ?? 'ACTIVE'),
        egressIpMasked: String(n.egressIpMasked ?? '独享美宅'),
        trafficUsedGb: usedGb,
        trafficQuotaGb: quotaGb,
        trafficPct: Math.min(100, Math.max(0, Math.round(pct))),
        tone: n.status === 'QUOTA_EXHAUSTED' ? 'danger' : toneFor(Math.round(pct)),
        expiresText,
        breakdown: {
          claude: formatBytesCompact(bd.claudeBytes),
          codex: formatBytesCompact(bd.codexBytes),
          agy: formatBytesCompact(bd.agyBytes),
          grok: formatBytesCompact(bd.grokBytes),
          tunnel: formatBytesCompact(bd.tunnelBytes)
        }
      }
    })
}

// 排序：Claude 主席位永远置顶；已挂载席位排在待挂载前；同引擎内按最紧窗口降序；跨引擎按 Claude → Codex → AGY → Grok
export function sortAccounts(accounts: readonly AccountView[]): AccountView[] {
  const worst = (a: AccountView) => Math.max(-1, ...a.windows.map((w) => w.pct ?? -1))
  const emptyRank = (a: AccountView) => (a.status === '待挂载账号' ? 1 : 0)
  return [...accounts].sort(
    (a, b) =>
      Number(b.primary) - Number(a.primary) ||
      emptyRank(a) - emptyRank(b) ||
      PROVIDER_ORDER[a.provider] - PROVIDER_ORDER[b.provider] ||
      worst(b) - worst(a)
  )
}

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function toSnapshot(
  me: Me | null,
  state: Pick<Snapshot, 'updatedAt' | 'refreshing' | 'switching' | 'error' | 'configured' | 'baseUrl' | 'hasSk'>,
  now: number
): Snapshot {
  return {
    accounts: me ? toAccounts(me, now) : [],
    nodes: me ? toNodes(me, now) : [],
    dailyUsedUsd: typeof me?.dailyUsedUsd === 'number' ? me.dailyUsedUsd : null,
    total: me?.total ?? null,
    ready: me?.ready ?? null,
    todayTokens: finite(me?.publicPoolBoard?.dailyAccountStars?.myTodayTokens),
    totalTokens: finite(me?.totalTokens),
    logs: me ? toLogs(me.recentLogs) : [],
    ...state
  }
}

function clip(s: string): string {
  return s.length <= TOOLTIP_MAX ? s : `${s.slice(0, TOOLTIP_MAX - 1)}…`
}

const CLICK_HINT = '点击查看全部账号'
const HIDDEN_IDS: readonly StatusItemId[] = ['w5h', 'w7d', 'fable', 'codex', 'agy', 'grok', 'traffic']

function hiddenItem(id: StatusItemId): StatusItem {
  return { id, text: '', tone: 'neutral', tooltip: '', visible: false }
}

// 未配置主域名或 SK：只留档位项作为入口，其余全部隐藏，点开面板即是配置表单
export function unconfiguredItems(): StatusItem[] {
  return [
    ...HIDDEN_IDS.map(hiddenItem),
    { id: 'tier', text: '额度未配置', tone: 'warning', icon: 'warning', tooltip: '点击配置代理主域名和 SK', visible: true }
  ]
}

function codexStatusItem(slot: Slot | undefined, now: number): StatusItem {
  if (!slot) return hiddenItem('codex')
  const ws = windowsOf(slot, now)
  const w5 = ws.find((w) => w.key === '5h')
  const w7 = ws.find((w) => w.key === '7d')
  const pcts = [w5?.pct, w7?.pct].filter((x): x is number => x !== null && x !== undefined)
  const worst = pcts.length > 0 ? Math.max(...pcts) : null
  const parts: string[] = []
  if (w5 && w5.pct !== null) parts.push(`5h ${w5.pct}%${w5.reset ? ` (${w5.reset})` : ''}`)
  if (w7 && w7.pct !== null) parts.push(`7d ${w7.pct}%${w7.reset ? ` (${w7.reset})` : ''}`)
  return {
    id: 'codex',
    text: worst === null ? 'Codex 在线' : `Codex ${worst}%`,
    tone: slot.is_banned ? 'danger' : worst === null ? 'success' : toneFor(worst),
    icon: slot.is_banned ? 'warning' : 'bot',
    tooltip: clip(`GPT / Codex · ${parts.length ? parts.join(' · ') : statusOf(slot).status}`),
    visible: true
  }
}

function agyStatusItem(slot: Slot | undefined, now: number): StatusItem {
  if (!slot) return hiddenItem('agy')
  const ws = windowsOf(slot, now)
  const w = ws[0]
  const pct = w?.pct ?? null
  const sub = subInfoOf(slot)
  return {
    id: 'agy',
    text: pct === null ? 'AGY 在线' : `AGY ${pct}%`,
    tone: slot.is_banned ? 'danger' : pct === null ? 'success' : toneFor(pct),
    icon: slot.is_banned ? 'warning' : 'globe',
    tooltip: clip(`Antigravity 反重力 · 配额已用 ${pct ?? '—'}%${sub ? ` (${sub})` : ''}${w?.reset ? ` · ${w.reset} 后重置` : ''}`),
    visible: true
  }
}

function grokStatusItem(slot: Slot | undefined, now: number): StatusItem {
  if (!slot) return hiddenItem('grok')
  const ws = windowsOf(slot, now)
  const w = ws[0]
  const pct = w?.pct ?? null
  const sub = subInfoOf(slot)
  return {
    id: 'grok',
    text: pct === null ? 'Grok 在线' : `Grok ${pct}%`,
    tone: slot.is_banned ? 'danger' : pct === null ? 'success' : toneFor(pct),
    icon: slot.is_banned ? 'warning' : 'activity',
    tooltip: clip(`Grok (xAI) · ${pct !== null ? `Credits ${pct}%` : '在线'}${sub ? ` · ${sub}` : ''}${w?.reset ? ` · ${w.reset} 后重置` : ''}`),
    visible: true
  }
}

function trafficStatusItem(nodes: readonly NodeView[]): StatusItem {
  const valid = nodes.filter((n) => n.trafficQuotaGb > 0)
  if (valid.length === 0) return hiddenItem('traffic')
  const usedGb = valid.reduce((a, n) => a + n.trafficUsedGb, 0)
  const quotaGb = valid.reduce((a, n) => a + n.trafficQuotaGb, 0)
  const pct = Math.min(100, Math.round((usedGb / quotaGb) * 100))
  const exhausted = valid.some((n) => n.status === 'QUOTA_EXHAUSTED')
  const first = valid[0]
  const bdLine = `Claude ${first.breakdown.claude} · Codex ${first.breakdown.codex} · AGY ${first.breakdown.agy} · Grok ${first.breakdown.grok}`
  return {
    id: 'traffic',
    text: `流量 ${formatGbShort(usedGb)}/${formatGbShort(quotaGb)}G`,
    tone: exhausted ? 'danger' : toneFor(pct),
    icon: exhausted ? 'warning' : 'cloud',
    tooltip: clip(`四合一原生家宽流量池 ${formatGbShort(usedGb)} / ${formatGbShort(quotaGb)} GB (${pct}%)${first.expiresText ? ` · ${first.expiresText}` : ''}\n${bdLine}`),
    visible: true
  }
}

// 状态栏拆成 8 个相邻项：纯 Claude 客户只显示原有 w5h/w7d/fable/tier；四合一客户按实际挂载动态展示 Codex/AGY/Grok/流量池。
// 所有进度项只展示、不可点，唯一入口是排在最后的 tier 项，故只有它的提示写「点击」
export function toStatusItems(me: Me, now: number): StatusItem[] {
  const claudeSlot = (() => {
    const c = currentSlot(me)
    return c && providerOf(c) === 'claude' && isMounted(c) ? c : undefined
  })()
  const codexSlot = activeProviderSlot(me, 'codex')
  const agySlot = activeProviderSlot(me, 'antigravity')
  const grokSlot = activeProviderSlot(me, 'grok')
  const nodes = toNodes(me, now)

  const codexItem = codexStatusItem(codexSlot, now)
  const agyItem = agyStatusItem(agySlot, now)
  const grokItem = grokStatusItem(grokSlot, now)
  const trafficItem = trafficStatusItem(nodes)

  const hasAnyOther = Boolean(codexSlot || agySlot || grokSlot || nodes.length > 0)

  if (!claudeSlot && !hasAnyOther) {
    return [
      ...HIDDEN_IDS.map(hiddenItem),
      { id: 'tier', text: '无账号', tone: 'warning', icon: 'warning', tooltip: '名下没有可用席位', visible: true }
    ]
  }

  const claudeWindows = claudeSlot ? windowsOf(claudeSlot, now) : []
  const claudeItems: StatusItem[] = WINDOW_KEYS.map((key): StatusItem => {
    const w = claudeWindows.find((x) => x.key === key)
    if (!w) return hiddenItem(ITEM_OF[key])
    return {
      id: ITEM_OF[key],
      text: `${key} ${textBar(w.pct)} ${w.pct === null ? '—' : `${w.pct}%`}`,
      tone: w.tone,
      tooltip: clip(`${key} 窗口 ${w.pct ?? '—'}%${w.reset ? ` · ${w.reset} 后重置` : ''}`),
      visible: true
    }
  })

  let tier: StatusItem
  if (claudeSlot) {
    const { status } = statusOf(claudeSlot)
    const t = tierOf(claudeSlot)
    tier = {
      id: 'tier',
      text: t.name,
      tone: claudeSlot.is_banned ? 'danger' : t.kind === 'max' || t.kind === 'ultra' ? 'accent' : 'neutral',
      icon: claudeSlot.is_banned ? 'warning' : TIER_ICON[t.kind],
      tooltip: clip(`${claudeSlot.email ?? '未知账号'} · ${claudeSlot.tierLabel ?? ''} · ${status}\n${CLICK_HINT}`),
      visible: true
    }
  } else {
    const mountedCount = [codexSlot, agySlot, grokSlot].filter(Boolean).length
    tier = {
      id: 'tier',
      text: '四合一',
      tone: 'accent',
      icon: 'layers',
      tooltip: clip(`四合一原生家宽托管 · 已挂载 ${mountedCount} 家引擎\n${CLICK_HINT}`),
      visible: true
    }
  }

  // 返回顺序与清单里的显示顺序一致（进度在前、档位在后）
  return [...claudeItems, codexItem, agyItem, grokItem, trafficItem, tier]
}

// 网络抖动时保留上一份数据，只把档位项换成警示并在其提示里写明原因——比整条清空更有信息量
export function staleItems(last: StatusItem[] | null, error: string): StatusItem[] {
  const warn: StatusItem = { id: 'tier', text: '额度离线', tone: 'warning', icon: 'warning', tooltip: clip(error), visible: true }
  if (!last) return [warn]
  return last.map((item) =>
    item.id === 'tier' ? { ...item, tone: 'warning', icon: 'warning', tooltip: clip(`⚠ ${error}\n—— 以下为上次数据 ——\n${item.tooltip}`) } : item
  )
}

/** key = `${email}:${window}` 或 `node:${nodeId}:traffic`，值为「已在红区提醒过」；未出现的 key 视为首次观察 */
export type AlertState = Record<string, boolean>

// 手机唯一可达的通道是插件通知（Orca 转发为手机推送），只在跨越阈值的那一刻发，避免每轮轮询刷屏：
// 进入红区（≥80）提醒一次；回落到绿区（<50，通常是窗口重置或流量续充）再提醒一次并重新布防。
// ⚠ 首次观察只布防不提醒：worker 每次重启都会「首次」看到数据，否则重启即误报
export function nextAlerts(state: AlertState, me: Me, now: number): { state: AlertState; alerts: { title: string; body: string }[] } {
  const next: AlertState = { ...state }
  const alerts: { title: string; body: string }[] = []

  const checkEdge = (key: string, pct: number, highTitle: string, lowTitle: string, body: string) => {
    const seen = key in state
    if (!seen) {
      next[key] = pct >= DANGER_PCT
      return
    }
    if (pct >= DANGER_PCT && !state[key]) {
      next[key] = true
      alerts.push({ title: highTitle, body })
    } else if (pct < WARN_PCT && state[key]) {
      next[key] = false
      alerts.push({ title: lowTitle, body })
    }
  }

  const claudeSlot = currentSlot(me)
  if (claudeSlot?.email && providerOf(claudeSlot) === 'claude' && isMounted(claudeSlot)) {
    for (const w of windowsOf(claudeSlot, now)) {
      if (w.pct === null) continue
      checkEdge(
        `${claudeSlot.email}:${w.key}`,
        w.pct,
        `${w.key} 额度已用 ${w.pct}%`,
        `${w.key} 额度已恢复`,
        `${claudeSlot.email}${w.reset ? ` · ${w.reset} 后重置` : ` 当前 ${w.pct}%`}`
      )
    }
  }

  for (const prov of ['codex', 'antigravity', 'grok'] as const) {
    const s = activeProviderSlot(me, prov)
    if (!s?.email) continue
    const label = PROVIDER_LABEL[prov]
    for (const w of windowsOf(s, now)) {
      if (w.pct === null) continue
      checkEdge(
        `${s.email}:${w.key}`,
        w.pct,
        `${label} ${w.key} 额度已用 ${w.pct}%`,
        `${label} ${w.key} 额度已恢复`,
        `${s.email}${w.reset ? ` · ${w.reset} 后重置` : ` 当前 ${w.pct}%`}`
      )
    }
  }

  for (const n of toNodes(me, now)) {
    if (!n.nodeId || n.trafficQuotaGb <= 0) continue
    checkEdge(
      `node:${n.nodeId}:traffic`,
      n.trafficPct,
      `四合一流量已用 ${n.trafficPct}%`,
      `四合一流量已补充`,
      `${n.egressIpMasked} · 已用 ${formatGbShort(n.trafficUsedGb)} / ${formatGbShort(n.trafficQuotaGb)} GB`
    )
  }

  return { state: next, alerts }
}
