# Testnet grant wallet

Use this wallet for the Frictionless Railway peer and channel setup for our own test accounts. The balance is a funding limit, not a spending target. Record each transfer below. Exclude addresses, keys, transaction hashes and user identifiers.

| Date (EAT) | Purpose | Amount (test CKB) | Wallet fee (test CKB) | Confirmed balance (test CKB) |
| --- | --- | ---: | ---: | ---: |
| 17 Dec 2026 | Incoming deposit for node setup | +100,000 | 0 | 100,000 |
| 17 Dec 2026 | One plain cell for the tester-initiated channel trial | −225 | 0.00000464 | 99,774.99999536 |
| 17 Dec 2026 | One plain cell for the creator’s private channel setup | −1,000 | 0.00000464 | 98,774.99999072 |
| 17 Dec 2026 | One automatic grant for the isolated tester pilot | −225 | 0.00000464 | 98,549.99998608 |

The peer's earlier 10,000 test CKB faucet grant is separate. The first two tester-initiated negotiations ended without settlement. The [verified private channel](../docs/PEER-PROOF.md#verified-private-channel--17-december-2026) used existing balances only.

| Date (EAT) | Source and purpose | Amount (test CKB) | Fee share (test CKB) | Remaining on-chain balance |
| --- | --- | ---: | ---: | ---: |
| 17 Dec 2026 | Tester channel contribution | 100 | 0.00000464 | 124.99999536 |
| 17 Dec 2026 | Peer channel contribution | 600 | 0.00000246 | 9,399.99999754 |
| 17 Dec 2026 | Tester node reserve | 62 | 0.00009280 | 62.99990256 |

The tester and peer shared one funding transaction. Total network fees across funding and reserve were 0.00009990 CKB. The reserve is separate from fees. The creator setup below was separately approved.

| Date (EAT) | Source and purpose | Amount (test CKB) | Fee share (test CKB) | Remaining on-chain balance |
| --- | --- | ---: | ---: | ---: |
| 17 Dec 2026 | Creator channel contribution | 600 | 0.00000464 | 399.99999536 |
| 17 Dec 2026 | Peer channel contribution | 100 | 0.00000246 | 9,299.99999508 |

The creator channel reached ready. The separate 62 CKB reserve was displayed but did not transfer. No reserve fee was charged.

| Date (EAT) | Single tester pilot | Amount (test CKB) | Fee share (test CKB) | Remaining on-chain balance |
| --- | --- | ---: | ---: | ---: |
| 17 Dec 2026 | Pilot tester channel contribution | 100 | 0.00000464 | 124.99999536 |
| 17 Dec 2026 | Peer channel contribution | 600 | 0.00000246 | 8,699.99999262 |
| 17 Dec 2026 | Pilot tester node reserve | 62 | 0.00009280 | 62.99990256 |
