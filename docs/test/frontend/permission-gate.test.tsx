import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import PermissionGate from '@/components/PermissionGate'
import { renderWithAuth } from './test-utils'

describe('PermissionGate — 按钮级权限门', () => {
  it('拥有权限时渲染子节点', () => {
    renderWithAuth(
      <PermissionGate permission="user:create"><button>添加用户</button></PermissionGate>,
      { permissions: ['user:create'] },
    )
    expect(screen.getByRole('button', { name: '添加用户' })).toBeInTheDocument()
  })

  it('缺少权限时默认不渲染', () => {
    renderWithAuth(
      <PermissionGate permission="user:create"><button>添加用户</button></PermissionGate>,
      { permissions: ['user:list'] },
    )
    expect(screen.queryByRole('button', { name: '添加用户' })).not.toBeInTheDocument()
  })

  it('缺少权限时渲染 fallback', () => {
    renderWithAuth(
      <PermissionGate permission="user:delete" fallback={<span>只读</span>}>
        <button>删除</button>
      </PermissionGate>,
      { permissions: [] },
    )
    expect(screen.getByText('只读')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument()
  })

  it('anyOf 命中任意一个权限即渲染', () => {
    renderWithAuth(
      <PermissionGate anyOf={['agent:update', 'agent:control']}><button>操作</button></PermissionGate>,
      { permissions: ['agent:control'] },
    )
    expect(screen.getByRole('button', { name: '操作' })).toBeInTheDocument()
  })

  it('anyOf 全部未命中则不渲染', () => {
    renderWithAuth(
      <PermissionGate anyOf={['agent:update', 'agent:control']}><button>操作</button></PermissionGate>,
      { permissions: ['agent:list'] },
    )
    expect(screen.queryByRole('button', { name: '操作' })).not.toBeInTheDocument()
  })

  it('模块通配符权限可放行按钮', () => {
    renderWithAuth(
      <PermissionGate permission="provider:test"><button>测试连接</button></PermissionGate>,
      { permissions: ['provider:*'] },
    )
    expect(screen.getByRole('button', { name: '测试连接' })).toBeInTheDocument()
  })

  it('超级管理员始终可见', () => {
    renderWithAuth(
      <PermissionGate permission="permission:delete"><button>危险操作</button></PermissionGate>,
      { isSuperuser: true },
    )
    expect(screen.getByRole('button', { name: '危险操作' })).toBeInTheDocument()
  })

  it('未配置权限要求时直接渲染子节点', () => {
    renderWithAuth(
      <PermissionGate><button>公开按钮</button></PermissionGate>,
      { permissions: [] },
    )
    expect(screen.getByRole('button', { name: '公开按钮' })).toBeInTheDocument()
  })
})
