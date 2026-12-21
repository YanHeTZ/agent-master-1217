import type { ReactElement, ReactNode } from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '@/contexts/auth-context'
import { matchesPermission } from '@/lib/permission'
import type { CurrentUser } from '@/services/types/auth'

export function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 1,
    username: 'tester',
    email: 'tester@example.com',
    is_active: true,
    is_superuser: false,
    roles: [{ id: 2, code: 'operator', name: '运营' }],
    permissions: [],
    ...overrides,
  }
}

export interface AuthOptions {
  user?: CurrentUser | null
  permissions?: string[]
  isSuperuser?: boolean
  loading?: boolean
  initialized?: boolean
  error?: string | null
}

export function makeAuthValue(options: AuthOptions = {}) {
  const user = options.user === undefined
    ? makeUser({ permissions: options.permissions ?? [], is_superuser: options.isSuperuser ?? false })
    : options.user
  const permissions = options.permissions ?? user?.permissions ?? []
  const isSuperuser = options.isSuperuser ?? user?.is_superuser ?? false

  const hasPermission = (code: string) => matchesPermission(permissions, isSuperuser, code)
  const hasAnyPermission = (codes: string[]) => codes.some((code) => hasPermission(code))

  return {
    user,
    permissions,
    isSuperuser,
    loading: options.loading ?? false,
    initialized: options.initialized ?? true,
    error: options.error ?? null,
    hasPermission,
    hasAnyPermission,
    refresh: vi.fn(async () => {}),
    logout: vi.fn(),
  }
}

export function AuthTestProvider({
  children,
  ...options
}: AuthOptions & { children: ReactNode }) {
  return <AuthContext.Provider value={makeAuthValue(options)}>{children}</AuthContext.Provider>
}

export function renderWithAuth(
  ui: ReactElement,
  options: AuthOptions = {},
  initialEntries: string[] = ['/'],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthTestProvider {...options}>{ui}</AuthTestProvider>
    </MemoryRouter>,
  )
}
