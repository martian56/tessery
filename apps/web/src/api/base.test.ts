import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { navigation } from './base'
import { identityApi } from './endpoints/identity'
import { projectsApi } from './endpoints/projects'
import { json, makeStore, mockFetch, requests } from '@/test/store'

const permissions = identityApi.endpoints.myPermissions

describe('API client', () => {
  let assign: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    assign = vi.spyOn(navigation, 'assign').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('calls the API with the CSRF header, the session cookie and the query', async () => {
    const fetch = mockFetch(() => json({ permissions: [], bypass: false }))
    await makeStore().dispatch(permissions.initiate({ org: 'o1', project: 'p1' }))
    const [req] = requests(fetch)
    expect(req.method).toBe('GET')
    expect(req.url).toBe('http://localhost/api/me/permissions?org=o1&project=p1')
    expect(req.headers.get('x-tessery-csrf')).toBe('1')
    expect(req.credentials).toBe('include')
  })

  it('sends a JSON body on mutations', async () => {
    const fetch = mockFetch(() => new Response(null, { status: 204 }))
    await makeStore().dispatch(projectsApi.endpoints.moveProject.initiate({ id: 'p1', teamId: 't1' }))
    const [req] = requests(fetch)
    expect(req.method).toBe('PATCH')
    expect(req.url).toBe('http://localhost/api/projects/p1/team')
    expect(await req.json()).toEqual({ teamId: 't1' })
  })

  it('sends the user back to sign in when the session has expired', async () => {
    mockFetch(() => json({ error: { code: 'unauthorized' } }, 401))
    const result = await makeStore().dispatch(permissions.initiate({ org: 'o1' }))
    expect(result.error).toMatchObject({ status: 401 })
    expect(assign).toHaveBeenCalledWith('/')
  })

  it('does not redirect on a 401 from the sign-in check itself', async () => {
    mockFetch(() => json({ error: { code: 'unauthorized' } }, 401))
    const result = await makeStore().dispatch(identityApi.endpoints.me.initiate())
    expect(result.error).toMatchObject({ status: 401 })
    expect(assign).not.toHaveBeenCalled()
  })

  it.each([403, 500])('returns a %i as an error without signing out', async (status) => {
    mockFetch(() => json({ error: { code: 'failed', message: 'nope' } }, status))
    const result = await makeStore().dispatch(permissions.initiate({ org: 'o1' }))
    expect(result.error).toMatchObject({ status, data: { error: { message: 'nope' } } })
    expect(assign).not.toHaveBeenCalled()
  })

  it('refetches permissions after a change that can affect them', async () => {
    const fetch = mockFetch((req) => (req.method === 'PATCH' ? new Response(null, { status: 204 }) : json({ permissions: ['project:read'], bypass: false })))
    const store = makeStore()
    const sub = store.dispatch(permissions.initiate({ org: 'o1', project: 'p1' }))
    await sub
    await store.dispatch(projectsApi.endpoints.moveProject.initiate({ id: 'p1', teamId: 't2' }))
    await vi.waitFor(() => expect(requests(fetch).filter((r) => r.url.includes('/me/permissions'))).toHaveLength(2))
    sub.unsubscribe()
  })

  it('serves a repeated query from the cache', async () => {
    const fetch = mockFetch(() => json({ permissions: [], bypass: false }))
    const store = makeStore()
    const first = store.dispatch(permissions.initiate({ org: 'o1' }))
    await first
    const second = store.dispatch(permissions.initiate({ org: 'o1' }))
    await second
    expect(fetch).toHaveBeenCalledTimes(1)
    first.unsubscribe()
    second.unsubscribe()
  })
})
