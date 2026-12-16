import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

process.umask(0o077)
const dir = '/data/node'
const { RAILWAY_VOLUME_MOUNT_PATH: mount, FIBER_SECRET_KEY_PASSWORD: password,
  RAILWAY_TCP_PROXY_DOMAIN: host, RAILWAY_TCP_PROXY_PORT: port } = process.env
if (mount !== '/data' || !/^[a-f0-9]{64}$/.test(password || '') ||
    !/^[a-z0-9.-]+\.proxy\.rlwy\.net$/.test(host) || !/^\d{1,5}$/.test(port))
  throw Error('Check volume, peer proxy and encryption configuration')
const address = '/dns4/' + host + '/tcp/' + port
const template = readFileSync('/usr/local/share/fiber/config/testnet/config.yml','utf8')
const config = template.replace(/^  udt_whitelist:[\s\S]*?^services:/m,'  udt_whitelist: []\nservices:')
  .replace(/^  announced_addrs:.*$/m,'  announced_addrs: ["' + address + '"]')
if (!/^  chain: testnet$/m.test(config) || !config.includes('udt_whitelist: []') ||
    !config.includes(address) || !config.includes('https://testnet.ckbapp.dev/'))
  throw Error('Unexpected Fiber testnet template')
if (!existsSync(dir)) {
  mkdirSync(dir + '/ckb', {recursive:true})
  writeFileSync(dir + '/ckb/key', randomBytes(32).toString('hex'), {flag:'wx'})
} else {
  for (const file of ['/ckb/key','/fiber/sk'])
    if (!statSync(dir + file).size) throw Error('Restore peer identity before startup')
}
writeFileSync(dir + '/testnet.yml',config)
const child = spawn('/usr/local/bin/fnn',['-d', dir, '-c', dir + '/testnet.yml',
  '--fiber-listening-addr=/ip4/0.0.0.0/tcp/8228','--fiber-announce-listening-addr=false',
  '--fiber-auto-accept-channel-ckb-funding-amount=0','--rpc-listening-addr=127.0.0.1:8227'],
  {stdio:'inherit',env:{PATH:process.env.PATH,HOME:dir,FIBER_SECRET_KEY_PASSWORD:password,
    TOKIO_WORKER_THREADS:'2',RUST_LOG:'error'}})
for(const sig of ['SIGTERM','SIGINT']) process.on(sig,()=>child.kill(sig))
child.on('exit',code=>process.exit(code ?? 1))
for(let i=0;i<90;i++){
  await delay(1000)
  const info = await fetch('http://127.0.0.1:8227',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({id:1,jsonrpc:'2.0',method:'node_info',params:[]}),signal:AbortSignal.timeout(2000)})
    .then(r=>r.json()).then(r=>r.result).catch(()=>null)
  if (!info) continue
  if (BigInt(info.auto_accept_channel_ckb_funding_amount)!==0n) break
  console.log('Peer ready',address,info.pubkey,info.chain_hash,'auto-accept off')
  process.exitCode=0
  break
}
if (process.exitCode!==0) { console.error('Peer readiness failed'); child.kill() }
