import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import DashboardLayout from '@/layouts/DashboardLayout'
import { PERMISSION_DENIED_EVENT } from '@/services/api/client'
import { AuthTestProvider } from './test-utils'

function renderLayout(permissions: string[], isSuperuser = false) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthTestProvider permissions={permissions} isSuperuser={isSuperuser}>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route index element={<div>工作台内容</div>} />
          </Route>
        </Routes>
      </AuthTestProvider>
    </MemoryRouter>,
  )
}

describe('DashboardLayout — 菜单权限过滤', () => {
  it('仅显示已授权模块菜单', () => {
    renderLayout(['agent:list', 'prompt:list'])

    expect(screen.getByText('Agent管理')).toBeInTheDocument()
    expect(screen.getByText('Prompt管理')).toBeInTheDocument()
    expect(screen.queryByText('知识库')).not.toBeInTheDocument()
    expect(screen.queryByText('工具管理')).not.toBeInTheDocument()
  })

  it('无权限时隐藏模型菜单，仅有供应商权限时指向供应商页', () => {
    renderLayout(['provider:list'])

    const modelMenu = screen.getByText('模型管理')
    expect(modelMenu.closest('a')).toHaveAttribute('href', '/models/providers')
  })

  it('拥有模型列表权限时模型菜单指向模型列表', () => {
    renderLayout(['model:list'])

    const modelMenu = screen.getByText('模型管理')
    expect(modelMenu.closest('a')).toHaveAttribute('href', '/models')
  })

  it('无任何模块权限时不显示模型菜单', () => {
    renderLayout([])
    expect(screen.queryByText('模型管理')).not.toBeInTheDocument()
  })

  it('系统管理子菜单按权限过滤', async () => {
    const user = userEvent.setup()
    renderLayout(['user:list'])

    await user.click(screen.getByText('系统管理'))

    expect(screen.getByText('用户管理')).toBeInTheDocument()
    expect(screen.queryByText('角色管理')).not.toBeInTheDocument()
    expect(screen.queryByText('权限管理')).not.toBeInTheDocument()
    expect(screen.getByText('审计日志')).toBeInTheDocument()
  })

  it('无系统权限时仍显示系统入口与免权限子项', async () => {
    const user = userEvent.setup()
    renderLayout([])

    await user.click(screen.getByText('系统管理'))

    expect(screen.queryByText('用户管理')).not.toBeInTheDocument()
    expect(screen.getByText('API密钥')).toBeInTheDocument()
  })

  it('超级管理员可见全部模块与系统菜单', async () => {
    const user = userEvent.setup()
    renderLayout([], true)

    expect(screen.getByText('Agent管理')).toBeInTheDocument()
    expect(screen.getByText('模型管理')).toBeInTheDocument()
    expect(screen.getByText('知识库')).toBeInTheDocument()

    await user.click(screen.getByText('系统管理'))
    expect(screen.getByText('用户管理')).toBeInTheDocument()
    expect(screen.getByText('角色管理')).toBeInTheDocument()
  })

  it('权限加载中显示骨架屏而非菜单', () => {
    render(
      <MemoryRouter>
        <AuthTestProvider loading initialized={false}>
          <DashboardLayout />
        </AuthTestProvider>
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('正在加载用户权限…')).toBeInTheDocument()
    expect(screen.queryByText('Agent管理')).not.toBeInTheDocument()
  })

  it('收到 403 事件时展示提示且不退出登录', () => {
    renderLayout([])

    act(() => {
      window.dispatchEvent(new CustomEvent(PERMISSION_DENIED_EVENT, { detail: { message: '无权限执行该操作' } }))
    })

    expect(screen.getByRole('alert')).toHaveTextContent('无权限执行该操作')
    expect(screen.getByText('工作台内容')).toBeInTheDocument()
  })

  it('展示当前登录用户名称与邮箱', () => {    render(
      <MemoryRouter>
        <AuthTestProvider permissions={[]} user={{ id: 9, username: 'zhangsan', email: 'zhangsan@example.com', is_active: true, is_superuser: false, roles: [], permissions: [] }}>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route index element={<div>内容</div>} />
            </Route>
          </Routes>
        </AuthTestProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('zhangsan')).toBeInTheDocument()
    expect(screen.getByText('zhangsan@example.com')).toBeInTheDocument()
    expect(screen.getByText('内容')).toBeInTheDocument()
  })
})
