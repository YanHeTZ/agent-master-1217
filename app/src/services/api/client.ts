import { API_BASE } from '../config'

export const SESSION_EXPIRED_EVENT = 'auth:session-expired'
export const PERMISSION_DENIED_EVENT = 'auth:permission-denied'

export class UnauthorizedError extends Error {
  readonly status = 401
  constructor(message = '未登录或 token 已过期') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

export class PermissionDeniedError extends Error {
  readonly status = 403
  constructor(message = '无权限访问该资源') {
    super(message)
    this.name = 'PermissionDeniedError'
  }
}

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function isUnauthorizedError(err: unknown): boolean {
  if (err instanceof UnauthorizedError) return true
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (err instanceof PermissionDeniedError) return true
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 403
}

// Token 管理
export const tokenStorage = {
  get: () => localStorage.getItem('access_token'),
  set: (token: string) => localStorage.setItem('access_token', token),
  remove: () => localStorage.removeItem('access_token'),
}

interface ApiEnvelope<T = unknown> {
  code?: number
  message?: string
  data?: T
}

function clearSession() {
  tokenStorage.remove()
  localStorage.removeItem('user')
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
}

class ApiClient {
  private baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const token = tokenStorage.get()
    if (token) headers['Authorization'] = `Bearer ${token}`
    return headers
  }

  private async handleResponse<T>(res: Response): Promise<T> {
    const contentType = res.headers.get('content-type') ?? ''
    let json: ApiEnvelope<T> | null = null
    if (contentType.includes('application/json')) {
      try {
        json = (await res.json()) as ApiEnvelope<T>
      } catch {
        json = null
      }
    }

    const businessCode = json?.code

    // 401：HTTP 状态或业务码，统一清态并触发会话失效（由 AuthProvider 跳转登录页）
    if (res.status === 401 || businessCode === 401) {
      clearSession()
      throw new UnauthorizedError(json?.message || '未登录或 token 已过期')
    }

    // 403：保持登录态，只抛出可识别的无权限错误，并通知界面提示
    if (res.status === 403 || businessCode === 403) {
      const message = json?.message || '无权限访问该资源'
      window.dispatchEvent(new CustomEvent(PERMISSION_DENIED_EVENT, { detail: { message } }))
      throw new PermissionDeniedError(message)
    }

    if (!res.ok) {
      throw new ApiError(json?.message || `API Error: ${res.status}`, res.status)
    }

    if (businessCode !== undefined && businessCode !== 200 && businessCode !== 0) {
      throw new ApiError(json?.message || '请求失败', res.status)
    }

    if (!json) return undefined as T
    return (json.data !== undefined ? json.data : json) as T
  }

  async get<T>(path: string, options?: { params?: Record<string, unknown> }): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`, window.location.origin)
    if (options?.params) {
      Object.entries(options.params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value))
        }
      })
    }
    const res = await fetch(url.toString(), { headers: this.getHeaders() })
    return this.handleResponse<T>(res)
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const isFormData = body instanceof FormData
    const headers = this.getHeaders()
    if (isFormData) delete headers['Content-Type'] // let browser set multipart boundary
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: isFormData ? body : body ? JSON.stringify(body) : undefined,
    })
    return this.handleResponse<T>(res)
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: body ? JSON.stringify(body) : undefined,
    })
    return this.handleResponse<T>(res)
  }

  async delete<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    })
    return this.handleResponse<T>(res)
  }
}

export const apiClient = new ApiClient(API_BASE)
