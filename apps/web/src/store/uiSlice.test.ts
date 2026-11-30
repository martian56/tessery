import { describe, expect, it } from 'vitest'
import reducer, { ui } from './uiSlice'

const start = () => reducer(undefined, { type: 'init' })

describe('ui slice', () => {
  it('starts on the design workspace with nothing selected and every panel open', () => {
    const s = start()
    expect(s.workspace).toBe('design')
    expect(s.selection).toEqual({ kind: 'none' })
    expect(s.panels).toMatchObject({ left: true, right: true, bottom: true })
  })

  it('setWorkspace switches the workspace', () => {
    expect(reducer(start(), ui.setWorkspace('deploy')).workspace).toBe('deploy')
  })

  it('select replaces the selection', () => {
    const nodes = reducer(start(), ui.select({ kind: 'nodes', ids: ['a', 'b'] }))
    expect(nodes.selection).toEqual({ kind: 'nodes', ids: ['a', 'b'] })
    expect(reducer(nodes, ui.select({ kind: 'edge', id: 'e1' })).selection).toEqual({ kind: 'edge', id: 'e1' })
  })

  it('togglePanel opens and closes one panel', () => {
    const s = reducer(start(), ui.togglePanel('left'))
    expect(s.panels.left).toBe(false)
    expect(s.panels.right).toBe(true)
    expect(reducer(s, ui.togglePanel('left')).panels.left).toBe(true)
  })

  it('resizePanel sets one panel size', () => {
    const s = reducer(start(), ui.resizePanel({ key: 'rightW', value: 400 }))
    expect(s.panels.rightW).toBe(400)
    expect(s.panels.leftW).toBe(start().panels.leftW)
  })

  it('setDock picks a tab and opens the bottom panel', () => {
    const closed = reducer(start(), ui.togglePanel('bottom'))
    const s = reducer(closed, ui.setDock('problems'))
    expect(s.dock).toBe('problems')
    expect(s.panels.bottom).toBe(true)
  })

  it('setFile and setEnv store the open file and environment', () => {
    const s = reducer(reducer(start(), ui.setFile('main.tf')), ui.setEnv('staging'))
    expect(s.file).toBe('main.tf')
    expect(s.envId).toBe('staging')
    expect(reducer(s, ui.setFile(null)).file).toBeNull()
  })

  it('setApi, setDatabase and setObserve change only the fields given', () => {
    const s = [ui.setApi({ nodeId: 'n1' }), ui.setDatabase({ view: 'sql' }), ui.setObserve({ tab: 'traces' })].reduce(reducer, start())
    expect(s.api).toEqual({ ...start().api, nodeId: 'n1' })
    expect(s.database).toEqual({ ...start().database, view: 'sql' })
    expect(s.observe).toEqual({ ...start().observe, tab: 'traces' })
  })

  it('setPages selects the picked element', () => {
    const s = reducer(start(), ui.setPages({ blockId: 'b1' }))
    expect(s.pages.blockId).toBe('b1')
    expect(s.pages.selection).toEqual(['b1'])
    expect(reducer(s, ui.setPages({ blockId: null })).pages.selection).toEqual([])
  })

  it('setPages keeps a selection of several elements when one is given', () => {
    const s = reducer(start(), ui.setPages({ blockId: 'b2', selection: ['b1', 'b2'] }))
    expect(s.pages.selection).toEqual(['b1', 'b2'])
    expect(reducer(s, ui.setPages({ device: 'mobile' })).pages.selection).toEqual(['b1', 'b2'])
  })

  it('setLive changes the live simulation settings', () => {
    expect(reducer(start(), ui.setLive({ on: true, load: 3 })).live).toEqual({ on: true, load: 3, down: [] })
  })

  it('toggleDown takes a node down, brings it back and turns the simulation on', () => {
    const down = reducer(start(), ui.toggleDown('db'))
    expect(down.live).toMatchObject({ on: true, down: ['db'] })
    expect(reducer(down, ui.toggleDown('db')).live.down).toEqual([])
  })

  it('setLayer, toggleProviders and setCommandOpen', () => {
    const s = [ui.setLayer('data'), ui.toggleProviders(), ui.setCommandOpen(true)].reduce(reducer, start())
    expect(s).toMatchObject({ layer: 'data', showProviders: false, commandOpen: true })
  })

  it('resetForProject clears what belongs to the previous project and keeps the layout', () => {
    const used = [
      ui.select({ kind: 'nodes', ids: ['a'] }),
      ui.setApi({ nodeId: 'n1' }),
      ui.setDatabase({ tableId: 't1' }),
      ui.setPages({ pageId: 'p1', blockId: 'b1' }),
      ui.toggleDown('db'),
      ui.setFile('main.tf'),
      ui.setWorkspace('pages'),
      ui.resizePanel({ key: 'leftW', value: 300 }),
    ].reduce(reducer, start())
    const s = reducer(used, ui.resetForProject())
    const fresh = start()
    expect(s).toMatchObject({ selection: fresh.selection, api: fresh.api, database: fresh.database, pages: fresh.pages, live: fresh.live, file: null })
    expect(s.workspace).toBe('pages')
    expect(s.panels.leftW).toBe(300)
  })
})
