import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { ccc } from '@ckb-ccc/core'
import { JsonRpcTransformers as rpc } from '@ckb-ccc/core/advanced'

const CKB = 100_000_000n
const amount = 225n * CKB
const floor = 5000n * CKB
const day = 86_400_000
const validId = (id) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
const requireSafe = (value) => {
  if (!value) throw Error('Grant verification failed')
}

export function internal(url, token) {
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
    throw Error('Invalid API configuration')
  return async (path, body) => {
    const r = await fetch(url + '/internal/grants/' + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (path.endsWith('/signed') && r.status === 409) return { conflict: true }
    if (!r.ok) throw Error('Grant API refused request')
    return r.json()
  }
}

export function worker({
  file,
  api,
  key,
  now = Date.now,
  pilotGrant,
  client = new ccc.ClientPublicTestnet({ url: 'https://testnet.ckbapp.dev/', fallbacks: [] }),
}) {
  requireSafe(client.addressPrefix === 'ckt' && /^(0x)?[0-9a-f]{64}$/i.test(key))
  const signer = new ccc.SignerCkbPrivateKey(client, key.startsWith('0x') ? key : '0x' + key)
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS grants (
      id TEXT PRIMARY KEY, address TEXT UNIQUE NOT NULL, txHash TEXT UNIQUE NOT NULL,
      rawTx TEXT NOT NULL, signed INTEGER NOT NULL, created INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON grants(done) WHERE done=0;`)
  let busy = false
  const daily = () => db.prepare('SELECT COUNT(*) AS n FROM grants WHERE created>?').get(now() - day).n
  async function post(id, name, body) {
    requireSafe((await api(id + '/' + name, body)).ok === true)
  }
  async function locks(address) {
    if (typeof address !== 'string' || !address.startsWith('ckt1') || address.length > 180) return
    const source = (await signer.getRecommendedAddressObj()).script
    let target
    try {
      target = (await ccc.Address.fromString(address, client)).script
    } catch {
      return
    }
    if (
      target.codeHash !== source.codeHash ||
      target.hashType !== source.hashType ||
      target.args.length !== 42 ||
      target.eq(source)
    )
      return
    return { source, target }
  }
  // One treasury change cell funds the next grant. Never sign a child of an unconfirmed transfer.
  async function build({ source, target }) {
    for await (const cell of client.findCellsByLock(source, undefined, true)) {
      const { capacity, type, lock } = cell.cellOutput
      if (!lock.eq(source) || type || cell.outputData !== '0x' || capacity < amount + floor) continue
      const previous = await client.getTransactionNoCache(cell.outPoint.txHash)
      if (previous?.status !== 'committed') continue
      const live = await client.getCellLiveNoCache(cell.outPoint, true, true)
      if (
        !live ||
        live.cellOutput.capacity !== capacity ||
        !live.cellOutput.lock.eq(source) ||
        live.cellOutput.type ||
        live.outputData !== '0x'
      )
        continue
      const tx = ccc.Transaction.from({
        inputs: [cell],
        outputs: [
          { lock: target, capacity: amount },
          { lock: source, capacity: capacity - amount },
        ],
      })
      await signer.prepareTransaction(tx)
      const fee = BigInt(tx.toBytes().length + 4) // 1,000 shannons per kB
      if (fee > 100_000n || capacity - amount - fee < floor) continue
      tx.outputs[1].capacity -= fee
      return { rawTx: JSON.stringify(rpc.transactionFrom(tx)), txHash: tx.hash() }
    }
  }
  async function validate(row, { target, source }) {
    requireSafe(typeof row.rawTx === 'string' && row.rawTx.length <= 20000)
    const tx = rpc.transactionTo(JSON.parse(row.rawTx))
    requireSafe(
      tx.hash() === row.txHash &&
        tx.inputs.length === 1 &&
        tx.outputs.length === 2 &&
        tx.witnesses.length === 1 &&
        tx.outputsData.length === 2 &&
        tx.outputsData.every((d) => d === '0x') &&
        tx.outputs.every((o) => !o.type) &&
        tx.outputs[0].lock.eq(target) &&
        tx.outputs[0].capacity === amount &&
        tx.outputs[1].lock.eq(source) &&
        tx.outputs[1].capacity >= floor,
    )
    const prev = await tx.inputs[0].getCell(client)
    requireSafe(prev.cellOutput.lock.eq(source) && !prev.cellOutput.type && prev.outputData === '0x')
    const fee = prev.cellOutput.capacity - amount - tx.outputs[1].capacity
    requireSafe(fee === BigInt(tx.toBytes().length + 4) && fee <= 100_000n)
    // The CKB signing digest includes a zero-filled lock, not the completed signature.
    const unsigned = tx.clone()
    await unsigned.prepareSighashAllWitness(source, 65, client)
    const info = await unsigned.getSignHashInfo(source, client)
    const signature = tx.getWitnessArgsAt(0)?.lock
    requireSafe(
      info && signature && ccc.recoverMessageSecp256k1(info.message, signature) === signer.publicKey,
    )
    return tx
  }
  // Some CKB indexers return unknown for spent cells. Require a different
  // committed transaction consuming this exact input before treating that as spent.
  async function spentElsewhere(tx) {
    const point = tx.inputs[0].previousOutput
    for await (const entry of client.findTransactionsByLock(tx.outputs[1].lock, null, false, 'desc', 32)) {
      if (entry.txHash === point.txHash) break
      if (!entry.isInput || entry.txHash === tx.hash()) continue
      const other = await client.getTransactionNoCache(entry.txHash)
      if (
        other?.status === 'committed' &&
        other.transaction.inputs.some(
          (i) => i.previousOutput.txHash === point.txHash && i.previousOutput.index === point.index,
        )
      )
        return true
    }
    return false
  }
  async function tick() {
    let row = db.prepare('SELECT * FROM grants WHERE done=0').get()
    const permitted = pilotGrant?.()
    if (pilotGrant && (!validId(permitted) || (row && row.id !== permitted))) return
    if (!row) {
      if (pilotGrant && db.prepare('SELECT 1 FROM grants LIMIT 1').get()) return
      if (daily() >= 40) return
      const { grant } = await api('lease', {})
      if (!grant) return
      const { id, address, rawTx, txHash } = grant
      if (pilotGrant && permitted !== id) return
      requireSafe(validId(id))
      const saved = rawTx !== null || txHash !== null
      const scripts = await locks(address)
      if (!scripts || grant.amount !== String(amount)) {
        if (saved) throw Error('Refusing inconsistent saved grant')
        return post(id, 'failed', { reason: 'Invalid testnet grant terms' })
      }
      const known = db.prepare('SELECT * FROM grants WHERE id=? OR address=?').get(id, address)
      if (known?.done === 3) return // Spent input. Never sign a replacement or report confirmation.
      if (known?.done === 2) {
        // Never rebuild a conflicting grant. A re-lease may provide the API's winning transaction.
        if (!saved || known.id !== id || known.address !== address || known.txHash === txHash) return
        await validate(grant, scripts)
        db.prepare('UPDATE grants SET rawTx=?,txHash=?,done=0 WHERE id=?').run(rawTx, txHash, id)
        return
      }
      if (known) {
        requireSafe(
          known.id === id &&
            known.address === address &&
            known.done &&
            (!saved || (known.txHash === txHash && known.rawTx === rawTx)),
        )
        return post(id, 'confirmed', { txHash: known.txHash })
      }
      const draft = saved ? { rawTx, txHash } : await build(scripts)
      // A confirmed change cell can still be missing from the indexer. Let the lease expire.
      if (!draft) return
      if (saved) await validate(draft, scripts)
      row = { id, address, ...draft, signed: Number(saved) }
      // Pin the exact input, outputs, dependencies and fee BEFORE signing.
      // Even a crash during signing cannot cause a new transaction to be built.
      db.prepare('INSERT INTO grants(id,address,txHash,rawTx,signed,created) VALUES(?,?,?,?,?,?)').run(
        id,
        address,
        row.txHash,
        row.rawTx,
        row.signed,
        now(),
      )
    }
    if (!row.signed) {
      const draft = rpc.transactionTo(JSON.parse(row.rawTx))
      requireSafe(draft.hash() === row.txHash)
      const signed = await signer.signOnlyTransaction(draft)
      requireSafe(signed.hash() === row.txHash)
      row.rawTx = JSON.stringify(rpc.transactionFrom(signed))
      requireSafe(
        db.prepare('UPDATE grants SET rawTx=?,signed=1 WHERE id=? AND signed=0').run(row.rawTx, row.id)
          .changes === 1,
      )
    }
    const { id, txHash, rawTx } = row
    const tx = await validate(row, await locks(row.address))
    const result = await api(id + '/signed', { txHash, rawTx })
    if (result.conflict) {
      db.prepare('UPDATE grants SET done=2 WHERE id=?').run(id)
      console.warn('Grant signing conflict. Transaction quarantined.')
      return
    }
    requireSafe(result.ok === true)
    const status = (await client.getTransactionNoCache(txHash))?.status
    if (status === 'committed') {
      await post(id, 'confirmed', { txHash })
      db.prepare('UPDATE grants SET done=1 WHERE id=?').run(id)
    } else if (status === 'rejected') {
      // The high-level cell helper folds dead and unknown into the same value.
      // Exclude mempool spends and recheck the hash to avoid racing our own confirmation.
      const point = rpc.outPointFrom(tx.inputs[0].previousOutput)
      const live = await client.requestor.request('get_live_cell', [point, false, false])
      if (live.status === 'dead' || (live.status === 'unknown' && (await spentElsewhere(tx)))) {
        if ((await client.getTransactionNoCache(txHash))?.status !== 'rejected') return
        db.prepare('UPDATE grants SET done=3 WHERE id=?').run(id)
        console.warn('Rejected grant input already spent. Transaction quarantined.')
      } else if (live.status === 'live') {
        requireSafe((await client.sendTransaction(tx)) === txHash)
      }
    } else if (!status || status === 'unknown') {
      requireSafe((await client.sendTransaction(tx)) === txHash)
    } else if (!['pending', 'proposed'].includes(status)) {
      throw Error('Signed transaction needs reconciliation')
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

if (import.meta.main) {
  process.umask(0o077)
  const { API_URL, INTERNAL_TOKEN, GRANT_WALLET_KEY, RAILWAY_VOLUME_MOUNT_PATH } = process.env
  if (RAILWAY_VOLUME_MOUNT_PATH !== '/data') throw Error('Persistent grant volume required')
  const service = worker({
    file: '/data/grants.sqlite',
    api: internal(API_URL, INTERNAL_TOKEN),
    key: GRANT_WALLET_KEY,
    pilotGrant:
      process.env.SINGLE_PILOT === 'true'
        ? () => (existsSync('/data/pilot-grant') ? readFileSync('/data/pilot-grant', 'utf8').trim() : '')
        : undefined,
  })
  for (;;) {
    try {
      await service.poll()
    } catch {
      console.error('Grant paused. Check API, transaction status and journal.')
    }
    await delay(3000)
  }
}
