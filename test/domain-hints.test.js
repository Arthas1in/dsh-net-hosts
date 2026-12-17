
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { extractHosts, candidateRoots, scanHints } from '../lib/domain-hints.js'

test('extractHosts 从配置文本里拿 URL 主机名，跳过 IP 和 localhost', () => {
  const hosts = extractHosts(JSON.stringify({
    trustedOrigins: ['https://www.example.com', 'https://WWW.Example.com/path', 'wss://ws.example.com/x'],
    local: 'http://127.0.0.1:8080', loop: 'http://localhost:3000', plain: 'not a url',
  }))
  assert.deepEqual(hosts.sort(), ['ws.example.com', 'www.example.com'])
})

test('candidateRoots 由进程名给出可能目录', () => {
  const roots = candidateRoots('WorkBuddy')
  assert.ok(roots.some((r) => r.endsWith('/.workbuddy')))
  assert.ok(roots.some((r) => r.includes('Application Support')))
  assert.deepEqual(candidateRoots('系统组件'), [])
})

test('scanHints 只在 DNS 结果与配置域名对得上时给出线索', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-hints-'))
  fs.writeFileSync(path.join(dir, 'failover.json'), JSON.stringify({
    trustedOrigins: ['https://www.example.com', 'https://api.example.com'],
  }))
  const byDomain = {
    'www.example.com': [{ address: '203.0.113.10', family: 4 }],
    'api.example.com': [{ address: '203.0.113.11', family: 4 }],
  }
  const lookup = async (name) => byDomain[name] || []
  const byOwner = await scanHints(['DemoApp', 'OtherApp'], { roots: { DemoApp: [dir], OtherApp: [] }, lookup })
  const map = byOwner.get('DemoApp')
  assert.deepEqual(map.get('203.0.113.10'), [{ domain: 'www.example.com', source: path.join(dir, 'failover.json') }])
  assert.deepEqual(map.get('203.0.113.11').map((x) => x.domain), ['api.example.com'])
  assert.equal(byOwner.get('OtherApp').size, 0, 'A 的配置不会给 B 的连接贴标签')
  const none = await scanHints(['DemoApp'], { roots: { DemoApp: [dir] }, lookup: async () => [] })
  assert.equal(none.get('DemoApp').size, 0, '解析不出来就不给线索')
  fs.rmSync(dir, { recursive: true, force: true })
})
