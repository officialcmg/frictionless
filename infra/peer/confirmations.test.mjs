import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { acceptor, internal } from './acceptor.mjs'
import { confirmations, schedule } from './confirmations.mjs'

const hash = (n) => '0x' + n.toString(16).padStart(64, '0')
const first = hash(1)

test('only exact Success for the requested hash is reported, once per pending list', async (t) => {
  const calls = [],
    reports = []
  const states = ['Success', 'Failed', 'Inflight', 'InFlight', 'unknown', 'success', 'Success', null]
  let pending = [...states.map((_, i) => hash(i + 1)), first, '0x1234', null]
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push(url)
    if (url === 'http://127.0.0.1:8227') {
      const id = body.params[0].payment_hash
      const index = Number(BigInt(id)) - 1
      assert.equal(body.method, 'get_payment')
      if (index === 7)
        return Response.json({ id: 1, jsonrpc: '2.0', error: { code: -32000, message: 'not found' } })
      return Response.json({
        id: 1,
        jsonrpc: '2.0',
        result: { status: states[index], payment_hash: index === 6 ? first : id },
      })
    }
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.authorization, 'Bearer test-token')
    if (url === 'http://127.0.0.1:9000/internal/payments/pending') {
      assert.deepEqual(body, {})
      return Response.json({ hashes: pending })
    }
    assert.equal(url, 'http://127.0.0.1:9000/internal/payments/settled')
    reports.push(body)
    pending = []
    return Response.json({ ok: true })
  })
  const service = confirmations({ api: internal('http://127.0.0.1:9000', 'test-token', 'payments') })
  await Promise.all([service.poll(), service.poll()])
  await service.poll()
  assert.deepEqual(reports, [{ paymentHash: first }])
  assert.equal(calls.filter((x) => x.endsWith(':8227')).length, 8)
  assert.equal(calls.filter((x) => x.endsWith('/pending')).length, 2)
})

test('lost settlement reply only repeats after a fresh pending list and successful RPC', async () => {
  const calls = []
  let status = 'Success',
    fail = true
  const service = confirmations({
    api: async (path, body) => {
      calls.push(path)
      if (path === 'pending') return { hashes: [first] }
      assert.deepEqual(body, { paymentHash: first })
      if (fail) {
        fail = false
        throw Error('lost reply')
      }
      return { ok: true }
    },
    fiber: async (method, [params]) => {
      calls.push(method)
      return { ...params, status }
    },
  })
  await service.poll()
  status = 'Inflight'
  await service.poll()
  status = 'Success'
  await service.poll()
  assert.deepEqual(calls, [
    'pending',
    'get_payment',
    'settled',
    'pending',
    'get_payment',
    'pending',
    'get_payment',
    'settled',
  ])
})

test('payment API outage and slow replies do not block the separate two-second acceptor loop', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const node = '0x02' + first.slice(2)
  let polls = 0,
    attempts = 0,
    release
  const peer = acceptor({
    file: ':memory:',
    expectedNode: node,
    fiber: async (method) => {
      if (method === 'node_info')
        return {
          pubkey: node,
          chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606',
          default_funding_lock_script: {},
          auto_accept_channel_ckb_funding_amount: '0x0',
        }
      polls++
      return { channels: [] }
    },
  })
  t.after(() => peer.close())
  const service = confirmations({
    api: async () => {
      if (++attempts === 1) throw Error('down')
      if (attempts === 2)
        await new Promise((resolve) => {
          release = resolve
        })
      return { hashes: [] }
    },
  })
  const timers = [schedule(peer, 'peer'), schedule(service, 'payments')]
  t.after(() => timers.forEach(clearInterval))
  t.mock.timers.tick(1999)
  assert.equal(attempts, 0)
  for (const ms of [1, 2000, 2000]) {
    t.mock.timers.tick(ms)
    await flush()
  }
  assert.equal(polls, 3)
  assert.equal(attempts, 2)
  release()
  await flush()
  t.mock.timers.tick(2000)
  await flush()
  assert.equal(polls, 4)
  assert.equal(attempts, 3)
})

test('oversized list is rejected before RPC', async () => {
  let reads = 0
  const service = confirmations({
    api: async () => ({ hashes: Array(21).fill(first) }),
    fiber: async () => reads++,
  })
  await assert.rejects(service.poll(), /Invalid pending/)
  assert.equal(reads, 0)
})
