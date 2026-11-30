import { Provider } from 'react-redux'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { navigation } from '@/api/base'
import { json, makeStore, mockFetch, requests } from '@/test/store'
import { LoginPage } from './LoginPage'

type Reply = (body: unknown) => Response

function server(login: Reply, sso: { enabled: boolean; name?: string } = { enabled: false }) {
  return mockFetch(async (req) => {
    const path = new URL(req.url).pathname
    if (path === '/api/auth/sso') return json(sso)
    if (path === '/api/auth/login') return login(await req.json())
    return json({ error: { code: 'not_found', message: 'not found' } }, 404)
  })
}

function renderLogin() {
  render(<Provider store={makeStore()}><LoginPage /></Provider>)
  return userEvent.setup()
}

async function signIn(user: ReturnType<typeof userEvent.setup>, email: string, password: string) {
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.spyOn(navigation, 'assign').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keeps Sign in disabled until both fields are filled', async () => {
    server(() => json({}))
    const user = renderLogin()
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    expect(button).toBeEnabled()
  })

  it('sends valid credentials and shows no error', async () => {
    const login = vi.fn<Reply>(() => json({ id: 'u1', email: 'ada@example.com', name: 'Ada' }))
    const fetch = server(login)
    const user = renderLogin()
    await signIn(user, 'ada@example.com', 'correct horse')
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'correct horse' }))
    expect(requests(fetch).find((r) => r.url.endsWith('/auth/login'))!.method).toBe('POST')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the server message for wrong credentials and stays on the page', async () => {
    server(() => json({ error: { code: 'unauthorized', message: 'Wrong email or password' } }, 401))
    const user = renderLogin()
    await signIn(user, 'ada@example.com', 'wrong')
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password')
    expect(navigation.assign).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('asks for a code when the account uses two-factor sign-in', async () => {
    server(() => json({ twoFactorTicket: 't1' }))
    const user = renderLogin()
    await signIn(user, 'ada@example.com', 'correct horse')
    expect(await screen.findByText('Two-factor sign-in')).toBeInTheDocument()
    expect(screen.getByLabelText('Code')).toBeInTheDocument()
  })

  it('offers single sign-on when the instance has it', async () => {
    server(() => json({}), { enabled: true, name: 'Okta' })
    renderLogin()
    expect(await screen.findByRole('button', { name: 'Sign in with Okta' })).toBeInTheDocument()
  })

  it('switches to the password reset form', async () => {
    server(() => json({}))
    const user = renderLogin()
    await user.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    expect(screen.getByText('Reset your password')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })
})
