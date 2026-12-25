/**
 * [INPUT]: 依赖 node:fs/promises 的 readFile、node:http 的 request、node:os 的 homedir、node:path 的 join（类型见 node-shim.d.ts），
 *          依赖 ./quota 的 currentSlot、providerOf 与 Me/Slot 类型
 * [OUTPUT]: 对外提供 hookEndpointPath、parseHookEndpoint、buildClaudeRateLimitsPayload、configDirCandidates 与 syncNativeClaudeUsage
 * [POS]: src 的 Orca 原生左下角 Claude 用量桥接器，把当前 Claude 主席位 5h/7d 占用推送到本机 /statusline/claude
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { readFile } from 'node:fs/promises'
import { request } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { currentSlot, providerOf, type Me, type Slot } from './quota'

export type HookEndpoint = {
  port: number
  token: string
  env: string
  version: string
}

export type NativeSyncResult = {
  ok: boolean
  reason?: string
}

type RateLimitWindow = {
  used_percentage: number
  resets_at?: number
}

const LOOPBACK_TIMEOUT_MS = 2_000

function isMounted(slot: Slot | undefined): boolean {
  if (!slot) return false
  return slot.status !== 'awaiting_oauth' && slot.state !== 'EMPTY'
}

export function hookEndpointPath(platform: string, env: Record<string, string | undefined>, home: string): string {
  const override = env.ORCA_AGENT_HOOK_ENDPOINT?.trim()
  if (override) return override
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || join(home, 'AppData', 'Roaming')
    return join(appData, 'orca', 'agent-hooks', 'endpoint.cmd')
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'orca', 'agent-hooks', 'endpoint.env')
  }
  const configHome = env.XDG_CONFIG_HOME?.trim() || join(home, '.config')
  return join(configHome, 'orca', 'agent-hooks', 'endpoint.env')
}

function platformHookEndpointPath(platform: string, env: Record<string, string | undefined>, home: string): string {
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || join(home, 'AppData', 'Roaming')
    return join(appData, 'orca', 'agent-hooks', 'endpoint.cmd')
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'orca', 'agent-hooks', 'endpoint.env')
  }
  const configHome = env.XDG_CONFIG_HOME?.trim() || join(home, '.config')
  return join(configHome, 'orca', 'agent-hooks', 'endpoint.env')
}

export function parseHookEndpoint(raw: string): HookEndpoint | null {
  const kv: Record<string, string> = {}
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^set\s+/i, '').trim()
    if (!line || line.startsWith('#') || line.startsWith('::') || line.startsWith('@echo')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    const val = line.slice(eq + 1).trim()
    if (key) kv[key] = val
  }
  const portRaw = kv.ORCA_AGENT_HOOK_PORT ?? ''
  const port = /^\d+$/.test(portRaw) ? Number(portRaw) : NaN
  const token = kv.ORCA_AGENT_HOOK_TOKEN ?? ''
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !token) return null
  return {
    port,
    token,
    env: kv.ORCA_AGENT_HOOK_ENV || 'production',
    version: kv.ORCA_AGENT_HOOK_VERSION || '1'
  }
}

function buildWindow(pctRaw: number | null | undefined, resetsIso: string | null | undefined, now: number): RateLimitWindow | null {
  if (typeof pctRaw !== 'number' || !Number.isFinite(pctRaw)) return null
  const used = Math.min(100, Math.max(0, Math.round(pctRaw * 100) / 100))
  const win: RateLimitWindow = { used_percentage: used }
  if (resetsIso) {
    const parsed = Date.parse(resetsIso)
    if (Number.isFinite(parsed) && parsed > now) {
      win.resets_at = Math.floor(parsed / 1000)
    }
  }
  return win
}

export function buildClaudeRateLimitsPayload(me: Me, now: number): string | null {
  const active = currentSlot(me)
  const slot =
    active && providerOf(active) === 'claude' && isMounted(active)
      ? active
      : (me.slots ?? []).find((a) => providerOf(a) === 'claude' && isMounted(a))
  if (!slot) return null
  const fiveHour = buildWindow(slot.util_5h, slot.resets_5h_at, now)
  const sevenDay = buildWindow(slot.util_7d, slot.resets_7d_at, now)
  if (!fiveHour && !sevenDay) return null
  const rateLimits: Record<string, RateLimitWindow> = {}
  if (fiveHour) rateLimits.five_hour = fiveHour
  if (sevenDay) rateLimits.seven_day = sevenDay
  return JSON.stringify({ rate_limits: rateLimits })
}

export function configDirCandidates(env: Record<string, string | undefined>, home: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (v: string) => {
    if (!seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  push('')
  const custom = env.CLAUDE_CONFIG_DIR?.trim()
  if (custom) push(custom)
  push(join(home, '.claude'))
  return out
}

function postStatusLine(endpoint: HookEndpoint, configDir: string, payload: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      configDir,
      paneKey: '',
      env: endpoint.env,
      version: endpoint.version,
      payload
    })
    const req = request(
      `http://127.0.0.1:${endpoint.port}/statusline/claude`,
      {
        method: 'POST',
        headers: {
          'X-Orca-Agent-Hook-Token': endpoint.token,
          'Content-Type': 'application/json'
        }
      },
      (res) => {
        res.setEncoding('utf8')
        res.on('data', () => undefined)
        res.on('end', () => resolve(res.statusCode ?? 0))
        res.on('error', reject)
      }
    )
    const timer = setTimeout(() => req.destroy(new Error('loopback-timeout')), LOOPBACK_TIMEOUT_MS)
    req.on('close', () => clearTimeout(timer))
    req.on('error', reject)
    req.end(body)
  })
}

async function readHookEndpoint(env: Record<string, string | undefined>, home: string): Promise<HookEndpoint | null> {
  const primary = hookEndpointPath(process.platform, env, home)
  const fallback = platformHookEndpointPath(process.platform, env, home)
  const paths = primary === fallback ? [primary] : [primary, fallback]
  for (const p of paths) {
    try {
      const raw = await readFile(p, 'utf8')
      const parsed = parseHookEndpoint(raw)
      if (parsed) return parsed
    } catch {
      // 尝试备用路径；都不存在时由上层静默返回
    }
  }
  return null
}

export async function syncNativeClaudeUsage(
  me: Me,
  opts?: { log?: (msg: string) => void; now?: number }
): Promise<NativeSyncResult> {
  try {
    const now = opts?.now ?? Date.now()
    const payload = buildClaudeRateLimitsPayload(me, now)
    if (!payload) return { ok: false, reason: 'no-claude-usage' }

    const home = homedir()
    const endpoint = await readHookEndpoint(process.env, home)
    if (!endpoint) return { ok: false, reason: 'hook-endpoint-unavailable' }

    const candidates = configDirCandidates(process.env, home)
    let accepted = 0
    let lastStatus = 0
    for (const dir of candidates) {
      const status = await postStatusLine(endpoint, dir, payload)
      lastStatus = status
      if (status === 204 || status === 200) accepted++
    }
    if (accepted > 0) return { ok: true }
    return { ok: false, reason: `http-${lastStatus}` }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, reason: msg || 'sync-error' }
  }
}
