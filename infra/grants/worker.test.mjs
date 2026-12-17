import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { ccc } from '@ckb-ccc/core'
import { JsonRpcTransformers as rpc } from '@ckb-ccc/core/advanced'
import { internal, worker } from './worker.mjs'

async function fixture(t, balance = 20000n) {
  const temp = mkdtempSync(tmpdir() + '/grants-')
  const client = new ccc.ClientPublicTestnet({ url: 'http://127.0.0.1:1', fallbacks: [] })
  const key = ccc.hexFrom(randomBytes(32))
  const lock = (await new ccc.SignerCkbPrivateKey(client, key).getRecommendedAddressObj()).script
  const history = new Map()
  const state = { calls: [], broadcasts: [], time: Date.now(), builds: 0 }
  function commit(tx, index) {
    history.set(tx.hash(), { transaction: tx, status: 'committed' })
    state.cell = ccc.Cell.from({ ...tx.getOutput(index), outPoint: { txHash: tx.hash(), index } })
  }
  commit(ccc.Transaction.from({ outputs: [{ lock, capacity: balance * 100000000n }] }), 0)
  client.findCellsByLock = async function* () {
    state.builds++
    if (!state.indexLag) yield state.cell
  }
  client.findTransactionsByLock = async function* () {
    if (!state.otherSpend) return
    const other = ccc.Transaction.from({ inputs: [state.cell], outputs: [{ lock, capacity: 800000000000n }] })
    history.set(other.hash(), { transaction: other, status: 'committed' })
    yield { isInput: true, txHash: other.hash() }
  }
  client.requestor.request = async (method, [point, data, pool]) => {
    assert.equal(method, 'get_live_cell')
    assert.equal(point.tx_hash, state.cell.outPoint.txHash)
    assert.equal(data, false)
    assert.equal(pool, false)
    if (state.race) history.set(state.grant.txHash, { status: 'committed' })
    return { status: state.inputStatus }
  }
  client.getCellLiveNoCache = async () => state.cell
  client.getTransactionNoCache = async (hash) => history.get(hash)
  client.sendTransactionNoCache = async (tx) => {
    const raw = JSON.stringify(rpc.transactionFrom(tx))
    assert.equal(state.grant.rawTx, raw)
    assert.equal(state.grant.txHash, tx.hash())
    state.broadcasts.push(raw)
    if (state.drop) throw Error('lost broadcast')
    if (state.reject) {
      history.set(tx.hash(), { status: 'rejected' })
      return tx.hash()
    }
    commit(tx, 1)
    if (state.lost) throw Error('lost reply')
    return tx.hash()
  }
  state.next = async () => {
    const address = await new ccc.SignerCkbPrivateKey(client, randomBytes(32)).getRecommendedAddress()
    state.grant = { id: randomUUID(), address, amount: '22500000000', rawTx: null, txHash: null }
  }
  await state.next()
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer local-token')
    assert.equal(req.method, 'POST')
    let input = ''
    for await (const chunk of req) input += chunk
    const body = JSON.parse(input)
    const g = state.grant
    const action = req.url.split('/').pop()
    state.calls.push(action)
    if (action === 'lease') return res.end(JSON.stringify({ grant: g }))
    assert.equal(req.url, '/internal/grants/' + g.id + '/' + action)
    if (action === 'signed') {
      if (state.conflict) return res.writeHead(409).end()
      if (state.before) return res.writeHead(503).end()
      if (g.txHash && (g.txHash !== body.txHash || g.rawTx !== body.rawTx)) return res.writeHead(409).end()
      Object.assign(g, body)
      if (state.after) return res.writeHead(503).end()
    } else if (action === 'confirmed') {
      assert.equal(body.txHash, g.txHash)
      assert.equal(history.get(g.txHash).status, 'committed')
      state.grant = null
    } else {
      assert.equal(action, 'failed')
      assert.equal(g.txHash, null)
      state.grant = null
    }
    res.end('{"ok":true}')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const api = internal('http://127.0.0.1:' + server.address().port, 'local-token')
  state.restart = (name = 'journal') => {
    state.service?.close()
    state.service = worker({
      client,
      key,
      api,
      file: temp + '/' + name,
      now: () => state.time,
      pilotGrant: state.pilotGrant,
    })
  }
  state.restart()
  state.poll = () => state.service.poll()
  t.after(() => {
    state.service.close()
    server.close()
    rmSync(temp, { recursive: true })
  })
  return state
}

