import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import KnowledgeDetail from '@/pages/knowledge/Detail'
import KnowledgeSegments from '@/pages/knowledge/Segments'
import type { KnowledgeBaseRead, SegmentRead } from '@/services/api/knowledge'
import { AuthTestProvider } from './test-utils'

const knowledgeMocks = vi.hoisted(() => ({
  getKnowledgeBase: vi.fn(),
  getDocuments: vi.fn(),
  getSegments: vi.fn(),
  getDocumentSegments: vi.fn(),
  updateSegment: vi.fn(),
  deleteSegment: vi.fn(),
  updateKnowledgeBaseConfig: vi.fn(),
}))

vi.mock('@/services/knowledge', () => ({ knowledgeService: knowledgeMocks }))

const kb = {
  id: 1,
  name: '产品知识库',
  description: '产品文档',
  status: 'ready',
  document_count: 0,
  segment_count: 1,
  embedding_model: 'text-embedding-3-small',
  chunk_method: 'fixed',
  chunk_size: 500,
  chunk_overlap: 50,
  retrieval_strategy: 'hybrid',
  top_k: 5,
  similarity_threshold: 0.7,
  created_by: 'admin',
  created_at: '2026-12-20T10:00:00',
  updated_at: '2026-12-20T10:00:00',
} as unknown as KnowledgeBaseRead

const segment = {
  id: 11,
  knowledge_base_id: 1,
  document_id: 1,
  position: 1,
  content: '第一段内容',
  word_count: 5,
  token_count: 6,
  hit_count: 0,
  created_at: '2026-12-20T10:00:00',
  updated_at: '2026-12-20T10:00:00',
} as unknown as SegmentRead

beforeEach(() => {
  knowledgeMocks.getKnowledgeBase.mockResolvedValue(kb)
  knowledgeMocks.getDocuments.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 5 })
  knowledgeMocks.getSegments.mockResolvedValue({ items: [segment], total: 1, page: 1, page_size: 5 })
})

function renderDetail(permissions: string[]) {
  return render(
    <MemoryRouter initialEntries={['/knowledge/1']}>
      <AuthTestProvider permissions={permissions}>
        <Routes>
          <Route path="/knowledge/:id" element={<KnowledgeDetail />} />
        </Routes>
      </AuthTestProvider>
    </MemoryRouter>,
  )
}

function renderSegments(permissions: string[]) {
  return render(
    <MemoryRouter initialEntries={['/knowledge/1/segments']}>
      <AuthTestProvider permissions={permissions}>
        <Routes>
          <Route path="/knowledge/:id/segments" element={<KnowledgeSegments />} />
        </Routes>
      </AuthTestProvider>
    </MemoryRouter>,
  )
}

describe('知识库配置 — 只读权限', () => {
  it('无 knowledge:update 时配置输入全部禁用', async () => {
    const user = userEvent.setup()
    renderDetail(['knowledge:list'])
    await screen.findByText('产品知识库')

    await user.click(screen.getByRole('tab', { name: '配置' }))

    const inputs = screen.getAllByRole('spinbutton')
    expect(inputs.length).toBeGreaterThan(0)
    inputs.forEach(input => expect(input).toBeDisabled())
    expect(screen.queryByRole('button', { name: '保存配置' })).not.toBeInTheDocument()
  })

  it('具备 knowledge:update 时配置可编辑并显示保存按钮', async () => {
    const user = userEvent.setup()
    renderDetail(['knowledge:list', 'knowledge:update'])
    await screen.findByText('产品知识库')

    await user.click(screen.getByRole('tab', { name: '配置' }))

    screen.getAllByRole('spinbutton').forEach(input => expect(input).not.toBeDisabled())
    expect(screen.getByRole('button', { name: '保存配置' })).toBeInTheDocument()
  })
})

describe('知识库分段 — 编辑与删除权限', () => {
  it('只读用户看不到编辑与删除分段按钮', async () => {
    renderSegments(['knowledge:list'])
    expect(await screen.findByText('第一段内容')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument()
    expect(screen.queryByTitle('删除分段')).not.toBeInTheDocument()
  })

  it('具备更新与删除权限时显示对应按钮', async () => {
    renderSegments(['knowledge:list', 'knowledge:update', 'knowledge:delete'])
    expect(await screen.findByText('第一段内容')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument()
    expect(screen.getByTitle('删除分段')).toBeInTheDocument()
  })
})
