// Optional read-only preparation for the offline loopback test. Never load a wallet.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { rpc } from './acceptor.mjs'

const { CKB_FIXTURES: dir, FNN_TEMPLATE: template } = process.env
if (!dir || !template) throw Error('Set CKB_FIXTURES and FNN_TEMPLATE')
const chain = rpc('https://testnet.ckbapp.dev/')
mkdirSync(dir, { recursive: true })
async function save(method, params = [], suffix = 'testnet') {
  const result = await chain(method, params)
  writeFileSync(dir + '/' + method + '-' + suffix, JSON.stringify(result))
  return result
}
await save('get_block_by_number', ['0x0'])
const tip = await save('get_tip_header')
await save('get_epoch_by_number', ['0x' + (BigInt(tip.epoch) & 0xffffffn).toString(16)])
for (const method of ['get_tip_block_number', 'get_indexer_tip', 'get_consensus']) await save(method)
const config = readFileSync(template, 'utf8')
let index = 0
for (const [, code_hash, args] of config.matchAll(
  /type_id:\s+code_hash: (0x\w+)\s+hash_type: type\s+args: (0x\w+)/g,
)) {
  const script = { code_hash, hash_type: 'type', args }
  await save(
    'get_cells',
    [{ script, script_type: 'type', script_search_mode: 'exact', with_data: false }, 'desc', '0x1'],
    String(index++),
  )
}
if (index < 2) throw Error('Missing contract dependencies in testnet template')
