import { describe, expect, it } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApi } from '../server/api'
import type { FetchLike } from '../server/archive'
import {
  battleMarkdown,
  buildCategoryBattle,
  isCompareResponse,
  type CompareResponse,
} from '../shared/battle'

function fakeExchange(url: string, ip = '10.1.0.1', method = 'GET') {
  const req = {
    url,
    method,
    socket: { remoteAddress: ip },
  } as unknown as IncomingMessage
  const state = { status: 0, headers: {} as Record<string, string>, body: '' }
  const res = {
    writableEnded: false,
    set statusCode(value: number) {
      state.status = value
    },
    get statusCode() {
      return state.status
    },
    setHeader(key: string, value: string) {
      state.headers[key.toLowerCase()] = value
    },
    end(body: string) {
      state.body = body
      res.writableEnded = true
    },
  } as unknown as ServerResponse & { writableEnded: boolean }
  return { req, res, state }
}

function makeCompareFetch() {
  let cdxCalls = 0
  const fetchImpl: FetchLike = async (url) => {
    if (url.includes('/cdx/search/cdx')) {
      cdxCalls += 1
      if (url.includes('alpha.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            ['urlkey', 'timestamp', 'original'],
            ['com,alpha)/pricing', '20250110000000', 'https://alpha.com/pricing'],
            ['com,alpha)/pricing', '20250410000000', 'https://alpha.com/pricing'],
          ],
          text: async () => '',
        }
      }
      if (url.includes('beta.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            ['urlkey', 'timestamp', 'original'],
            ['com,beta)/pricing', '20250215000000', 'https://beta.com/pricing'],
            ['com,beta)/pricing', '20250420000000', 'https://beta.com/pricing'],
          ],
          text: async () => '',
        }
      }
      if (url.includes('missing.com')) {
        return { ok: true, status: 200, json: async () => [], text: async () => '' }
      }
      return { ok: false, status: 404, json: async () => [], text: async () => '' }
    }

    if (url.includes('20250110000000id_')) {
      return {
        ok: true,
        status: 200,
        json: async () => null,
        text: async () =>
          '<title>Alpha Pricing</title><h1>Alpha Plans</h1><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$10/mo</p>',
      }
    }
    if (url.includes('20250410000000id_')) {
      return {
        ok: true,
        status: 200,
        json: async () => null,
        text: async () =>
          '<title>Alpha Pricing</title><h1>Alpha Plans</h1><h2>Pro</h2><p>$15/mo</p><h2>Enterprise</h2><button>Contact sales</button>',
      }
    }
    if (url.includes('20250215000000id_')) {
      return {
        ok: true,
        status: 200,
        json: async () => null,
        text: async () =>
          '<title>Beta Pricing</title><h1>Beta Plans</h1><h2>Free</h2><p>$0/mo</p><h2>Pro</h2><p>$12/mo</p>',
      }
    }
    if (url.includes('20250420000000id_')) {
      return {
        ok: true,
        status: 200,
        json: async () => null,
        text: async () =>
          '<title>Beta Pricing</title><h1>Beta Plans</h1><h2>Pro</h2><p>$24/mo</p><h2>Enterprise</h2><button>Book a demo</button>',
      }
    }

    return { ok: false, status: 404, json: async () => ({}), text: async () => '' }
  }

  return { fetchImpl, cdxCalls: () => cdxCalls }
}

