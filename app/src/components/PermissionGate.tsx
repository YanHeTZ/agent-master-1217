import type { ReactNode } from 'react'
import { usePermission } from '@/contexts/auth-context'

interface PermissionGateProps {
  permission?: string
  anyOf?: string[]
  fallback?: ReactNode
  children: ReactNode
}

export default function PermissionGate({ permission, anyOf, fallback = null, children }: PermissionGateProps) {
  const { hasPermission, hasAnyPermission } = usePermission()

  const allowed = anyOf && anyOf.length > 0
    ? hasAnyPermission(anyOf)
    : permission
      ? hasPermission(permission)
      : true

  return <>{allowed ? children : fallback}</>
}
