import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authService } from '@/services/auth'
import type { CurrentUser } from '@/services/types/auth'
import { matchesPermission } from '@/lib/permission'
import { SESSION_EXPIRED_EVENT, isUnauthorizedError } from '@/services/api/client'
import { AuthContext, type AuthContextValue } from './auth-context'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [loading, setLoading] = useState(() => authService.isLoggedIn())
  const [initialized, setInitialized] = useState(() => !authService.isLoggedIn())
  const [error, setError] = useState<string | null>(null)
  const inflight = useRef<Promise<void> | null>(null)

  const refresh = useCallback(async () => {
    if (!authService.isLoggedIn()) {
      setUser(null)
      setLoading(false)
      setInitialized(true)
      return
    }
    if (inflight.current) return inflight.current

    const task = (async () => {
      setLoading(true)
      setError(null)
      try {
        const current = await authService.getCurrentUser()
        setUser(current)
        localStorage.setItem('user', JSON.stringify(current))
      } catch (err) {
        if (isUnauthorizedError(err)) {
          setUser(null)
          setError(null)
        } else {
          // 网络错误等：保留 token，不清登录态，允许重试
          setError(err instanceof Error ? err.message : '加载用户权限失败，请重试')
        }
      } finally {
        setLoading(false)
        setInitialized(true)
        inflight.current = null
      }
    })()

    inflight.current = task
    return task
  }, [])

  useEffect(() => {
    let cancelled = false
    const bootstrap = async () => {
      if (!authService.isLoggedIn()) {
        setInitialized(true)
        setLoading(false)
        return
      }
      await refresh()
      if (cancelled) return
    }
    void bootstrap()
    return () => {
      cancelled = true
    }
  }, [refresh])

  useEffect(() => {
    const onSessionExpired = () => {
      setUser(null)
      setLoading(false)
      setInitialized(true)
      setError(null)
      if (window.location.pathname !== '/login') {
        navigate('/login', { replace: true })
      }
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)
  }, [navigate])

  const hasPermission = useCallback(
    (code: string) => matchesPermission(user?.permissions ?? [], user?.is_superuser ?? false, code),
    [user],
  )

  const hasAnyPermission = useCallback(
    (codes: string[]) => codes.some(code => hasPermission(code)),
    [hasPermission],
  )

  const logout = useCallback(() => {
    authService.logout()
    setUser(null)
    setError(null)
    navigate('/login', { replace: true })
  }, [navigate])

  const value: AuthContextValue = {
    user,
    permissions: user?.permissions ?? [],
    isSuperuser: user?.is_superuser ?? false,
    loading,
    initialized,
    error,
    hasPermission,
    hasAnyPermission,
    refresh,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
