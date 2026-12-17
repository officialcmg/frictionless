import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { acceptor, RpcRefusal, rpc } from './acceptor.mjs'

const id = (i) => '0x' + i.toString(16).padStart(64, '0')
const node = (i) => '02' + id(i).slice(2)
const pending = (i) => ({
  pubkey: node(i),
  channel_id: id(i),
  is_acceptor: true,
  is_public: false,
  is_one_way: false,
  state: { state_name: 'NegotiatingFunding', state_flags: '' },
  local_balance: '0x0',
  remote_balance: '0x0',
})
function fixture(t) {
  const dir = mkdtempSync(tmpdir() + '/peer-')
  const state = { rows: [pending(1)], balance: 10000, checks: [], accepts: [], notices: [], approved: true }
  const expectedNode = '0x' + node(9)
  const fiber = async (method, [arg] = []) => {
    if (method === 'node_info')
      return {
        pubkey: node(9),
        chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606',
        default_funding_lock_script: {},
        auto_accept_channel_ckb_funding_amount: '0x0',
      }
    if (method === 'list_channels') return { channels: arg.only_pending ? state.rows : (state.history ?? []) }
    assert.equal(method, 'accept_channel')
    state.accepts.push(arg)
    if (state.refused) throw new RpcRefusal()
    if (state.timeout) throw Error('lost reply')
    return { channel_id: id(100 + state.accepts.length) }
  }
  const ckb = async (method) =>
    method === 'get_live_cell'
      ? { status: 'live' }
      : {
          objects: [
            {
              out_point: { tx_hash: id(5), index: '0x0' },
              output: { capacity: state.balance * 1e8 },
              output_data: '0x',
            },
          ],
        }
  const api = async (path, body) => {
    if (path === 'check') {
      state.checks.push(body)
      if (state.swap) state.rows = []
      return { accept: state.approved, funding: state.amount ?? '60000000000' }
    }
    if (path === 'ended') {
      ;(state.ends ??= []).push(body)
      return { ok: !state.lost }
    }
    if (['funded', 'closed'].includes(path)) {
      ;(state.lifecycle ??= []).push({ path, ...body })
      return { ok: !state.lost }
    }
    assert.equal(path, 'accepted')
    state.notices.push(body)
    return { ok: !state.lost }
  }
  state.restart = () => {
    state.service?.close()
    state.service = acceptor({
      file: dir + '/db',
      api,
      fiber,
      ckb,
      expectedNode,
      allowPay: state.allowPay,
      pilotNode: state.pilotNode,
    })
  }
  state.restart()
  t.after(() => {
    state.service.close()
    rmSync(dir, { recursive: true })
  })
  return state
}

test('duplicate polls and restart never reaccept, missed notification is replayed', async (t) => {
  const f = fixture(t)
  f.lost = true
  await Promise.all([f.service.poll(), f.service.poll()])
  f.restart()
  f.lost = false
  await f.service.poll()
  assert.deepEqual(f.checks, [{ node: '0x' + node(1), temporaryId: id(1), fundingAmount: '10000000000' }])
  assert.deepEqual(f.accepts, [{ temporary_channel_id: id(1), funding_amount: '0xdf8475800' }])
  assert.equal(f.notices.length, 2)
  assert.deepEqual(f.notices[1], { node: '0x' + node(1), temporaryId: id(1), channelId: id(101) })
})
test('lost RPC result is never repeated', async (t) => {
  const f = fixture(t)
  f.timeout = true
  await assert.rejects(f.service.poll())
  f.restart()
  await f.service.poll()
  assert.equal(f.accepts.length, 1)
  assert.equal(f.notices.length, 0)
})
test('ignore outbound, UDT, historical and malformed rows', async (t) => {
  const f = fixture(t)
  f.rows = [
    { is_acceptor: false },
    { funding_udt_type_script: {} },
    { state: { state_name: 'Closed' } },
    { channel_id: 'invalid' },
    { channel_outpoint: '0xab' },
  ].map((x) => ({ ...pending(1), ...x }))
  await f.service.poll()
  assert.equal(f.checks.length, 0)
  assert.equal(f.accepts.length, 0)
})
test('fail closed on denial, invalid funding or stale request', async (t) => {
  const f = fixture(t)
  f.approved = false
  await f.service.poll()
  f.approved = true
  f.rows = [pending(2)]
  f.amount = '60000000001'
  await f.service.poll()
  f.amount = undefined
  f.rows = [pending(3)]
  f.swap = true
  await f.service.poll()
  assert.equal(f.accepts.length, 0)
})
test('floor and three simultaneous openings including existing negotiations', async (t) => {
  const f = fixture(t)
  f.balance = 1299
  await f.service.poll()
  assert.equal(f.checks.length, 0)
  f.balance = 1300
  await f.service.poll()
  assert.equal(f.accepts.length, 1)
  f.balance = 10000
  f.rows = [{ ...pending(1), state: { state_name: 'SigningCommitment' } }, pending(2), pending(3), pending(4)]
  await f.service.poll()
  assert.equal(f.accepts.length, 3)
})

