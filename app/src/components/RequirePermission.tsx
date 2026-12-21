import type { ReactNode } from 'react'
import { useAuth } from '@/contexts/auth-context'
import { Button } from '@/components/ui/button'
import Forbidden from '@/pages/Forbidden'

interface RequirePermissionProps {
  permission?: string
  anyOf?: string[]
  children: ReactNode
}

export default function RequirePermission({ permission, anyOf, children }: RequirePermissionProps) {
  const { loading, initialized, user, error, refresh, hasPermission, hasAnyPermission } = useAuth()

  if (!initialized || loading) {
    return (
      <div className="p-6 space-y-3" role="status" aria-live="polite">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="h-40 w-full animate-pulse rounded bg-muted" />
        <span className="sr-only">正在加载权限信息…</span>
      </div>
    )
  }

  if (!user) {
    if (error) {
      return (
        <div className="p-6 space-y-3" role="alert">
          <p className="text-sm text-amber-600">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void refresh()}>重试</Button>
        </div>
      )
    }
    return null
  }

  const allowed = anyOf && anyOf.length > 0
    ? hasAnyPermission(anyOf)
    : permission
      ? hasPermission(permission)
      : true

  if (!allowed) return <Forbidden embedded />
  return <>{children}</>
}
