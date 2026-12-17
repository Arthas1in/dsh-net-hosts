/**
 * dsh-net-hosts — 域名线索（给直连的连接自动找域名）
 *
 * 思路和排查 WorkBuddy 时一样：一个 App 的配置文件里写着它「可以连谁」
 * （可信域名、兜底地址），DNS 把这些名字翻成 IP，`lsof` 说它现在「真的在连谁」。
 * 三样对上才给这条连接标一个「线索」，对不上就什么都不说。
 *
 * 只读、只扫和当前有连接的 App 自己相关的目录（命令名归一化后的 .xxx、
 * ~/Library/Application Support/<App> 等），只提取 URL 里的主机名，不存原文。
 * 失败一律静默：这个模块永远不会影响快照主流程。
 */
import { readdir, stat, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, extname } from 'node:path'
import dns from 'node:dns/promises'

const RESCAN_MS = 60_000
const MAX_DEPTH = 3
const MAX_FILE_BYTES = 200 * 1024
const MAX_FILES = 400
const DNS_TIMEOUT_MS = 800

const TEXT_EXT = new Set(['.json', '.jsonc', '.yaml', '.yml', '.toml', '.ini', '.conf', '.cfg', '.plist', '.txt', '.xml', '.properties'])
const SKIP_DIR = new Set([
  'node_modules', '.git', 'cache', 'caches', 'Cache', 'CachedData', 'GPUCache', 'Code Cache',
  'logs', 'log', 'blobs', 'brain', 'artifacts', 'history', 'sessions', 'backups', 'tmp', 'temp',
  'Crashpad', 'crashpad', 'Service Worker', 'Local Storage', 'Session Storage', 'databases',
])

/** 从一段文本里提出所有 URL 的主机名（小写、去重）。 */
export function extractHosts(text) {
  const out = new Set()
  if (typeof text !== 'string' || !text) return []
  const re = /(?:https?|wss?):\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/gi
  let m
  while ((m = re.exec(text))) {
    const host = m[1].toLowerCase()
    if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) continue
    out.add(host)
  }
  return [...out]
}

/** 由进程名猜它可能用到的配置目录（都不存在就跳过）。 */
export function candidateRoots(ownerName) {
  const raw = String(ownerName || '').trim()
  if (!raw || raw === '系统组件' || raw === '未知进程') return []
  const compact = raw.toLowerCase().replace(/[\s._-]+/g, '')
  const first = raw.toLowerCase().split(/\s+/)[0]
  const home = homedir()
  const appSupport = join(home, 'Library', 'Application Support')
  const roots = new Set([
    join(home, `.${compact}`),
    join(home, '.config', compact),
    join(appSupport, raw),
    join(home, 'Library', 'Preferences'),
  ])
  if (first && first !== compact) roots.add(join(appSupport, first))
  return [...roots]
}

function looksLikeIp(host) {
  return /^[0-9.]+$/.test(host) || host.includes(':')
}

async function withTimeout(promise, ms) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

async function scanDirs(roots, domains, budget) {
  // 广度优先：同一个目录里的文件先看，再往下钻；预算全局共享。
  let frontier = roots.map((root) => ({ dir: root, depth: 0 }))
  while (frontier.length && budget.files < MAX_FILES) {
    const next = []
    for (const { dir, depth } of frontier) {
      if (budget.files >= MAX_FILES) break
      let entries
      try { entries = await readdir(dir, { withFileTypes: true }) } catch { continue }
      const files = []
      for (const ent of entries) {
        const full = join(dir, ent.name)
        if (ent.isDirectory()) {
          if (depth < MAX_DEPTH && !SKIP_DIR.has(ent.name) && !ent.name.startsWith('.')) next.push({ dir: full, depth: depth + 1 })
          continue
        }
        if (!ent.isFile()) continue
        const ext = extname(ent.name).toLowerCase()
        if (!TEXT_EXT.has(ext)) continue
        if (depth === 0 && dir.includes('Preferences') && !ent.name.toLowerCase().includes(budget.compact)) continue
        files.push(full)
      }
      for (const full of files) {
        if (budget.files >= MAX_FILES) break
        try {
          const st = await stat(full)
          if (st.size > MAX_FILE_BYTES) continue
          budget.files += 1
          const text = await readFile(full, 'utf8')
          for (const host of extractHosts(text)) {
            if (!domains.has(host)) domains.set(host, full)
          }
        } catch { /* 读不了就跳过 */ }
      }
    }
    frontier = next
  }
}

/**
 * 扫一批 App 名相关的配置目录，得到 Map<owner, Map<ip, [{domain, source}]>>。
 * 每个 App 的候选域名只和它自己的连接比，避免 A 的配置文件给 B 的连接贴标签。
 * 可选注入 roots / lookup，给测试用。
 */
export async function scanHints(ownerNames, options = {}) {
  const roots = options.roots
  const lookup = options.lookup || ((name) => dns.lookup(name, { all: true }))
  const result = new Map()
  const ownerList = [...new Set(ownerNames)].filter(Boolean)
  for (const owner of ownerList) {
    const domains = new Map() // domain -> source file
    const list = roots ? (roots[owner] || []) : candidateRoots(owner)
    const compact = String(owner).toLowerCase().replace(/[\s._-]+/g, '')
    try { await scanDirs(list, domains, { files: 0, compact }) } catch { /* 读不了就跳过 */ }
    const hostList = [...domains.keys()].slice(0, 300)
    const ipMap = new Map()
    let cursor = 0
    const worker = async () => {
      while (cursor < hostList.length) {
        const domain = hostList[cursor++]
        try {
          const infos = await withTimeout(lookup(domain), DNS_TIMEOUT_MS)
          for (const info of infos) {
            if (!info || !info.address) continue
            const addr = info.address
            const entries = ipMap.get(addr) || []
            if (!entries.some((x) => x.domain === domain)) entries.push({ domain, source: domains.get(domain) || '' })
            ipMap.set(addr, entries)
          }
        } catch { /* 解析不了就不猜 */ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, hostList.length) }, worker))
    result.set(owner, ipMap)
  }
  return result
}

let cache = { at: 0, key: '', map: new Map(), scanning: false }

/** 快照构建时同步取用；过期就后台重扫，不阻塞 lsof 主流程。 */
export function domainHintsFor(rows) {
  const owners = new Set()
  for (const row of rows || []) {
    if (!row || row.viaProxy || row.state === 'LISTEN') continue
    if (!row.remote || row.remote.wildcard || !row.remote.addr) continue
    if (row.remoteScope === 'loopback') continue
    const name = row.ownerName || row.process
    if (name) owners.add(name)
  }
  const key = [...owners].sort().join('\n')
  const now = Date.now()
  if (!cache.scanning && (now - cache.at > RESCAN_MS || key !== cache.key)) {
    cache = { at: cache.at, key, map: cache.map, scanning: true }
    scanHints([...owners]).then((perOwner) => {
      const flat = new Map()
      for (const [owner, ipMap] of perOwner) {
        for (const [ip, entries] of ipMap) flat.set(`${owner}\u0000${ip}`, entries)
      }
      cache = { at: Date.now(), key, map: flat, scanning: false }
    }).catch(() => {
      cache = { at: Date.now(), key, map: cache.map, scanning: false }
    })
  }
  return cache.map
}

export function resetDomainHints() {
  cache = { at: 0, key: '', map: new Map(), scanning: false }
}
