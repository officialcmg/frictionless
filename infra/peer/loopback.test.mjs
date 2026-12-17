// Optional integration test. Real Fiber actors, disposable keys, synthetic CKB cells and no chain writes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { acceptor, rpc, internal } from './acceptor.mjs'

const { FNN, FNN_TEMPLATE, CKB_FIXTURES } = process.env
const unit = 100000000
const hex = (n) => '0x' + n.toString(16)
const normal = (key) => '0x' + key.replace(/^0x/, '')
async function until(read) {
  for (let i = 0; i < 850; i++) {
    const result = await read()
    if (result) return result
    await wait(100)
  }
  throw Error('Local node timeout')
}
async function listen(handler) {
  const s = createServer(handler)
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  return s
}
async function port() {
  const s = await listen()
  const n = s.address().port
  s.close()
  return n
}
test(
  'private external funding with local FNN, duplicate polls and denied peers',
  {
    skip: !FNN && 'set FNN, FNN_TEMPLATE and CKB_FIXTURES',
    timeout: 330000,
  },
  async (t) => {
    assert.match(execFileSync(FNN, ['--version'], { encoding: 'utf8' }), /v0\.10\.1/)
    const root = mkdtempSync(tmpdir() + '/ft-loopback-')
    const children = [],
      cells = new Map(),
      checks = [],
      notices = [],
      unsigned = [],
      failures = []
    const config = readFileSync(FNN_TEMPLATE, 'utf8')
      .replace(
        /^  bootnode_addrs:[\s\S]*?^  announce_listening_addr:.*/m,
        '  bootnode_addrs: []\n  announce_listening_addr: false',
      )
      .replace(/^  udt_whitelist:[\s\S]*?^services:/m, '  udt_whitelist: []\nservices:')
    assert.match(config, /bootnode_addrs: \[\]/)
    assert.match(config, /chain: testnet/)
    writeFileSync(root + '/config.yml', config)
    const fixtures = new Map(),
      types = new Map()
    for (const name of readdirSync(CKB_FIXTURES)) {
      const method = name.split('-')[0]
      if (method === 'get_cells') {
        const response = JSON.parse(readFileSync(CKB_FIXTURES + '/' + name))
        types.set(response.objects[0].output.type.args, response)
      }
      if (
        [
          'get_block_by_number',
          'get_tip_block_number',
          'get_tip_header',
          'get_current_epoch',
          'get_consensus',
          'get_epoch_by_number',
          'get_indexer_tip',
        ].includes(method)
      )
        fixtures.set(method, JSON.parse(readFileSync(CKB_FIXTURES + '/' + name)))
    }
    function chain({ method, params, id }) {
      let result = fixtures.get(method)
      if (method === 'get_cells') {
        if (params[0].script_type === 'type')
          return { jsonrpc: '2.0', id, result: types.get(params[0].script.args) }
        const cell = cells.get(params[0].script.args)
        result = { objects: cell && !params[3] ? [cell] : [], last_cursor: '0x01' }
      } else if (method === 'get_live_cell' || method === 'get_transaction') {
        const cell = [...cells.values()].find((x) => x.out_point.tx_hash === (params[0].tx_hash ?? params[0]))
        if (cell && method === 'get_live_cell')
          result = {
            status: 'live',
            cell: { output: cell.output, data: { content: '0x', hash: '0x' + '00'.repeat(32) } },
          }
        if (cell && method === 'get_transaction')
          result = {
            transaction: {
              hash: params[0],
              version: '0x0',
              cell_deps: [],
              header_deps: [],
              inputs: [],
              outputs: [cell.output],
              outputs_data: ['0x'],
              witnesses: [],
            },
            tx_status: { status: 'committed', block_hash: '0x' + '33'.repeat(32), block_number: '0x100000' },
          }
      }
      if (!result) {
        failures.push(method)
        return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unavailable on synthetic chain' } }
      }
      return { jsonrpc: '2.0', id, result }
    }
    let approved
    const server = await listen(async (req, res) => {
      let data = ''
      for await (const chunk of req) data += chunk
      const body = JSON.parse(data)
      res.setHeader('Content-Type', 'application/json')
      if (req.url === '/') return res.end(JSON.stringify(Array.isArray(body) ? body.map(chain) : chain(body)))
      assert.equal(req.headers.authorization, 'Bearer local-token')
      if (req.url === '/internal/channels/check') {
        checks.push(body)
        const yes = body.node === approved && body.fundingAmount === '10000000000'
        return res.end(JSON.stringify(yes ? { accept: true, funding: '60000000000' } : { accept: false }))
      }
      if (req.url === '/internal/channels/funded') return res.end('{"ok":true}')
      assert.equal(req.url, '/internal/channels/accepted')
      notices.push(body)
      res.end('{"ok":true}')
    })
    const url = 'http://127.0.0.1:' + server.address().port
    t.after(async () => {
      await Promise.all(
        children.map(async (child) => {
          if (child.exitCode !== null || child.signalCode) return
          const exit = once(child, 'exit')
          child.kill()
          // Only disposable processes started above. Unaccepted RPCs otherwise wait five minutes.
          const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
          await exit
          clearTimeout(timer)
        }),
      )
      server.close()
      rmSync(root, { recursive: true, force: true })
    })
    const secrets = new Map()
    async function launch(name) {
      const dir = root + '/' + name,
        listener = await port(),
        admin = await port()
      if (!secrets.has(name)) {
        secrets.set(name, randomBytes(32).toString('hex'))
        mkdirSync(dir + '/ckb', { recursive: true })
        writeFileSync(dir + '/ckb/key', randomBytes(32).toString('hex'), { mode: 0o600 })
      }
      const child = spawn(
        FNN,
        [
          '-d',
          dir,
          '-c',
          root + '/config.yml',
          '--ckb-node-rpc-url=' + url + '/',
          '--fiber-listening-addr=/ip4/127.0.0.1/tcp/' + listener,
          '--fiber-announce-listening-addr=false',
          '--fiber-auto-accept-channel-ckb-funding-amount=0',
          '--rpc-listening-addr=127.0.0.1:' + admin,
        ],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            PATH: process.env.PATH,
            HOME: root,
            TOKIO_WORKER_THREADS: '2',
            FIBER_SECRET_KEY_PASSWORD: secrets.get(name),
          },
        },
      )
      children.push(child)
      let log = ''
      for (const output of [child.stdout, child.stderr])
        output.on('data', (chunk) => {
          log = (log + chunk).slice(-1500)
        })
      const call = rpc('http://127.0.0.1:' + admin)
      const info = await until(() => call('node_info').catch(() => null)).catch((err) => {
        console.error(name, child.exitCode, failures.slice(-3), log.replace(/[a-z0-9]{24,}/gi, '[masked]'))
        throw err
      })
      console.log('Disposable node ready', name)
      const lock = info.default_funding_lock_script
      cells.set(lock.args, {
        block_number: '0x100000',
        tx_index: '0x1',
        output_data: '0x',
        output: { capacity: hex((name === 'hub' ? 10000 : 225) * unit), lock, type: null },
        out_point: { tx_hash: '0x' + randomBytes(32).toString('hex'), index: '0x0' },
      })
      return { call, listener, info, child, admin }
    }
    const initial = await launch('hub')
    const exited = once(initial.child, 'exit')
    initial.child.kill()
    await exited
    const hub = await launch('hub')
    assert.equal(hub.info.pubkey, initial.info.pubkey)
    assert.deepEqual(hub.info.default_funding_lock_script, initial.info.default_funding_lock_script)
    const names = ['denied', 'public', 'tester']
    const clients = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await launch(n)])))
    for (const name of names) {
      const client = clients[name]
      if (name === 'tester') approved = normal(client.info.pubkey)
      await client.call('connect_peer', [{ address: '/ip4/127.0.0.1/tcp/' + hub.listener, save: false }])
      await until(async () =>
        (await client.call('list_peers')).peers.some((p) => p.pubkey === hub.info.pubkey),
      )
      const lock = client.info.default_funding_lock_script
      fetch('http://127.0.0.1:' + client.admin, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'open_channel_with_external_funding',
          params: [
            {
              pubkey: hub.info.pubkey,
              funding_amount: hex(100 * unit),
              shutdown_script: lock,
              funding_lock_script: lock,
              public: name === 'public',
            },
          ],
        }),
      })
        .then((r) => r.json())
        .then((r) => {
          if (r.error) throw Error('RPC rejected')
          return r.result
        })
        .then((r) => unsigned.push({ name, tx: r.unsigned_funding_tx }))
        .catch(() => {
          if (name === 'tester') failures.push('tester funding')
        })
      const pending = await until(async () =>
        (await hub.call('list_channels', [{ only_pending: true }])).channels.find(
          (c) => c.pubkey === client.info.pubkey,
        ),
      )
      assert.equal(pending.is_public, false) // Stock pending flags cannot establish privacy.
    }
    const service = acceptor({
      file: root + '/journal',
      expectedNode: normal(hub.info.pubkey),
      api: internal(url, 'local-token'),
      fiber: hub.call,
      ckb: rpc(url),
    })
    t.after(() => service.close())
    await Promise.all([service.poll(), service.poll()])
    await until(() => unsigned.length || failures.length)
    await service.poll()
    assert.deepEqual(failures, [])
    assert.equal(new Set(checks.map((x) => x.node)).size, 3)
    assert.equal(notices.length, 1)
    assert.equal(notices[0].node, approved)
    assert.notEqual(notices[0].channelId, notices[0].temporaryId)
    assert.deepEqual(
      unsigned.map((x) => x.name),
      ['tester'],
    )
    assert.equal(unsigned[0].tx.inputs.length, 2)
    assert.equal(Number(unsigned[0].tx.outputs[0].capacity), 700 * unit)
  },
)
