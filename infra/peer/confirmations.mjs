import { rpc } from './acceptor.mjs'

// Each service owns its timer and in-flight guard. A slow RPC cannot queue more polls.
export function schedule(service, warning) {
  return setInterval(() => {
    service.poll().catch(() => console.warn(warning))
  }, 2000)
}

export function confirmations({ api, fiber = rpc('http://127.0.0.1:8227') }) {
  let busy = false
  async function inspect(paymentHash) {
    const result = await fiber('get_payment', [{ payment_hash: paymentHash }])
    if (result?.status !== 'Success' || result.payment_hash !== paymentHash) return
    const acknowledgement = await api('settled', { paymentHash })
    if (acknowledgement?.ok !== true) throw Error('Settlement not acknowledged')
  }

  return {
    async poll() {
      if (busy) return
      busy = true
      try {
        const { hashes } = await api('pending', {})
        if (!Array.isArray(hashes) || hashes.length > 20) throw Error('Invalid pending list')
        const valid = hashes.filter((h) => typeof h === 'string' && /^0x[0-9a-f]{64}$/.test(h))
        // The API owns retries. If an acknowledgement is lost, re-read the
        // payment only if the API still considers it dispatched.
        const results = await Promise.allSettled([...new Set(valid)].map(inspect))
        if (results.some((r) => r.status === 'rejected')) console.warn('Some payment checks are pending')
      } finally {
        busy = false
      }
    },
  }
}
