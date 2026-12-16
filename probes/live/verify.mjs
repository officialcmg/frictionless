import {ccc} from '@ckb-ccc/core'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const origin='http://localhost:5173'
const signer=new ccc.SignerCkbPrivateKey(new ccc.ClientPublicTestnet(),randomBytes(32))
const request=(path,data={},role='tester',from=origin)=>fetch(origin+'/'+path,{method:'POST',headers:{origin:from,'Content-Type':'application/json'},body:JSON.stringify({app:'keyway_fixture',role,...data})})
async function issue(){
 const message=await(await request('challenge')).text()
 return {message,signature:await signer.signMessage(message)}
}
const x=await issue()
assert.equal((await request('verify',x)).status,200)
assert.equal((await request('verify',x)).status,401)
assert.equal((await request('verify',await issue(),'creator')).status,401)
assert.equal((await request('challenge',{},'creator','https://invalid.example')).status,403)
const bad=await issue()
bad.message+='!'
assert.equal((await request('verify',bad)).status,401)
console.log('Local CCC proof accepted, replay, role substitution, bad origin and tampering rejected.')

