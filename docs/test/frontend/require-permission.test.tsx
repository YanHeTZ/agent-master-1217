import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import RequirePermission from '@/components/RequirePermission'
import { renderWithAuth } from './test-utils'

describe('RequirePermission — 路由级权限守卫', () => {
  it('权限加载中显示骨架屏', () => {
    renderWithAuth(
      <RequirePermission permission="user:list"><div>用户页面</div></RequirePermission>,
      { loading: true, initialized: false },
    )
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('正在加载权限信息…')).toBeInTheDocument()
    expect(screen.queryByText('用户页面')).not.toBeInTheDocument()
  })

  it('未登录时不渲染内容', () => {
    const { container } = renderWithAuth(
      <RequirePermission permission="user:list"><div>用户页面</div></RequirePermission>,
      { user: null },
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('权限加载失败时显示错误与重试入口', () => {
    renderWithAuth(
      <RequirePermission permission="user:list"><div>用户页面</div></RequirePermission>,
      { user: null, error: '加载用户权限失败，请重试' },
    )
    expect(screen.getByRole('alert')).toHaveTextContent('加载用户权限失败，请重试')
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
    expect(screen.queryByText('用户页面')).not.toBeInTheDocument()
  })

  it('拥有权限时渲染目标页面', () => {
    renderWithAuth(
      <RequirePermission permission="user:list"><div>用户页面</div></RequirePermission>,
      { permissions: ['user:list'] },
    )
    expect(screen.getByText('用户页面')).toBeInTheDocument()
  })

  it('缺少权限时渲染 403 提示', () => {
    renderWithAuth(
      <RequirePermission permission="user:list"><div>用户页面</div></RequirePermission>,
      { permissions: ['agent:list'] },
    )
    expect(screen.getByText('无权限访问该页面')).toBeInTheDocument()
    expect(screen.queryByText('用户页面')).not.toBeInTheDocument()
  })

  it('anyOf 命中任意权限即可访问', () => {
    renderWithAuth(
      <RequirePermission anyOf={['model:list', 'provider:list']}><div>模型页面</div></RequirePermission>,
      { permissions: ['provider:list'] },
    )
    expect(screen.getByText('模型页面')).toBeInTheDocument()
  })

  it('超级管理员可访问任意受控路由', () => {
    renderWithAuth(
      <RequirePermission permission="permission:delete"><div>权限管理</div></RequirePermission>,
      { isSuperuser: true },
    )
    expect(screen.getByText('权限管理')).toBeInTheDocument()
  })
})