test('parallel polling leases once and saves complete signed transaction before broadcast', async (t) => {
  const f = await fixture(t)
  await Promise.all([f.poll(), f.poll()])
  assert.deepEqual(f.calls, ['lease', 'signed'])
  assert.equal(f.broadcasts.length, 1)
  const tx = rpc.transactionTo(JSON.parse(f.broadcasts[0]))
  assert.equal(tx.outputs[0].capacity, 22500000000n)
  assert.equal(tx.outputs[1].capacity, 1977500000000n - 464n)
  await f.poll()
  assert.equal(f.grant, null)
})
for (const point of ['before', 'after', 'drop', 'lost']) {
  test('restarts after ' + point + ' without rebuilding or double spending', async (t) => {
    const f = await fixture(t)
    f[point] = true
    await assert.rejects(f.poll())
    if (point === 'before' || point === 'after') assert.equal(f.broadcasts.length, 0)
    f[point] = false
    f.restart()
    await f.poll()
    if (f.grant) await f.poll()
    assert.equal(f.builds, 1)
    assert.equal(f.grant, null)
    assert.equal(f.broadcasts.length, point === 'drop' ? 2 : 1)
    assert.equal(new Set(f.broadcasts).size, 1)
  })
}
test('API-only recovery validates saved bytes and destination', async (t) => {
  const f = await fixture(t)
  f.after = true
  await assert.rejects(f.poll())
  f.after = false
  f.restart('new')
  const original = f.grant.rawTx
  const tampered = JSON.parse(original)
  tampered.witnesses[0] = '0x00'
  f.grant.rawTx = JSON.stringify(tampered)
  await assert.rejects(f.poll())
  assert.equal(f.broadcasts.length, 0)
  f.grant.rawTx = original
  await f.poll()
  assert.deepEqual(f.broadcasts, [original])
  assert.equal(f.builds, 1)
})
test('reject invalid addresses, mainnet prefix, non-225 amount and insufficient change', async (t) => {
  const f = await fixture(t, 5225n)
  for (const override of [
    { address: 'ckt1invalid' },
    { address: 'ckb1invalid' },
    { amount: '22500000001' },
  ]) {
    await f.next()
    Object.assign(f.grant, override)
    await f.poll()
    assert.equal(f.calls.at(-1), 'failed')
  }
  await f.next()
  await f.poll()
  assert.equal(f.calls.at(-1), 'lease')
  assert.equal(f.broadcasts.length, 0)
})
test('a second grant waits for the first change cell to appear in the indexer', async (t) => {
  const f = await fixture(t)
  await f.poll()
  const first = f.grant.txHash
  await f.poll()
  await f.next()
  const second = f.grant.id
  f.indexLag = true
  await f.poll()
  assert.equal(f.grant.id, second)
  assert.equal(f.grant.txHash, null)
  assert.equal(f.broadcasts.length, 1)
  f.time += 120001
  f.indexLag = false
  await f.poll()
  await f.poll()
  assert.equal(f.grant, null)
  assert.equal(f.broadcasts.length, 2)
  assert.equal(rpc.transactionTo(JSON.parse(f.broadcasts[1])).inputs[0].previousOutput.txHash, first)
  assert.deepEqual(f.calls, [
    'lease',
    'signed',
    'signed',
    'confirmed',
    'lease',
    'lease',
    'signed',
    'signed',
    'confirmed',
  ])
})
test('rolling daily limit survives restart', async (t) => {
  const f = await fixture(t)
  for (let n = 0; n < 40; n++) {
    await f.next()
    await f.poll()
    await f.poll()
  }
  f.restart()
  await f.next()
  await f.poll()
  assert.equal(f.broadcasts.length, 40)
  f.time += 86400001
  await f.poll()
  assert.equal(f.broadcasts.length, 41)
})

test('409 on signed is final, never broadcasts and returns to leasing', async (t) => {
  const f = await fixture(t)
  f.conflict = true
  await f.poll()
  f.restart()
  await f.poll()
  assert.deepEqual(f.calls, ['lease', 'signed', 'lease'])
  assert.equal(f.broadcasts.length, 0)
  f.conflict = false
  await f.next()
  await f.poll()
  assert.equal(f.broadcasts.length, 1)
})

test('single pilot refuses other leases and stops after the selected grant', async (t) => {
  const f = await fixture(t)
  let permitted = ''
  f.pilotGrant = () => permitted
  f.restart()
  await f.poll()
  assert.deepEqual(f.calls, [])
  permitted = randomUUID()
  await f.poll()
  assert.deepEqual(f.calls, ['lease'])
  permitted = f.grant.id
  await f.poll()
  await f.poll()
  f.restart()
  await f.next()
  permitted = f.grant.id
  await f.poll()
  assert.equal(f.broadcasts.length, 1)
  assert.equal(f.calls.at(-1), 'confirmed')
})

test('rejected tx waits on unknown input then rebroadcasts only saved bytes on live input', async (t) => {
  const f = await fixture(t)
  f.reject = true
  await f.poll()
  f.restart()
  f.reject = false
  f.inputStatus = 'unknown'
  await f.poll()
  assert.equal(f.broadcasts.length, 1)
  f.inputStatus = 'live'
  await f.poll()
  await f.poll()
  assert.equal(f.builds, 1)
  assert.deepEqual(f.broadcasts, [f.broadcasts[0], f.broadcasts[0]])
  assert.equal(f.grant, null)
})
test('spent input quarantines rejected grant permanently and allows next lease', async (t) => {
  const f = await fixture(t)
  f.reject = true
  await f.poll()
  f.inputStatus = 'dead'
  await f.poll()
  f.restart()
  await f.poll()
  assert.equal(f.broadcasts.length, 1)
  assert.equal(f.calls.at(-1), 'lease')
  assert.ok(!f.calls.includes('confirmed'))
  await f.next()
  f.reject = false
  await f.poll()
  await f.poll()
  assert.equal(f.grant, null)
  assert.equal(f.broadcasts.length, 2)
})
test('commit racing a dead input check is confirmed without rebroadcast', async (t) => {
  const f = await fixture(t)
  f.reject = true
  await f.poll()
  f.inputStatus = 'dead'
  f.race = true
  await f.poll()
  await f.poll()
  assert.equal(f.grant, null)
  assert.equal(f.broadcasts.length, 1)
})

test('unknown cell with a different committed spend is quarantined', async (t) => {
  const f = await fixture(t)
  f.reject = true
  await f.poll()
  f.inputStatus = 'unknown'
  f.otherSpend = true
  await f.poll()
  await f.poll()
  assert.equal(f.calls.at(-1), 'lease')
  assert.equal(f.broadcasts.length, 1)
  assert.ok(!f.calls.includes('confirmed'))
})
