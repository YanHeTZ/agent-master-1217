/**
 * 权限匹配纯函数：与后端 `src/core/auth.py::has_permission` 保持完全一致。
 * 顺序：超管 → 全局通配 `*` → 精确匹配 → `模块:*` → 拒绝。
 * 禁止前缀/子串匹配，大小写敏感。
 */
export function matchesPermission(
  permissions: readonly string[],
  isSuperuser: boolean,
  requiredCode: string,
): boolean {
  if (isSuperuser) return true
  if (permissions.includes('*')) return true
  if (permissions.includes(requiredCode)) return true

  const parts = requiredCode.split(':')
  if (parts.length === 2 && parts[0] && parts[1] && permissions.includes(`${parts[0]}:*`)) {
    return true
  }
  return false
}
