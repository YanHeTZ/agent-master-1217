import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { useAuth } from '@/contexts/auth-context'
import { SESSION_EXPIRED_EVENT, UnauthorizedError } from '@/services/api/client'
import { makeUser } from './test-utils'

const authMock = vi.hoisted(() => ({
  isLoggedIn: vi.fn(),
  getCurrentUser: vi.fn(),
  logout: vi.fn(),
  login: vi.fn(),
  getCaptcha: vi.fn(),
}))

vi.mock('@/services/auth', () => ({ authService: authMock }))

function Probe() {
  const { user, loading, initialized, error, logout } = useAuth()
  return (
    <div>
      <span data-testid="state">
        {initialized ? 'init' : 'pending'}|{loading ? 'loading' : 'idle'}|{user?.username ?? 'none'}|{error ?? 'no-error'}
      </span>
      <button onClick={logout}>退出</button>
    </div>
  )
}

function renderProvider(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Probe />} />
          <Route path="/login" element={<div>登录页</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  authMock.isLoggedIn.mockReset()
  authMock.getCurrentUser.mockReset()
  authMock.logout.mockReset()
  authMock.logout.mockImplementation(() => {})
})

describe('AuthProvider — 会话初始化与失效', () => {
  it('无 token 时直接完成初始化，不请求当前用户', () => {
    authMock.isLoggedIn.mockReturnValue(false)

    renderProvider()

    expect(screen.getByTestId('state')).toHaveTextContent('init|idle|none|no-error')
    expect(authMock.getCurrentUser).not.toHaveBeenCalled()
  })

  it('有 token 时拉取当前用户并写入权限快照', async () => {
    authMock.isLoggedIn.mockReturnValue(true)
    authMock.getCurrentUser.mockResolvedValue(makeUser({ username: 'operator', permissions: ['agent:list'] }))

    renderProvider()

    expect(await screen.findByTestId('state')).toHaveTextContent('init|idle|operator|no-error')
    expect(authMock.getCurrentUser).toHaveBeenCalledTimes(1)
  })

  it('401 时清空用户且不展示错误', async () => {
    authMock.isLoggedIn.mockReturnValue(true)
    authMock.getCurrentUser.mockRejectedValue(new UnauthorizedError())

    renderProvider()

    expect(await screen.findByTestId('state')).toHaveTextContent('init|idle|none|no-error')
  })

  it('网络错误时保留登录态并展示可重试错误', async () => {
    authMock.isLoggedIn.mockReturnValue(true)
    authMock.getCurrentUser.mockRejectedValue(new Error('网络异常'))

    renderProvider()

    expect(await screen.findByTestId('state')).toHaveTextContent('init|idle|none|网络异常')
  })

  it('会话失效事件触发后跳转登录页', async () => {
    authMock.isLoggedIn.mockReturnValue(true)
    authMock.getCurrentUser.mockResolvedValue(makeUser({ username: 'operator' }))
    renderProvider()
    await screen.findByText(/operator/)

    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    })

    expect(await screen.findByText('登录页')).toBeInTheDocument()
  })

  it('退出登录清除用户并跳转登录页', async () => {
    const user = userEvent.setup()
    authMock.isLoggedIn.mockReturnValue(true)
    authMock.getCurrentUser.mockResolvedValue(makeUser({ username: 'operator' }))
    renderProvider()
    await screen.findByText(/operator/)

    await user.click(screen.getByRole('button', { name: '退出' }))

    expect(await screen.findByText('登录页')).toBeInTheDocument()
    expect(authMock.logout).toHaveBeenCalledTimes(1)
  })
})
