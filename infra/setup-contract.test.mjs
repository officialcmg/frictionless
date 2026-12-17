// Run with scripts/with-postgres.mjs from the repository root. No public RPC or production credentials.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ccc } from '@ckb-ccc/core'
import { testApp, person } from '../apps/api/test/helpers.ts'
import { internal as grantApi, worker } from './grants/worker.mjs'
import { internal as peerApi, acceptor } from './peer/acceptor.mjs'

test('real local API: signed grant before broadcast, both channel roles and final HTTP statuses', async (t) => {
  const server = await testApp()
  t.after(() => server.close())
  const url = await server.app.listen({ host: '127.0.0.1', port: 0 })
  const token = 't'.repeat(32)
  const grants = grantApi(url, token),
    channels = peerApi(url, token)
  const hash = () => ccc.hexFrom(randomBytes(32))
  const node = () => '0x02' + hash().slice(2)
  const hub = node(),
    tester = node(),
    researcher = node()
  for (const [kind, id] of [
    ['receive', tester],
    ['pay', researcher],
  ]) {
    const who = await person(server.app)
    assert.equal((await who.send('POST', '/me/setup', { kind, node: id })).status, 200)
  }
  const client = new ccc.ClientPublicTestnet({ url: 'http://127.0.0.1:1', fallbacks: [] })
  const key = hash()
  const lock = (await new ccc.SignerCkbPrivateKey(client, key).getRecommendedAddressObj()).script
  const previous = ccc.Transaction.from({ outputs: [{ lock, capacity: 900000000000n }] })
  const cell = ccc.Cell.from({ ...previous.getOutput(0), outPoint: { txHash: previous.hash(), index: 0 } })
  let sent
  client.findCellsByLock = async function* () {
    yield cell
  }
  client.getCellLiveNoCache = async () => cell
  client.getTransactionNoCache = async (h) =>
    h === previous.hash()
      ? { transaction: previous, status: 'committed' }
      : h === sent?.hash()
        ? { transaction: sent, status: 'committed' }
        : undefined
  const read = async () =>
    (await server.pool.query("select * from payment_setups where kind='receive' and node_id=$1", [tester]))
      .rows[0]
  client.sendTransactionNoCache = async (tx) => {
    const row = await read()
    assert.equal(row.grant_tx_hash, tx.hash())
    assert.equal(JSON.parse(row.grant_raw_tx).witnesses[0], tx.witnesses[0])
    assert.equal(row.grant_confirmed_at, null)
    assert.equal(sent, undefined)
    sent = tx
    return tx.hash()
  }
  const w = worker({ file: ':memory:', key, client, api: grants })
  t.after(() => w.close())
  await Promise.all([w.poll(), w.poll()])
  await w.poll()
  const row = await read()
  assert.ok(row.grant_confirmed_at)
  assert.equal((await grants(row.id + '/signed', { txHash: hash(), rawTx: '{}' })).conflict, true)
  const request = (pubkey, remote_balance) => ({
    pubkey,
    remote_balance,
    channel_id: hash(),
    is_acceptor: true,
    is_public: false,
    is_one_way: false,
    state: { state_name: 'NegotiatingFunding', state_flags: '' },
    local_balance: '0x0',
  })
  const rows = [request(tester, '0x0'), request(researcher, '0xba43b7400'), request(node(), '0x0')]
  const results = [],
    history = []
  const fiber = async (method, [arg] = []) => {
    if (method === 'node_info')
      return {
        pubkey: hub,
        auto_accept_channel_ckb_funding_amount: '0x0',
        default_funding_lock_script: {},
        chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606',
      }
    if (method === 'list_channels') return { channels: arg.only_pending ? rows : history }
    assert.equal(method, 'accept_channel')
    results.push(BigInt(arg.funding_amount))
    const channel_id = hash()
    history.push({
      ...rows.find((r) => r.channel_id === arg.temporary_channel_id),
      channel_id,
      state: { state_name: 'SigningCommitment' },
    })
    return { channel_id }
  }
  const ckb = async (method) =>
    method === 'get_live_cell'
      ? { status: 'live' }
      : {
          objects: [
            {
              out_point: { tx_hash: hash(), index: '0x0' },
              output: { capacity: 900000000000 },
              output_data: '0x',
            },
          ],
        }
  const service = acceptor({ file: ':memory:', api: channels, expectedNode: hub, fiber, ckb, allowPay: true })
  t.after(() => service.close())
  await service.poll()
  await service.poll()
  assert.deepEqual(results, [60000000000n, 10000000000n])
  const tmp = (await read()).temporary_id
  history[0].state = { state_name: 'Closed', state_flags: 'FUNDING_ABORTED' }
  rows.length = 0
  await service.poll()
  assert.equal((await read()).temporary_id, null)
  assert.ok(tmp)
  const payRow = async () =>
    (await server.pool.query("select * from payment_setups where kind='pay' and node_id=$1", [researcher]))
      .rows[0]
  const payId = (await payRow()).temporary_id
  assert.ok(payId)
  history[1].state = { state_name: 'ChannelReady' }
  await service.poll()
  assert.equal((await payRow()).channel_id, payId)
  history[1].state = { state_name: 'Closed', state_flags: 'COOPERATIVE' }
  await service.poll()
  assert.equal((await payRow()).channel_id, null)
  assert.equal((await payRow()).temporary_id, null)
  assert.equal(
    (await channels('check', { node: tester, temporaryId: hash(), fundingAmount: '10000000000' })).accept,
    true,
  )
  assert.equal(
    (await channels('accepted', { node: tester, temporaryId: hash(), channelId: hash() })).ok,
    true,
  )
})
