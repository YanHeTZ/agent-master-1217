import { describe, expect, it } from 'vitest'
import { matchesPermission } from '@/lib/permission'

describe('matchesPermission — 与后端 has_permission 对齐', () => {
  it('超级管理员拥有任何权限', () => {
    expect(matchesPermission([], true, 'agent:delete')).toBe(true)
  })

  it('全局通配符 * 放行所有权限', () => {
    expect(matchesPermission(['*'], false, 'permission:delete')).toBe(true)
  })

  it('精确权限码匹配', () => {
    expect(matchesPermission(['agent:list'], false, 'agent:list')).toBe(true)
  })

  it('模块通配符匹配同模块动作', () => {
    expect(matchesPermission(['agent:*'], false, 'agent:create')).toBe(true)
  })

  it('模块通配符不影响其他模块', () => {
    expect(matchesPermission(['agent:*'], false, 'model:create')).toBe(false)
  })

  it('未授予的权限码拒绝访问', () => {
    expect(matchesPermission(['agent:list'], false, 'agent:delete')).toBe(false)
  })

  it('不做前缀匹配', () => {
    expect(matchesPermission(['agent:list'], false, 'agent:li')).toBe(false)
  })

  it('不做子串匹配', () => {
    expect(matchesPermission(['agent:list:extra'], false, 'agent:list')).toBe(false)
  })

  it('大小写敏感', () => {
    expect(matchesPermission(['Agent:List'], false, 'agent:list')).toBe(false)
  })

  it('空权限码在无通配时拒绝', () => {
    expect(matchesPermission(['agent:list'], false, '')).toBe(false)
  })

  it('全局通配符放行空权限码（与后端顺序一致）', () => {
    expect(matchesPermission(['*'], false, '')).toBe(true)
  })

  it('空权限列表拒绝访问', () => {
    expect(matchesPermission([], false, 'user:list')).toBe(false)
  })

  it('模块通配符要求冒号两侧均非空', () => {
    expect(matchesPermission(['agent:*'], false, 'agent:')).toBe(false)
    expect(matchesPermission(['*:list'], false, ':list')).toBe(false)
  })
})
