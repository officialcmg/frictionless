import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { acceptor, internal } from './acceptor.mjs'
import { confirmations, schedule } from './confirmations.mjs'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

process.umask(0o077)
const dir = '/data/node'
const {
  RAILWAY_VOLUME_MOUNT_PATH: mount,
  FIBER_SECRET_KEY_PASSWORD: password,
  RAILWAY_TCP_PROXY_DOMAIN: host,
  RAILWAY_TCP_PROXY_PORT: port,
} = process.env
if (
  mount !== '/data' ||
  !/^[a-f0-9]{64}$/.test(password || '') ||
  !/^[a-z0-9.-]+\.proxy\.rlwy\.net$/.test(host) ||
  !/^\d{1,5}$/.test(port)
)
  throw Error('Check volume, peer proxy and encryption configuration')
const address = '/dns4/' + host + '/tcp/' + port
const template = readFileSync('/usr/local/share/fiber/config/testnet/config.yml', 'utf8')
const config = template
  .replace(/^  udt_whitelist:[\s\S]*?^services:/m, '  udt_whitelist: []\nservices:')
  .replace(/^  announced_addrs:.*$/m, '  announced_addrs: ["' + address + '"]')
if (
  !/^  chain: testnet$/m.test(config) ||
  !config.includes('udt_whitelist: []') ||
  !config.includes(address) ||
  !config.includes('https://testnet.ckbapp.dev/')
)
  throw Error('Unexpected Fiber testnet template')
// This service already has a funded identity. Never initialize a blank replacement volume.
for (const file of ['/ckb/key', '/fiber/sk', '/fiber/store/CURRENT'])
  if (!statSync(dir + file).size) throw Error('Restore peer identity before startup')
const expectedNode = '0x022f73127b6f18d32c526c01b34f420dc37bf26e7d1014a88c5158ca2fb09a7906'
const enabled = process.env.ACCEPT_CHANNELS === 'true'
const api = enabled ? internal(process.env.API_URL, process.env.INTERNAL_TOKEN) : null
const confirm =
  process.env.CONFIRM_PAYMENTS === 'true'
    ? confirmations({ api: internal(process.env.API_URL, process.env.INTERNAL_TOKEN, 'payments') })
    : null
writeFileSync(dir + '/testnet.yml', config)
const child = spawn(
  '/usr/local/bin/fnn',
  [
    '-d',
    dir,
    '-c',
    dir + '/testnet.yml',
    '--fiber-listening-addr=/ip4/0.0.0.0/tcp/8228',
    '--fiber-announce-listening-addr=false',
    '--fiber-auto-accept-channel-ckb-funding-amount=0',
    '--rpc-listening-addr=127.0.0.1:8227',
  ],
  {
    stdio: 'inherit',
    env: {
      PATH: process.env.PATH,
      HOME: dir,
      FIBER_SECRET_KEY_PASSWORD: password,
      TOKIO_WORKER_THREADS: '2',
      RUST_LOG: 'error',
    },
  },
)
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig))
child.on('exit', (code) => process.exit(code ?? 1))
for (let i = 0; i < 90; i++) {
  await delay(1000)
  const info = await fetch('http://127.0.0.1:8227', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'node_info', params: [] }),
    signal: AbortSignal.timeout(2000),
  })
    .then((r) => r.json())
    .then((r) => r.result)
    .catch(() => null)
  if (!info) continue
  if (BigInt(info.auto_accept_channel_ckb_funding_amount) !== 0n) break
  if (
    '0x' + info.pubkey.replace(/^0x/, '') !== expectedNode ||
    info.chain_hash !== '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
  )
    break
  console.log('Testnet peer ready. API acceptance enabled:', enabled)
  const timers = []
  if (confirm) timers.push(schedule(confirm, 'Payment confirmation unavailable'))
  if (api) {
    const service = acceptor({
      file: '/data/acceptor.sqlite',
      api,
      expectedNode,
      pilotNode:
        process.env.SINGLE_PILOT === 'true'
          ? () => readFileSync('/data/pilot-node', 'utf8').trim()
          : undefined,
      allowPay: process.env.ACCEPT_PAY_CHANNELS === 'true',
    })
    timers.push(schedule(service, 'Acceptance paused. Check peer, API and journal.'))
  }
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => timers.forEach(clearInterval))
  process.exitCode = 0
  break
}
if (process.exitCode !== 0) {
  console.error('Peer readiness failed')
  child.kill()
}
