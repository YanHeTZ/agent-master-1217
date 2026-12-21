import { createContext, useContext } from 'react'
import type { CurrentUser } from '@/services/types/auth'

export interface AuthContextValue {
  user: CurrentUser | null
  permissions: string[]
  isSuperuser: boolean
  loading: boolean
  initialized: boolean
  error: string | null
  hasPermission: (code: string) => boolean
  hasAnyPermission: (codes: string[]) => boolean
  refresh: () => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}

export function usePermission() {
  const { hasPermission, hasAnyPermission, isSuperuser } = useAuth()
  return { hasPermission, hasAnyPermission, isSuperuser }
}