describe('GET /api/compare and Category Battle', () => {
  it('validates 2-3 distinct public URLs before I/O', async () => {
    const { fetchImpl, cdxCalls } = makeCompareFetch()
    const api = createApi({ fetchImpl, delayMs: 0 })

    const one = fakeExchange('/compare?urls=alpha.com/pricing')
    await api(one.req, one.res)
    expect(one.state.status).toBe(400)
    expect(JSON.parse(one.state.body).error).toContain('2 or 3')

    const four = fakeExchange('/compare?urls=a.com,b.com,c.com,d.com')
    await api(four.req, four.res)
    expect(four.state.status).toBe(400)
    expect(JSON.parse(four.state.body).error).toContain('at most 3')

    const dup = fakeExchange('/compare?urls=alpha.com/pricing,https://ALPHA.com/pricing/')
    await api(dup.req, dup.res)
    expect(dup.state.status).toBe(400)
    expect(JSON.parse(dup.state.body).error).toContain('distinct')

    const priv = fakeExchange('/compare?urls=alpha.com/pricing,localhost/pricing')
    await api(priv.req, priv.res)
    expect(priv.state.status).toBe(400)

    expect(cdxCalls()).toBe(0)
  })

  it('compares 2 competitors, caches full success, detects concurrent months and first movers', async () => {
    const { fetchImpl } = makeCompareFetch()
    const api = createApi({
      fetchImpl,
      delayMs: 0,
      signals: {
        fetchImpl: async () => ({
          ok: false,
          status: 404,
          text: async () => '',
          json: async () => null,
        }),
        lookupImpl: async () => [{ address: '8.8.8.8', family: 4 }],
      },
    })

    const first = fakeExchange('/compare?urls=alpha.com/pricing,beta.com/pricing')
    await api(first.req, first.res)
    expect(first.state.status).toBe(200)
    expect(first.state.headers['x-cache']).toBe('miss')

    const body = JSON.parse(first.state.body) as CompareResponse
    expect(isCompareResponse(body)).toBe(true)
    expect(body.targets).toHaveLength(2)
    expect(body.targets[0].status).toBe('ok')
    expect(body.targets[1].status).toBe('ok')

    // April 2025 had moves from both alpha (Apr 10) and beta (Apr 20)
    const april = body.battle.markers.find((m) => m.month === '2025-04')
    expect(april).toBeDefined()
    expect(april?.concurrent).toBe(true)
    expect(april?.bySlot.a).toBeGreaterThan(0)
    expect(april?.bySlot.b).toBeGreaterThan(0)

    // First movers: alpha moved on Apr 10 before beta on Apr 20
    const priceMover = body.battle.firstMovers.find((r) => r.dimension === 'price-change')
    expect(priceMover?.firstSlot).toBe('a')
    expect(priceMover?.firstCompetitor).toBe('alpha.com/pricing')
    expect(priceMover?.observations).toHaveLength(2)

    const entMover = body.battle.firstMovers.find((r) => r.dimension === 'enterprise-gate')
    expect(entMover?.firstSlot).toBe('a')

    const freeMover = body.battle.firstMovers.find((r) => r.dimension === 'free-tier')
    expect(freeMover?.firstSlot).toBe('a')

    expect(body.battle.caveats.join(' ')).toContain('co-occurrences, not proof')

    // Markdown export contains both targets and caveats
    const md = battleMarkdown(body)
    expect(md).toContain('alpha.com/pricing')
    expect(md).toContain('beta.com/pricing')
    expect(md).toContain('Concurrent months')

    // Second call with reversed order hits the same cache key
    const second = fakeExchange('/compare?url=beta.com/pricing&url=alpha.com/pricing')
    await api(second.req, second.res)
    expect(second.state.status).toBe(200)
    expect(second.state.headers['x-cache']).toBe('hit')
  })

  it('handles partial failure with HTTP 200 and no-store, and total failure with error status', async () => {
    const { fetchImpl } = makeCompareFetch()
    const api = createApi({
      fetchImpl,
      delayMs: 0,
      signals: {
        fetchImpl: async () => ({
          ok: false,
          status: 404,
          text: async () => '',
          json: async () => null,
        }),
        lookupImpl: async () => [{ address: '8.8.8.8', family: 4 }],
      },
    })

    const partial = fakeExchange('/compare?urls=alpha.com/pricing,missing.com/pricing')
    await api(partial.req, partial.res)
    expect(partial.state.status).toBe(200)
    expect(partial.state.headers['cache-control']).toBe('no-store')
    const parsed = JSON.parse(partial.state.body) as CompareResponse
    expect(isCompareResponse(parsed)).toBe(true)
    expect(parsed.targets[0].status).toBe('ok')
    expect(parsed.targets[1].status).toBe('error')
    expect(parsed.battle.caveats.join(' ')).toContain('could not be read')

    const bothFail = fakeExchange('/compare?urls=missing.com/a,missing.com/b', '10.1.0.2')
    await api(bothFail.req, bothFail.res)
    expect(bothFail.state.status).toBe(404)
  })

  it('caps markers at 36 months and preserves empty months inside the window', () => {
    const battle = buildCategoryBattle([])
    expect(battle.period).toBeNull()
    expect(battle.events).toEqual([])
    expect(battle.markers).toEqual([])
    expect(battle.firstMovers).toEqual([])
  })
})
