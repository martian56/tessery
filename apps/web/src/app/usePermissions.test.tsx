import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankTemplate } from '@tessery/core/templates/blank'
import { projectActions } from '@/store/projectSlice'
import { ui } from '@/store/uiSlice'
import { json, makeStore, mockFetch, requests } from '@/test/store'
import { usePermissions } from './usePermissions'
import { useProjectPermissions } from './useProjectPermissions'

const READ = ['org:read', 'member:read', 'team:read', 'role:read', 'project:read', 'deployment:read', 'server:read', 'integration:read']
const ALL = [
  'org:read', 'org:manage', 'org:delete', 'member:read', 'member:invite', 'member:remove', 'team:read', 'team:manage', 'role:read', 'role:manage',
  'project:read', 'project:create', 'project:edit', 'project:delete', 'env:manage', 'deployment:read', 'deployment:run', 'deployment:approve',
  'data:read', 'data:write', 'secret:read', 'secret:write', 'audit:read', 'token:manage', 'server:read', 'server:manage', 'integration:read', 'integration:manage',
]

const ROLES: Record<string, string[]> = {
  owner: ALL,
  admin: ALL.filter((p) => p !== 'org:delete'),
  editor: [...READ, 'project:create', 'project:edit', 'env:manage', 'data:read'],
  deployer: [...READ, 'deployment:run', 'data:read'],
  viewer: READ,
}

const wrap = (store: ReturnType<typeof makeStore>) => ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>

async function loaded<T extends { isLoading: boolean }>(result: { current: T }) {
  await waitFor(() => expect(result.current.isLoading).toBe(false))
  return result.current
}

describe('usePermissions', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each(Object.entries(ROLES))('gives the %s role exactly its permissions', async (_role, granted) => {
    mockFetch(() => json({ permissions: granted, bypass: false }))
    const { result } = renderHook(() => usePermissions({ org: 'o1', project: 'p1' }), { wrapper: wrap(makeStore()) })
    const perms = await loaded(result)
    for (const p of ALL) expect(perms.can(p), p).toBe(granted.includes(p))
  })

  it('keeps viewers and deployers from editing a project', async () => {
    for (const role of ['viewer', 'deployer']) {
      mockFetch(() => json({ permissions: ROLES[role], bypass: false }))
      const { result } = renderHook(() => usePermissions({ org: 'o1', project: 'p1' }), { wrapper: wrap(makeStore()) })
      expect((await loaded(result)).can('project:edit'), role).toBe(false)
    }
  })

  it('asks for organization and project permissions separately', async () => {
    const fetch = mockFetch((req) => json({ permissions: new URL(req.url).searchParams.has('project') ? ROLES.editor : ROLES.viewer, bypass: false }))
    const store = makeStore()
    const org = renderHook(() => usePermissions({ org: 'o1' }), { wrapper: wrap(store) })
    const project = renderHook(() => usePermissions({ org: 'o1', project: 'p1' }), { wrapper: wrap(store) })
    expect((await loaded(org.result)).can('project:edit')).toBe(false)
    expect((await loaded(project.result)).can('project:edit')).toBe(true)
    expect(requests(fetch).map((r) => new URL(r.url).search).sort()).toEqual(['?org=o1', '?org=o1&project=p1'])
  })

  it('lets an instance administrator do anything without listing it', async () => {
    mockFetch(() => json({ permissions: [], bypass: true }))
    const { result } = renderHook(() => usePermissions({ org: 'o1' }), { wrapper: wrap(makeStore()) })
    const perms = await loaded(result)
    expect(perms.bypass).toBe(true)
    expect(perms.can('org:delete')).toBe(true)
    expect(perms.has('org:delete')).toBe(false)
  })

  it('grants nothing and asks nothing without an organization', () => {
    const fetch = mockFetch(() => json({ permissions: ALL, bypass: false }))
    const { result } = renderHook(() => usePermissions({}), { wrapper: wrap(makeStore()) })
    expect(result.current.can('project:read')).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('useProjectPermissions', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('checks the open project in the selected environment', async () => {
    const fetch = mockFetch(() => json({ permissions: ROLES.deployer, bypass: false }))
    const store = makeStore()
    const doc = blankTemplate('shop')
    store.dispatch(projectActions.loaded({ doc, version: 1, orgId: 'o1', readOnly: false }))
    store.dispatch(ui.setEnv('staging'))
    const { result } = renderHook(() => useProjectPermissions(), { wrapper: wrap(store) })
    const perms = await loaded(result)
    expect(perms.can('deployment:run')).toBe(true)
    expect(perms.can('project:edit')).toBe(false)
    const params = new URL(requests(fetch)[0].url).searchParams
    expect(Object.fromEntries(params)).toEqual({ org: 'o1', project: doc.id, env: 'staging' })
  })
})
