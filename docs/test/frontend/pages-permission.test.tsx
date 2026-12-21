import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import PromptList from '@/pages/prompt/List'
import ToolList from '@/pages/tool/List'
import type { PromptRead } from '@/services/api/prompt'
import type { ToolRead } from '@/services/api/tool'
import { renderWithAuth } from './test-utils'

const promptMocks = vi.hoisted(() => ({
  getPrompts: vi.fn(),
  deletePrompt: vi.fn(),
  publishPrompt: vi.fn(),
}))

const toolMocks = vi.hoisted(() => ({
  getTools: vi.fn(),
  deleteTool: vi.fn(),
  enableTool: vi.fn(),
  disableTool: vi.fn(),
}))

vi.mock('@/services/prompt', () => ({ promptService: promptMocks }))
vi.mock('@/services/tool', () => ({ toolService: toolMocks }))

const draftPrompt = {
  id: 1,
  name: '客服助手',
  description: '处理客服问答',
  category: '客服',
  tags: ['问答'],
  content: '你是一个客服助手',
  variables: [],
  version: 'v1.0',
  status: 'draft',
} as unknown as PromptRead

const enabledTool = {
  id: 1,
  name: '天气查询',
  description: '查询天气',
  type: 'http_api',
  status: 'enabled',
  config: null,
  function_definition: null,
  call_count_7d: 12,
  success_rate: 0.98,
  avg_latency: 120,
  created_by: 'admin',
} as unknown as ToolRead

beforeEach(() => {
  promptMocks.getPrompts.mockResolvedValue({ items: [draftPrompt], total: 1, page: 1, page_size: 5 })
  toolMocks.getTools.mockResolvedValue({ items: [enabledTool], total: 1, page: 1, page_size: 5 })
})

describe('Prompt 列表 — 按钮级权限（mock 数据）', () => {
  it('无权限时不显示创建与行内操作', async () => {
    renderWithAuth(<PromptList />, { permissions: [] })

    expect(await screen.findByText('客服助手')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /创建Prompt/ })).not.toBeInTheDocument()
    expect(screen.queryByTitle('发布')).not.toBeInTheDocument()
    expect(screen.queryByTitle('编辑')).not.toBeInTheDocument()
    expect(screen.queryByTitle('删除')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '版本' })).not.toBeInTheDocument()
  })

  it('只读权限仅显示版本入口', async () => {
    renderWithAuth(<PromptList />, { permissions: ['prompt:list'] })

    expect(await screen.findByText('客服助手')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '版本' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /创建Prompt/ })).not.toBeInTheDocument()
    expect(screen.queryByTitle('编辑')).not.toBeInTheDocument()
  })

  it('完整权限显示全部操作按钮', async () => {
    renderWithAuth(<PromptList />, {
      permissions: ['prompt:list', 'prompt:create', 'prompt:publish', 'prompt:update', 'prompt:delete'],
    })

    expect(await screen.findByText('客服助手')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /创建Prompt/ })).toBeInTheDocument()
    expect(screen.getByTitle('发布')).toBeInTheDocument()
    expect(screen.getByTitle('编辑')).toBeInTheDocument()
    expect(screen.getByTitle('删除')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '版本' })).toBeInTheDocument()
  })

  it('模块通配符 prompt:* 放行全部操作', async () => {
    renderWithAuth(<PromptList />, { permissions: ['prompt:*'] })

    expect(await screen.findByText('客服助手')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /创建Prompt/ })).toBeInTheDocument()
    expect(screen.getByTitle('删除')).toBeInTheDocument()
  })
})

describe('工具列表 — 按钮级权限（mock 数据）', () => {
  it('只读权限隐藏创建、启停、编辑与删除', async () => {
    renderWithAuth(<ToolList />, { permissions: ['tool:list'] })

    expect(await screen.findByText('天气查询')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /创建工具/ })).not.toBeInTheDocument()
    expect(screen.queryByTitle('停用')).not.toBeInTheDocument()
    expect(screen.queryByTitle('编辑')).not.toBeInTheDocument()
    expect(screen.queryByTitle('删除')).not.toBeInTheDocument()
  })

  it('更新与删除权限显示对应按钮', async () => {
    renderWithAuth(<ToolList />, { permissions: ['tool:list', 'tool:update', 'tool:delete'] })

    expect(await screen.findByText('天气查询')).toBeInTheDocument()
    expect(screen.getByTitle('停用')).toBeInTheDocument()
    expect(screen.getByTitle('编辑')).toBeInTheDocument()
    expect(screen.getByTitle('删除')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /创建工具/ })).not.toBeInTheDocument()
  })

  it('创建权限显示创建按钮', async () => {
    renderWithAuth(<ToolList />, { permissions: ['tool:list', 'tool:create'] })

    expect(await screen.findByText('天气查询')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /创建工具/ })).toBeInTheDocument()
  })
})