test('researcher contributions are off by default and cannot claim the tester subsidy', async (t) => {
  const f = fixture(t)
  f.rows = [{ ...pending(2), remote_balance: '0xba43b7400' }]
  await f.service.poll()
  assert.equal(f.checks.length, 0)
  f.allowPay = true
  f.restart()
  await f.service.poll()
  assert.equal(f.checks[0].fundingAmount, '60000000000')
  assert.equal(f.accepts.length, 0)
  f.amount = '10000000000'
  f.rows = [{ ...pending(3), remote_balance: '0xba43b7400' }]
  await f.service.poll()
  assert.deepEqual(f.accepts, [{ temporary_channel_id: id(3), funding_amount: '0x2540be400' }])
})

test('stale pending rows stay denied even if policy later changes', async (t) => {
  const f = fixture(t)
  f.approved = false
  await f.service.poll()
  f.approved = true
  await f.service.poll()
  assert.equal(f.checks.length, 1)
  assert.equal(f.accepts.length, 0)
})

test('two live channels per node including in-flight accepts, but not closed channels', async (t) => {
  const f = fixture(t)
  const live = (i) => ({ ...pending(i), pubkey: node(1), state: { state_name: 'ChannelReady' } })
  f.rows = [live(10), live(11), pending(1)]
  await f.service.poll()
  assert.equal(f.checks.length, 0)
  f.rows[0].state.state_name = 'Closed'
  f.rows.push({ ...pending(2), pubkey: node(1) })
  await f.service.poll()
  assert.equal(f.accepts.length, 1)
})

const opening = () => ({ ...pending(101), pubkey: node(1), state: { state_name: 'SigningCommitment' } })
const abort = () => ({ ...opening(), state: { state_name: 'Closed', state_flags: 'FUNDING_ABORTED' } })
test('explicit funding abort retries only the ended notification across restart', async (t) => {
  const f = fixture(t)
  await f.service.poll()
  f.rows = [opening()]
  await f.service.poll()
  f.rows = [abort()]
  f.lost = true
  await f.service.poll()
  f.restart()
  f.lost = false
  await f.service.poll()
  await f.service.poll()
  assert.deepEqual(f.ends, Array(2).fill({ node: '0x' + node(1), temporaryId: id(1) }))
  assert.equal(f.accepts.length, 1)
})
test('disappearance needs a known unfunded opening and two complete absent snapshots', async (t) => {
  const f = fixture(t)
  await f.service.poll()
  f.rows = []
  await f.service.poll()
  await f.service.poll()
  assert.equal(f.ends, undefined)
  f.history = [opening()]
  await f.service.poll()
  f.history = []
  await f.service.poll()
  assert.equal(f.ends, undefined)
  await f.service.poll()
  assert.equal(f.ends.length, 1)
})
test('outpoint, ready state or an unrelated closing never unlocks a new attempt', async (t) => {
  for (const row of [
    { ...abort(), channel_outpoint: id(5) },
    { ...opening(), state: { state_name: 'ChannelReady' } },
    { ...abort(), pubkey: node(4) },
  ]) {
    const f = fixture(t)
    await f.service.poll()
    f.rows = [opening()]
    await f.service.poll()
    f.rows = []
    f.history = [row]
    await f.service.poll()
    f.restart()
    f.history = []
    await f.service.poll()
    await f.service.poll()
    assert.equal(f.ends, undefined)
  }
})

