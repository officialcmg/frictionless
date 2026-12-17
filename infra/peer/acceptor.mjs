import { DatabaseSync } from 'node:sqlite'

const UNIT = 100_000_000n
const min = 100n * UNIT
const chain = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
const hash = (x) => /^0x[0-9a-f]{64}$/.test(x)
const normalize = (x) => '0x' + x.replace(/^0x/i, '').toLowerCase()

export function internal(url, token, scope = 'channels') {
  if (scope !== 'channels' && scope !== 'payments') throw Error('Invalid API scope')
  const base = new URL(url)
  if (
    !token ||
    base.username ||
    base.password ||
    base.origin !== url ||
    !(
      base.protocol === 'https:' ||
      (base.protocol === 'http:' &&
        (base.hostname.endsWith('.railway.internal') || base.hostname === '127.0.0.1'))
    )
  )
    throw Error('Invalid internal API configuration')
  return async (path, body) => {
    const response = await fetch(url + '/internal/' + scope + '/' + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (path === 'accepted' && response.status === 404) return { ok: true } // superseded
    if (!response.ok) throw Error('API unavailable')
    return response.json()
  }
}

// Only an explicit, correlated refusal is distinct from losing the RPC reply.
export class RpcRefusal extends Error {}

export function rpc(url) {
  return async (method, params = []) => {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const data = await response.json()
    if (
      response.ok &&
      data.jsonrpc === '2.0' &&
      data.id === 1 &&
      !Object.hasOwn(data, 'result') &&
      Number.isInteger(data.error?.code) &&
      typeof data.error.message === 'string' &&
      !/timed? ?out|deadline|transport|connection|lost reply|internal error/i.test(data.error.message)
    )
      throw new RpcRefusal('Peer refused request')
    if (!response.ok || data.error || !Object.hasOwn(data, 'result')) throw Error('RPC unavailable')
    return data.result
  }
}

// Count only confirmed, live plain CKB. A truncated indexer page can undercount, never overcount.
async function funded(ckb, script, threshold) {
  const { objects } = await ckb('get_cells', [
    { script, script_type: 'lock', script_search_mode: 'exact' },
    'desc',
    '0x40',
  ])
  let total = 0n
  const seen = new Set()
  for (const cell of objects) {
    const id = cell.out_point.tx_hash + ':' + cell.out_point.index
    if (seen.has(id) || cell.output.type || cell.output_data !== '0x') continue
    seen.add(id)
    const live = await ckb('get_live_cell', [cell.out_point, false, true])
    if (live.status !== 'live') continue
    total += BigInt(cell.output.capacity)
    if (total >= threshold) return true
  }
  return false
}

function waiting(c) {
  return (
    c.is_acceptor === true &&
    c.state.state_name === 'NegotiatingFunding' &&
    !c.state.state_flags &&
    !c.channel_outpoint
  )
}
function eligible(c) {
  return (
    waiting(c) &&
    !c.funding_udt_type_script &&
    hash(c.channel_id) &&
    /^(0x)?0[23][a-f0-9]{64}$/i.test(c.pubkey) &&
    BigInt(c.local_balance) === 0n &&
    /^0x[0-9a-f]+$/i.test(c.remote_balance)
  )
}

export function acceptor({
  file,
  api,
  expectedNode,
  allowPay = false,
  pilotNode,
  fiber = rpc('http://127.0.0.1:8227'),
  ckb = rpc('https://testnet.ckbapp.dev/'),
}) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS attempts (
      temporaryId TEXT PRIMARY KEY, node TEXT NOT NULL, channelId TEXT, notified INTEGER DEFAULT 0, tracking TEXT DEFAULT 'new'
    )`)
  const denied = new Set()
  let busy = false
  async function notify(row) {
    const { node, temporaryId, channelId } = row
    try {
      if ((await api('accepted', { node, temporaryId, channelId })).ok !== true) throw Error()
      db.prepare('UPDATE attempts SET notified=1 WHERE temporaryId=?').run(temporaryId)
    } catch {
      console.warn('Channel notification pending')
    }
  }
  // A missing pending row alone can mean success. Check the full history too.
  // Once funding is possible, never infer cancellation from disappearance.
  async function reconcile(pending, history, tracked) {
    const update = db.prepare('UPDATE attempts SET tracking=? WHERE temporaryId=?')
    for (const { node, temporaryId, channelId, tracking } of tracked) {
      const all = [...pending, ...history]
      if (tracking === 'refused') {
        // No final ID was returned. Keep the tombstone, never call accept again.
        if (!all.some((c) => c.channel_id === temporaryId)) update.run('released', temporaryId)
        continue
      }
      const matches = all.filter((c) => c.channel_id === channelId)
      if (matches.some((c) => normalize(c.pubkey) !== node)) {
        update.run('ambiguous', temporaryId)
        continue
      }
      const closing =
        matches.length &&
        matches.every(
          (c) =>
            c.state.state_name === 'Closed' && !/FUNDING_ABORTED|ABANDONED/.test(c.state.state_flags ?? ''),
        )
      const funded = matches.some(
        (c) =>
          c.channel_outpoint ||
          ['AwaitingChannelReady', 'ChannelReady', 'ShuttingDown'].includes(c.state.state_name),
      )
      if (tracking === 'funded' || tracking === 'reporting' || tracking === 'closing' || funded) {
        // Persist evidence before sending. Retry missed notifications in order, even across restart.
        try {
          if (tracking !== 'funded' && tracking !== 'closing') {
            update.run('reporting', temporaryId)
            if ((await api('funded', { node, temporaryId })).ok !== true) throw Error()
            update.run('funded', temporaryId)
          }
          if (closing || tracking === 'closing') {
            update.run('closing', temporaryId)
            if ((await api('closed', { node, temporaryId })).ok !== true) throw Error()
            update.run('closed', temporaryId)
          }
        } catch {
          console.warn('Channel lifecycle notification pending')
        }
        continue
      }
      // Older journals used protected for both outpoints and ambiguous observations.
      if (tracking === 'protected') continue
      if (
        matches.some(
          (c) =>
            !['NegotiatingFunding', 'CollaboratingFundingTx', 'SigningCommitment', 'Closed'].includes(
              c.state.state_name,
            ),
        )
      ) {
        update.run('protected', temporaryId)
        continue
      }
      const aborted =
        matches.length &&
        matches.every((c) => c.state.state_name === 'Closed' && c.state.state_flags === 'FUNDING_ABORTED')
      if (!aborted) {
        if (matches.length) {
          // Pending and historical queries can straddle a transition. Recheck next tick.
          if (matches.some((c) => c.state.state_name === 'Closed')) {
            if (matches.every((c) => c.state.state_name === 'Closed')) update.run('protected', temporaryId)
            continue
          }
          if (tracking !== 'seen') update.run('seen', temporaryId)
          continue
        }
        if (tracking === 'seen') update.run('missing', temporaryId)
        if (tracking !== 'missing') continue
      }
      try {
        if ((await api('ended', { node, temporaryId })).ok !== true) throw Error()
        update.run('ended', temporaryId)
      } catch {
        console.warn('Channel end notification pending')
      }
    }
  }
  async function tick() {
    const info = await fiber('node_info')
    if (
      info.chain_hash !== chain ||
      normalize(info.pubkey) !== expectedNode ||
      !info.default_funding_lock_script ||
      BigInt(info.auto_accept_channel_ckb_funding_amount) !== 0n
    )
      throw Error('Wrong peer')
    for (const row of db
      .prepare('SELECT * FROM attempts WHERE channelId IS NOT NULL AND notified=0 LIMIT 3')
      .all())
      await notify(row)
    const pending = (await fiber('list_channels', [{ only_pending: true }])).channels
    const candidates = pending.filter(eligible)
    const ids = new Set(candidates.map((c) => c.channel_id))
    for (const id of denied) if (!ids.has(id)) denied.delete(id)
    const tracked = db
      .prepare(
        "SELECT * FROM attempts WHERE tracking='refused' OR (channelId IS NOT NULL AND notified=1 AND tracking NOT IN ('ended','closed','ambiguous'))",
      )
      .all()
    if (!candidates.length && !tracked.length) return
    const live = (await fiber('list_channels', [{ include_closed: true }])).channels
    await reconcile(pending, live, tracked)
    if (!candidates.length) return
    const opening = new Set(
      [...pending, ...live]
        .filter(
          (c) => !waiting(c) && !['Closed', 'ChannelReady', 'ShuttingDown'].includes(c.state.state_name),
        )
        .map((c) => c.channel_id),
    )
    const byNode = new Map()
    for (const ch of [...live, ...pending]) {
      if (ch.state.state_name === 'Closed' || waiting(ch)) continue
      const node = normalize(ch.pubkey)
      if (!byNode.has(node)) byNode.set(node, new Set())
      byNode.get(node).add(ch.channel_id)
    }
    for (const row of db
      .prepare("SELECT node,temporaryId FROM attempts WHERE channelId IS NULL AND tracking != 'released'")
      .all()) {
      if (!byNode.has(row.node)) byNode.set(row.node, new Set())
      byNode.get(row.node).add(row.temporaryId)
    }
    // A lost accept response is never retried. Reserve its slot until an operator reconciles it.
    let count =
      opening.size +
      db
        .prepare("SELECT count(*) AS n FROM attempts WHERE channelId IS NULL AND tracking != 'released'")
        .get().n
    for (const c of candidates) {
      if (count >= 3) return
      const temporaryId = c.channel_id,
        node = normalize(c.pubkey)
      if (pilotNode && (pilotNode() !== node || db.prepare('SELECT 1 FROM attempts LIMIT 1').get())) continue
      if ((byNode.get(node)?.size ?? 0) >= 2) continue
      if (
        denied.has(temporaryId) ||
        db.prepare('SELECT 1 FROM attempts WHERE temporaryId=?').get(temporaryId)
      )
        continue
      // Pending RPC reports the remote amount after the mandatory CKB reserve.
      const fundingAmount = (BigInt(c.remote_balance) + min).toString()
      const tester = fundingAmount === String(min)
      if (fundingAmount.length > 18 || (!tester && !allowPay)) continue
      const floor = 1300n * UNIT + BigInt(count) * 601n * UNIT
      if (!(await funded(ckb, info.default_funding_lock_script, floor))) return
      const decision = await api('check', { node, temporaryId, fundingAmount })
      if (decision.accept !== true || decision.funding !== (tester ? '60000000000' : '10000000000')) {
        denied.add(temporaryId)
        continue
      }
      const current = (await fiber('list_channels', [{ only_pending: true }])).channels
      if (
        !current.some(
          (x) =>
            eligible(x) &&
            x.channel_id === temporaryId &&
            normalize(x.pubkey) === node &&
            x.remote_balance === c.remote_balance,
        )
      )
        continue
      if (
        !db.prepare('INSERT OR IGNORE INTO attempts(temporaryId,node) VALUES(?,?)').run(temporaryId, node)
          .changes
      )
        continue
      count++
      let channelId
      try {
        const reply = await fiber('accept_channel', [
          {
            temporary_channel_id: temporaryId,
            funding_amount: '0x' + BigInt(decision.funding).toString(16),
          },
        ])
        channelId = reply.channel_id
      } catch (error) {
        if (!(error instanceof RpcRefusal)) throw error
        db.prepare("UPDATE attempts SET tracking='refused' WHERE temporaryId=?").run(temporaryId)
        continue
      }
      if (!hash(channelId) || channelId === temporaryId) throw Error('Uncertain acceptance')
      db.prepare('UPDATE attempts SET channelId=? WHERE temporaryId=?').run(channelId, temporaryId)
      if (!byNode.has(node)) byNode.set(node, new Set())
      byNode.get(node).add(channelId)
      await notify({ node, temporaryId, channelId })
    }
  }
  return {
    async poll() {
      if (busy) return
      busy = true
      try {
        await tick()
      } finally {
        busy = false
      }
    },
    close: () => db.close(),
  }
}
