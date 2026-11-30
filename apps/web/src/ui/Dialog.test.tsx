import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Dialog, DialogProvider, useDialogs } from './Dialog'

function Controlled({ onOpenChange = () => {} }: { onOpenChange?: (o: boolean) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); onOpenChange(o) }} title="Delete project" description="This can't be undone." footer={<button>Delete</button>}>
        <p>Body text</p>
      </Dialog>
    </>
  )
}

describe('Dialog', () => {
  it('opens with its title, description, body and footer', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete project' })
    expect(dialog).toHaveAccessibleDescription("This can't be undone.")
    expect(screen.getByText('Body text')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('closes with the close button', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    render(<Controlled onOpenChange={onOpenChange} />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes with Escape', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

function Asker({ onAnswer }: { onAnswer: (v: unknown) => void }) {
  const { confirm, prompt } = useDialogs()
  return (
    <>
      <button onClick={async () => onAnswer(await confirm({ title: 'Remove member?', ok: 'Remove', danger: true }))}>Confirm</button>
      <button onClick={async () => onAnswer(await prompt({ title: 'New team', fields: [{ name: 'name', label: 'Name', value: 'core' }, { name: 'slug', label: 'Slug' }] }))}>Prompt</button>
    </>
  )
}

function renderAsker() {
  const onAnswer = vi.fn()
  render(<DialogProvider><Asker onAnswer={onAnswer} /></DialogProvider>)
  return { onAnswer, user: userEvent.setup() }
}

describe('DialogProvider', () => {
  it('confirm resolves true when confirmed', async () => {
    const { onAnswer, user } = renderAsker()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('dialog', { name: 'Remove member?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('confirm resolves false on Cancel and on Escape', async () => {
    const { onAnswer, user } = renderAsker()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onAnswer).toHaveBeenLastCalledWith(false)
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await user.keyboard('{Escape}')
    expect(onAnswer).toHaveBeenLastCalledWith(false)
    expect(onAnswer).toHaveBeenCalledTimes(2)
  })

  it('prompt returns the typed values when submitted with Enter', async () => {
    const { onAnswer, user } = renderAsker()
    await user.click(screen.getByRole('button', { name: 'Prompt' }))
    expect(screen.getByLabelText('Name')).toHaveValue('core')
    await user.type(screen.getByLabelText('Slug'), 'core-team{Enter}')
    expect(onAnswer).toHaveBeenCalledWith({ name: 'core', slug: 'core-team' })
  })

  it('prompt returns null when cancelled', async () => {
    const { onAnswer, user } = renderAsker()
    await user.click(screen.getByRole('button', { name: 'Prompt' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onAnswer).toHaveBeenCalledWith(null)
  })
})