test('snapshots straddling an abort require a consistent next tick', async (t) => {
  const f = fixture(t)
  await f.service.poll()
  f.rows = [opening()]
  f.history = [abort()]
  await f.service.poll()
  assert.equal(f.ends, undefined)
  f.rows = []
  await f.service.poll()
  assert.equal(f.ends.length, 1)
})

test('single pilot accepts only the specified node once, including after restart', async (t) => {
  const f = fixture(t)
  f.pilotNode = () => '0x' + node(2)
  f.restart()
  await f.service.poll()
  assert.equal(f.checks.length, 0)
  f.rows = [pending(2), { ...pending(3), pubkey: node(2) }]
  await f.service.poll()
  f.restart()
  await f.service.poll()
  assert.equal(f.accepts.length, 1)
  assert.equal(f.checks.length, 1)
})

test('only correlated JSON-RPC refusals are definite', async (t) => {
  let reply = { jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Invalid params' } }
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  const call = rpc('http://127.0.0.1')
  await assert.rejects(call('accept_channel'), RpcRefusal)
  for (const fields of [
    { id: 2 },
    { error: { code: -32000, message: 'Request timeout' } },
    { result: null },
    { error: {} },
  ]) {
    const original = reply
    reply = { ...original, ...fields }
    await assert.rejects(call('accept_channel'), (e) => !(e instanceof RpcRefusal))
    reply = original
  }
})
test('refusals release slots only once absent from pending and history, keeping tombstones', async (t) => {
  const f = fixture(t)
  f.refused = true
  f.rows = [1, 2, 3, 4].map(pending)
  await f.service.poll()
  f.restart()
  f.refused = false
  await f.service.poll()
  assert.equal(f.accepts.length, 3)
  f.history = f.rows.slice(0, 3)
  f.rows = [pending(4)]
  await f.service.poll()
  assert.equal(f.accepts.length, 3)
  f.history = []
  await f.service.poll()
  f.rows = [1, 2, 3].map(pending)
  await f.service.poll()
  assert.equal(f.accepts.length, 4)
  assert.equal(f.accepts[3].temporary_channel_id, id(4))
})
test('lost accept replies retain all three slots after disappearance', async (t) => {
  const f = fixture(t)
  f.timeout = true
  for (const i of [1, 2, 3]) {
    f.rows = [pending(i)]
    await assert.rejects(f.service.poll())
  }
  f.restart()
  f.timeout = false
  f.rows = [pending(4)]
  await f.service.poll()
  assert.equal(f.accepts.length, 3)
})
test('shutting down channels do not occupy opening slots', async (t) => {
  const f = fixture(t)
  f.history = [4, 5, 6].map((i) => ({ ...pending(i), state: { state_name: 'ShuttingDown' } }))
  await f.service.poll()
  assert.equal(f.accepts.length, 1)
})
test('funded and closed are delivered in order, including lost replies and restarts', async (t) => {
  const f = fixture(t)
  await f.service.poll()
  f.rows = []
  f.history = [{ ...opening(), state: { state_name: 'ChannelReady' }, channel_outpoint: id(55) }]
  f.lost = true
  await f.service.poll()
  f.restart()
  f.lost = false
  await f.service.poll()
  await f.service.poll()
  f.history[0].state = { state_name: 'ShuttingDown' }
  await f.service.poll()
  f.history[0].state = { state_name: 'Closed', state_flags: 'COOPERATIVE' }
  f.lost = true
  await f.service.poll()
  f.restart()
  f.lost = false
  f.history = []
  await f.service.poll()
  await f.service.poll()
  assert.deepEqual(
    f.lifecycle,
    ['funded', 'funded', 'closed', 'closed'].map((path) => ({
      path,
      node: '0x' + node(1),
      temporaryId: id(1),
    })),
  )
  assert.equal(f.ends, undefined)
})
