import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DataGrid } from './DataGrid'

const rows = [
  { id: 1, name: 'Ada', active: true, meta: { team: 'core' } },
  { id: 2, name: null, active: false, meta: null },
]

const cells = (row: number) => within(screen.getAllByRole('row')[row]).getAllByRole('cell').map((c) => c.textContent)

describe('DataGrid', () => {
  it('shows a header per column and a numbered row per record', () => {
    render(<DataGrid columns={['id', 'name', 'active', 'meta']} rows={rows} types={{ id: 'int4' }} />)
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['#', 'idint4', 'name', 'active', 'meta'])
    expect(cells(1)).toEqual(['1', '1', 'Ada', 'true', '{"team":"core"}'])
    expect(cells(2)).toEqual(['2', '2', 'NULL', 'false', 'NULL'])
  })

  it('numbers rows from the given offset, for later pages', () => {
    render(<DataGrid columns={['id']} rows={rows} rowOffset={50} />)
    expect(cells(1)[0]).toBe('51')
    expect(cells(2)[0]).toBe('52')
  })

  it('shows only the header when there are no rows', () => {
    render(<DataGrid columns={['id', 'name']} rows={[]} />)
    expect(screen.getAllByRole('row')).toHaveLength(1)
  })

  it('reports a click on a column header to sort by it', async () => {
    const onSort = vi.fn()
    render(<DataGrid columns={['id', 'name']} rows={rows} onSort={onSort} />)
    await userEvent.setup().click(screen.getByRole('columnheader', { name: 'name' }))
    expect(onSort).toHaveBeenCalledWith('name')
  })

  it('marks the sorted column and its direction', () => {
    const { container, rerender } = render(<DataGrid columns={['id', 'name']} rows={rows} sort="name:asc" />)
    const sortedHeader = () => [...container.querySelectorAll('th')].findIndex((th) => th.querySelector('svg'))
    expect(sortedHeader()).toBe(2)
    expect(container.querySelector('th svg')!.getAttribute('class')).toContain('arrow-up')
    rerender(<DataGrid columns={['id', 'name']} rows={rows} sort="id:desc" />)
    expect(sortedHeader()).toBe(1)
    expect(container.querySelector('th svg')!.getAttribute('class')).toContain('arrow-down')
  })
})
