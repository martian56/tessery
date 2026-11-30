import { combineReducers, configureStore } from '@reduxjs/toolkit'
import { vi } from 'vitest'
import { baseApi } from '@/api/base'
import project from '@/store/projectSlice'
import ui from '@/store/uiSlice'

const rootReducer = combineReducers({ project, ui, [baseApi.reducerPath]: baseApi.reducer })

export type TestState = ReturnType<typeof rootReducer>

export function makeStore(preloadedState?: Partial<TestState>) {
  return configureStore({
    reducer: rootReducer,
    preloadedState,
    middleware: (gdm) => gdm({ serializableCheck: false, immutableCheck: false }).concat(baseApi.middleware),
  })
}

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export function mockFetch(handler: (req: Request) => Response | Promise<Response>) {
  const fn = vi.fn((req: Request) => Promise.resolve(handler(req)))
  vi.stubGlobal('fetch', fn)
  return fn
}

export const requests = (fn: ReturnType<typeof mockFetch>) => fn.mock.calls.map(([req]) => req)
