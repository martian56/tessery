import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankTemplate } from '@tessery/core/templates/blank'
import type { ProjectDoc } from '@tessery/core/domain/types'
import reducer, { projectActions as a, type ProjectState } from './projectSlice'

const empty = () => reducer(undefined, { type: 'init' })
const open = (doc: ProjectDoc = blankTemplate('shop'), version = 1) => reducer(empty(), a.loaded({ doc, version, orgId: 'org-1', readOnly: false }))
const addNode = (name: string, coalesce?: string) => a.edited({ op: 'addNode', args: { techId: 'service', x: 0, y: 0, name }, coalesce })
const names = (s: ProjectState) => s.doc!.nodes.map((n) => n.name)
const apply = (s: ProjectState, ...actions: Parameters<typeof reducer>[1][]) => actions.reduce(reducer, s)

describe('project slice', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-11-30T12:00:00Z') }))
  afterEach(() => vi.useRealTimers())

  it('starts with no project', () => {
    expect(empty()).toMatchObject({ doc: null, past: [], future: [], dirty: false, version: 0 })
  })

  it('loaded opens a project clean, with its version and organization', () => {
    const dirty = apply(open(), addNode('api'))
    const s = reducer(dirty, a.loaded({ doc: blankTemplate('other'), version: 7, orgId: 'org-2', readOnly: true }))
    expect(s.doc!.name).toBe('other')
    expect(s).toMatchObject({ version: 7, orgId: 'org-2', readOnly: true, dirty: false, past: [], future: [] })
    expect(s.savedAt).toBe(Date.now())
  })

  it('setReadOnly switches read-only on and off', () => {
    expect(reducer(open(), a.setReadOnly(true)).readOnly).toBe(true)
    expect(reducer(reducer(open(), a.setReadOnly(true)), a.setReadOnly(false)).readOnly).toBe(false)
  })

  it('closed forgets the project', () => {
    expect(reducer(apply(open(), addNode('api')), a.closed())).toEqual(empty())
  })

  it('edited applies the operation, marks the project dirty and records history', () => {
    const s = apply(open(), addNode('api'))
    expect(names(s)).toEqual(['api'])
    expect(s).toMatchObject({ dirty: true, revision: 1, lastLabel: 'addNode' })
    expect(typeof s.lastResult).toBe('string')
    expect(s.past).toHaveLength(1)
    expect(s.past[0].nodes).toEqual([])
  })

  it('edited does nothing without a project', () => {
    expect(reducer(empty(), addNode('api'))).toEqual(empty())
  })

  it('edited merges quick edits with the same coalesce key into one undo step', () => {
    let s = apply(open(), addNode('a', 'drag'))
    vi.advanceTimersByTime(300)
    s = reducer(s, addNode('b', 'drag'))
    expect(s.past).toHaveLength(1)
    vi.advanceTimersByTime(2000)
    s = reducer(s, addNode('c', 'drag'))
    expect(s.past).toHaveLength(2)
  })

  it('edited with history off changes the document without an undo step', () => {
    const s = reducer(open(), a.edited({ op: 'addNode', args: { techId: 'service', x: 0, y: 0, name: 'api' }, history: false }))
    expect(names(s)).toEqual(['api'])
    expect(s.past).toEqual([])
  })

  it('undo returns to the previous document and redo goes forward again', () => {
    const s = apply(open(), addNode('a'), addNode('b'))
    const undone = reducer(s, a.undo())
    expect(names(undone)).toEqual(['a'])
    expect(undone.future).toHaveLength(1)
    const redone = reducer(undone, a.redo())
    expect(names(redone)).toEqual(['a', 'b'])
    expect(redone.future).toEqual([])
  })

  it('a new edit after undo drops the redo stack', () => {
    const s = apply(open(), addNode('a'), addNode('b'), a.undo(), addNode('c'))
    expect(names(s)).toEqual(['a', 'c'])
    expect(s.future).toEqual([])
    expect(names(reducer(s, a.redo()))).toEqual(['a', 'c'])
  })

  it('undo and redo with nothing to go back to leave the state alone', () => {
    const s = open()
    expect(reducer(s, a.undo())).toEqual(s)
    expect(reducer(s, a.redo())).toEqual(s)
  })

  it('keeps at most 150 undo steps', () => {
    let s = apply(open(), addNode('n'))
    const id = s.doc!.nodes[0].id
    for (let i = 0; i < 160; i++) s = reducer(s, a.edited({ op: 'updateNode', args: { id, patch: { name: `n${i}` } } }))
    expect(s.past).toHaveLength(150)
    expect(s.past[0].nodes[0].name).toBe('n9')
  })

  it('checkpoint saves an undo step and dropCheckpoint takes it back', () => {
    const s = reducer(apply(open(), addNode('a'), a.undo()), a.checkpoint())
    expect(s.past).toHaveLength(1)
    expect(s.future).toEqual([])
    expect(reducer(s, a.dropCheckpoint()).past).toEqual([])
  })

  it('replaced swaps the whole document and can be undone', () => {
    const s = reducer(open(), a.replaced(blankTemplate('imported')))
    expect(s.doc!.name).toBe('imported')
    expect(s.dirty).toBe(true)
    expect(reducer(s, a.undo()).doc!.name).toBe('shop')
  })

  it('serverUpdated takes a newer version from the server when nothing is unsaved', () => {
    const s = reducer(open(blankTemplate('shop'), 3), a.serverUpdated({ doc: blankTemplate('renamed'), version: 4 }))
    expect(s.doc!.name).toBe('renamed')
    expect(s.version).toBe(4)
    expect(s.past).toHaveLength(1)
  })

  it('serverUpdated ignores older versions and never overwrites unsaved edits', () => {
    const older = reducer(open(blankTemplate('shop'), 3), a.serverUpdated({ doc: blankTemplate('old'), version: 3 }))
    expect(older.doc!.name).toBe('shop')
    const dirty = reducer(apply(open(blankTemplate('shop'), 3), addNode('api')), a.serverUpdated({ doc: blankTemplate('theirs'), version: 9 }))
    expect(dirty.doc!.name).toBe('shop')
    const saving = reducer(reducer(open(blankTemplate('shop'), 3), a.saveStarted()), a.serverUpdated({ doc: blankTemplate('theirs'), version: 9 }))
    expect(saving.doc!.name).toBe('shop')
  })

  it('saveRequested leaves the state alone', () => {
    const s = apply(open(), addNode('api'))
    expect(reducer(s, a.saveRequested())).toEqual(s)
  })

  it('saveStarted and saveFinished track a save', () => {
    const s = apply(open(), addNode('api'), a.saveStarted())
    expect(s.saving).toBe(true)
    const done = reducer(s, a.saveFinished({ revision: s.revision, version: 2 }))
    expect(done).toMatchObject({ saving: false, dirty: false, version: 2, saveError: null })
  })

  it('saveFinished keeps the project dirty when it was edited during the save', () => {
    const s = apply(open(), addNode('a'), a.saveStarted())
    const edited = reducer(s, addNode('b'))
    expect(reducer(edited, a.saveFinished({ revision: s.revision, version: 2 })).dirty).toBe(true)
  })

  it('saveFinished records conflicts and errors', () => {
    const s = apply(open(), addNode('api'), a.saveStarted())
    expect(reducer(s, a.saveFinished({ revision: s.revision, conflict: true })).conflict).toBe(true)
    const failed = reducer(s, a.saveFinished({ revision: s.revision, error: 'network down' }))
    expect(failed).toMatchObject({ saving: false, dirty: true, saveError: 'network down' })
  })

  it('rebased takes the server document after a conflict', () => {
    const s = apply(open(), addNode('api'), a.saveFinished({ revision: 1, conflict: true }), a.rebased({ doc: blankTemplate('server'), version: 5 }))
    expect(s.doc!.name).toBe('server')
    expect(s).toMatchObject({ version: 5, conflict: false, dirty: false })
  })

  it('overwrite keeps the local document and saves it over the server version', () => {
    const s = apply(open(), addNode('api'), a.saveFinished({ revision: 1, conflict: true }), a.overwrite({ version: 5 }))
    expect(names(s)).toEqual(['api'])
    expect(s).toMatchObject({ version: 5, conflict: false, dirty: true, revision: 2 })
  })
})
