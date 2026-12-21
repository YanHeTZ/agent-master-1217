import { beforeEach, describe, expect, it } from 'vitest'
import { mockAuthService } from '@/services/mock/auth'
import { tokenStorage } from '@/services/api/client'

describe('mockAuthService — mock 模式登录与当前用户', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('登录后写入 access_token 并返回 bearer 令牌', async () => {
    const result = await mockAuthService.login({
      username: 'admin',
      password: '123456',
      captcha_key: 'mock-captcha-key',
      captcha_code: '0000',
    })

    expect(result.access_token).toMatch(/^mock-token-/)
    expect(result.token_type).toBe('bearer')
    expect(tokenStorage.get()).toBe(result.access_token)
  })

  it('登录时缓存用户信息', async () => {
    await mockAuthService.login({
      username: 'operator',
      password: '123456',
      captcha_key: 'mock-captcha-key',
      captcha_code: '0000',
    })

    const cached = JSON.parse(localStorage.getItem('user') ?? '{}')
    expect(cached.username).toBe('operator')
  })

  it('缺少用户名或密码时登录失败', async () => {
    await expect(
      mockAuthService.login({ username: '', password: '', captcha_key: 'k', captcha_code: 'c' }),
    ).rejects.toThrow('请输入用户名和密码')
  })

  it('getCurrentUser 返回超级管理员与通配权限', async () => {
    localStorage.setItem('user', JSON.stringify({ username: 'admin' }))

    const user = await mockAuthService.getCurrentUser()

    expect(user.username).toBe('admin')
    expect(user.is_superuser).toBe(true)
    expect(user.permissions).toEqual(['*'])
    expect(user.roles[0].code).toBe('admin')
  })

  it('getCurrentUser 无缓存时回退到 admin', async () => {
    const user = await mockAuthService.getCurrentUser()
    expect(user.username).toBe('admin')
  })

  it('isLoggedIn 依据 token 判断', async () => {
    expect(mockAuthService.isLoggedIn()).toBe(false)
    await mockAuthService.login({
      username: 'admin',
      password: '123456',
      captcha_key: 'mock-captcha-key',
      captcha_code: '0000',
    })
    expect(mockAuthService.isLoggedIn()).toBe(true)
  })

  it('logout 清除 token 与用户缓存', async () => {
    await mockAuthService.login({
      username: 'admin',
      password: '123456',
      captcha_key: 'mock-captcha-key',
      captcha_code: '0000',
    })

    mockAuthService.logout()

    expect(tokenStorage.get()).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
  })
})
