import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  apiClient,
  ApiError,
  isPermissionDeniedError,
  isUnauthorizedError,
  PermissionDeniedError,
  PERMISSION_DENIED_EVENT,
  SESSION_EXPIRED_EVENT,
  tokenStorage,
  UnauthorizedError,
} from '@/services/api/client'
import { API_BASE } from '@/services/config'

function mockResponse(status: number, body: unknown) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  } as unknown as Response
}

function stubFetch(response: Response) {
  const fn = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  localStorage.clear()
})

describe('tokenStorage', () => {
  it('读写与清除 access_token', () => {
    expect(tokenStorage.get()).toBeNull()
    tokenStorage.set('token-abc')
    expect(tokenStorage.get()).toBe('token-abc')
    tokenStorage.remove()
    expect(tokenStorage.get()).toBeNull()
  })
})

describe('apiClient — 401/403 统一处理', () => {
  it('HTTP 401 清除登录态并派发会话失效事件', async () => {
    tokenStorage.set('expired-token')
    localStorage.setItem('user', JSON.stringify({ username: 'admin' }))
    const listener = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, listener)
    stubFetch(mockResponse(401, { code: 401, message: '登录已过期' }))

    await expect(apiClient.get('/users/me')).rejects.toBeInstanceOf(UnauthorizedError)

    expect(tokenStorage.get()).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener)
  })

  it('业务码 401（HTTP 200）同样清除登录态', async () => {
    tokenStorage.set('expired-token')
    stubFetch(mockResponse(200, { code: 401, message: '未登录' }))

    await expect(apiClient.get('/users/me')).rejects.toBeInstanceOf(UnauthorizedError)
    expect(tokenStorage.get()).toBeNull()
  })

  it('HTTP 403 抛出无权限错误但保留登录态', async () => {
    tokenStorage.set('valid-token')
    const listener = vi.fn()
    window.addEventListener(PERMISSION_DENIED_EVENT, listener)
    stubFetch(mockResponse(403, { code: 403, message: '无权限' }))

    const error = await apiClient.get('/users').catch((err: unknown) => err)

    expect(error).toBeInstanceOf(PermissionDeniedError)
    expect(isPermissionDeniedError(error)).toBe(true)
    expect(tokenStorage.get()).toBe('valid-token')
    expect(listener).toHaveBeenCalledTimes(1)
    expect((listener.mock.calls[0][0] as CustomEvent).detail.message).toBe('无权限')
    window.removeEventListener(PERMISSION_DENIED_EVENT, listener)
  })

  it('业务码 403 不触发会话失效', async () => {
    tokenStorage.set('valid-token')
    const listener = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, listener)
    stubFetch(mockResponse(200, { code: 403, message: '无权限' }))

    await expect(apiClient.delete('/roles/1')).rejects.toBeInstanceOf(PermissionDeniedError)
    expect(listener).not.toHaveBeenCalled()
    expect(tokenStorage.get()).toBe('valid-token')
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener)
  })

  it('isUnauthorizedError 可识别状态码对象', () => {
    expect(isUnauthorizedError(new UnauthorizedError())).toBe(true)
    expect(isUnauthorizedError({ status: 401 })).toBe(true)
    expect(isUnauthorizedError(new Error('x'))).toBe(false)
  })
})

describe('apiClient — 请求与响应', () => {
  it('成功响应解包 data 字段', async () => {
    stubFetch(mockResponse(200, { code: 200, data: { id: 1, username: 'admin' } }))
    const user = await apiClient.get<{ id: number; username: string }>('/users/me')
    expect(user).toEqual({ id: 1, username: 'admin' })
  })

  it('无 data 包装时返回原始 JSON', async () => {
    stubFetch(mockResponse(200, { id: 2 }))
    await expect(apiClient.get('/x')).resolves.toEqual({ id: 2 })
  })

  it('为已登录请求附加 Bearer 头', async () => {
    tokenStorage.set('abc123')
    const fetchMock = stubFetch(mockResponse(200, { code: 200, data: null }))

    await apiClient.get('/agents')

    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer abc123')
  })

  it('POST 发送 JSON 请求体', async () => {
    const fetchMock = stubFetch(mockResponse(200, { code: 200, data: { id: 3 } }))

    await apiClient.post('/roles', { name: '运营' })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${API_BASE}/roles`)
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ name: '运营' }))
  })

  it('FormData 上传时不设置 Content-Type', async () => {
    const fetchMock = stubFetch(mockResponse(200, { code: 200, data: { id: 4 } }))
    const form = new FormData()
    form.append('file', new Blob(['hello']), 'a.txt')

    await apiClient.post('/knowledge/1/documents', form)

    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined()
    expect(init.body).toBe(form)
  })

  it('GET 拼接查询参数并跳过空值', async () => {
    const fetchMock = stubFetch(mockResponse(200, { code: 200, data: { items: [], total: 0 } }))

    await apiClient.get('/users', { params: { page: 2, page_size: 10, keyword: undefined, status: null } })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('page=2')
    expect(url).toContain('page_size=10')
    expect(url).not.toContain('keyword')
    expect(url).not.toContain('status')
  })

  it('其他 HTTP 错误抛出 ApiError 并保留状态码', async () => {
    stubFetch(mockResponse(500, { message: '服务器内部错误' }))

    const error = await apiClient.get('/tools').catch((err: unknown) => err)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(500)
    expect((error as ApiError).message).toBe('服务器内部错误')
  })

  it('非 200 业务码抛出 ApiError', async () => {
    stubFetch(mockResponse(200, { code: 40001, message: '参数错误' }))

    await expect(apiClient.put('/users/1', {})).rejects.toThrow('参数错误')
  })
})
