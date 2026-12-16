import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { ccc } from "@ckb-ccc/core";
import { randomBytes } from "node:crypto";
const a = new ccc.SignerCkbPrivateKey(
  new ccc.ClientPublicTestnet(),
  randomBytes(32),
);
const msg = "Frictionless localhost " + randomBytes(32).toString("hex");
const sig = await a.signMessage(msg);
assert(await ccc.Signer.verifyMessage(msg, sig));
assert(!(await ccc.Signer.verifyMessage(msg + "!", sig)));
const db = new DatabaseSync(":memory:");
db.exec(
  "create table ledger(id text primary key, amount integer, state text, hash text unique);create table challenges(n text primary key);",
);
db.prepare("insert into challenges values (?)").run(msg);
const redeem = db.prepare("delete from challenges where n=?");
assert.equal(redeem.run(msg).changes, 1);
assert.equal(redeem.run(msg).changes, 0);
const reserve = db.prepare(
  "insert into ledger select ?,?,'reserved',null where (select coalesce(sum(amount),0) from ledger where state != 'void') + ? <= 400 on conflict do nothing",
);
const begin = db.prepare(
  "update ledger set state='pending',hash=? where id=? and state='reserved'",
);
const finish = db.prepare(
  "update ledger set state='paid' where id=? and state='pending' and hash=? and ?='Success' and ?='Paid'",
);
assert.equal(reserve.run("base", 300, 300).changes, 1);
assert.equal(begin.run("a", "base").changes, 1);
assert.equal(begin.run("b", "base").changes, 0);
assert.equal(reserve.run("overflow", 101, 101).changes, 0);
assert.equal(finish.run("base", "a", "Success", "Open").changes, 0);
assert.equal(finish.run("base", "b", "Success", "Paid").changes, 0);
assert.equal(finish.run("base", "a", "Success", "Paid").changes, 1);
assert.equal(finish.run("base", "a", "Success", "Paid").changes, 0);
assert.equal(reserve.run("extra", 100, 100).changes, 1);
assert.throws(() => begin.run("a", "extra"), /UNIQUE/);
assert.equal(begin.run("b", "extra").changes, 1);
assert.equal(finish.run("extra", "b", "Success", "Paid").changes, 1);
console.log(
  "Offline signature, replay, cap, duplicate and settlement checks passed",
);
