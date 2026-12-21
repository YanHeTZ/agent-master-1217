import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AgentVersions from '@/pages/agent/Versions'
import ModelList from '@/pages/model/List'
import type { AgentVersionRead } from '@/services/agent'
import { renderWithAuth, AuthTestProvider } from './test-utils'

const agentMocks = vi.hoisted(() => ({
  getAgentVersions: vi.fn(),
  rollbackAgent: vi.fn(),
}))

const modelMocks = vi.hoisted(() => ({
  getModels: vi.fn(),
  deleteModel: vi.fn(),
}))

vi.mock('@/services/agent', () => ({ agentService: agentMocks }))
vi.mock('@/services/model', () => ({ modelService: modelMocks }))

const versions = [
  { id: 2, version: 'v1.1', published_at: '2026-12-20T10:00:00', published_by: 'admin', is_current: true, changelog: '当前' },
  { id: 1, version: 'v1.0', published_at: '2026-12-19T10:00:00', published_by: 'admin', is_current: false, changelog: '历史' },
] as unknown as AgentVersionRead[]

beforeEach(() => {
  agentMocks.getAgentVersions.mockResolvedValue(versions)
  modelMocks.getModels.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 5 })
})

function renderVersions(permissions: string[]) {
  return render(
    <MemoryRouter initialEntries={['/agents/1/versions']}>
      <AuthTestProvider permissions={permissions}>
        <Routes>
          <Route path="/agents/:id/versions" element={<AgentVersions />} />
        </Routes>
      </AuthTestProvider>
    </MemoryRouter>,
  )
}

describe('Agent 版本页 — 回滚权限', () => {
  it('只读用户看不到回滚按钮', async () => {
    renderVersions(['agent:list'])
    expect(await screen.findByText('v1.0')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /回滚/ })).not.toBeInTheDocument()
  })

  it('具备 agent:publish 时显示回滚按钮', async () => {
    renderVersions(['agent:list', 'agent:publish'])
    expect(await screen.findByText('v1.0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /回滚/ })).toBeInTheDocument()
  })

  it('当前版本不显示回滚按钮', async () => {
    renderVersions(['agent:list', 'agent:publish'])
    await screen.findByText('v1.1')
    expect(screen.getAllByRole('button', { name: /回滚/ })).toHaveLength(1)
  })
})

describe('模型列表 — 供应商入口权限', () => {
  it('仅有 model:list 时隐藏供应商管理入口', async () => {
    renderWithAuth(<ModelList />, { permissions: ['model:list'] })
    await screen.findByText('模型管理')
    expect(screen.queryByRole('button', { name: /供应商管理/ })).not.toBeInTheDocument()
  })

  it('具备 provider:list 时显示供应商管理入口', async () => {
    renderWithAuth(<ModelList />, { permissions: ['model:list', 'provider:list'] })
    await screen.findByText('模型管理')
    expect(screen.getByRole('button', { name: /供应商管理/ })).toBeInTheDocument()
  })
})
