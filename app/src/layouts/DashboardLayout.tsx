import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bot,
  Settings,
  Database,
  FileText,
  LayoutDashboard,
  Brain,
  Wrench,
  MessageSquare,
  BarChart3,
  ChevronRight,
  ChevronDown,
  User,
  LogOut,
  Home,
} from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { useEffect, useState } from 'react'
import { useAuth, usePermission } from '@/contexts/auth-context'
import { PERMISSION_DENIED_EVENT } from '@/services/api/client'

interface MenuItem {
  path: string
  icon: React.ComponentType<{ className?: string }>
  label: string
}

interface SystemMenuItem {
  path: string
  label: string
  permission?: string
}

export default function DashboardLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading, initialized, error, refresh, logout } = useAuth()
  const { hasPermission } = usePermission()
  const [systemMenuOpen, setSystemMenuOpen] = useState(false)
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null)

  useEffect(() => {
    const onDenied = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail
      setPermissionNotice(detail?.message || '无权限访问该资源')
    }
    window.addEventListener(PERMISSION_DENIED_EVENT, onDenied)
    return () => window.removeEventListener(PERMISSION_DENIED_EVENT, onDenied)
  }, [])

  useEffect(() => {
    if (!permissionNotice) return
    const timer = window.setTimeout(() => setPermissionNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [permissionNotice])

  const showModel = hasPermission('model:list') || hasPermission('provider:list')
  const modelPath = hasPermission('model:list') ? '/models' : '/models/providers'

  // 仅用于面包屑的完整路径映射
  const allMenuItems: MenuItem[] = [
    { path: '/', icon: LayoutDashboard, label: '工作台' },
    { path: '/agents', icon: Bot, label: 'Agent管理' },
    { path: '/models', icon: Brain, label: '模型管理' },
    { path: '/models/providers', icon: Brain, label: '供应商管理' },
    { path: '/prompts', icon: FileText, label: 'Prompt管理' },
    { path: '/knowledge', icon: Database, label: '知识库' },
    { path: '/tools', icon: Wrench, label: '工具管理' },
    { path: '/conversations', icon: MessageSquare, label: '对话日志' },
    { path: '/analytics', icon: BarChart3, label: '数据统计' },
  ]

  const menuItems: MenuItem[] = [
    { path: '/', icon: LayoutDashboard, label: '工作台' },
    ...(hasPermission('agent:list') ? [{ path: '/agents', icon: Bot, label: 'Agent管理' }] : []),
    ...(showModel ? [{ path: modelPath, icon: Brain, label: '模型管理' }] : []),
    ...(hasPermission('prompt:list') ? [{ path: '/prompts', icon: FileText, label: 'Prompt管理' }] : []),
    ...(hasPermission('knowledge:list') ? [{ path: '/knowledge', icon: Database, label: '知识库' }] : []),
    ...(hasPermission('tool:list') ? [{ path: '/tools', icon: Wrench, label: '工具管理' }] : []),
    { path: '/conversations', icon: MessageSquare, label: '对话日志' },
    { path: '/analytics', icon: BarChart3, label: '数据统计' },
  ]

  const allSystemMenuItems: SystemMenuItem[] = [
    { path: '/system/users', label: '用户管理', permission: 'user:list' },
    { path: '/system/roles', label: '角色管理', permission: 'role:list' },
    { path: '/system/permissions', label: '权限管理', permission: 'permission:list' },
    { path: '/system/api-keys', label: 'API密钥' },
    { path: '/system/audit', label: '审计日志' },
    { path: '/system/alerts', label: '告警规则' },
    { path: '/system/settings', label: '系统配置' },
  ]

  const systemMenuItems = allSystemMenuItems.filter(
    item => !item.permission || hasPermission(item.permission),
  )

  const isSystemPath = location.pathname.startsWith('/system')

  // 生成面包屑
  const getBreadcrumbs = () => {
    const paths = location.pathname.split('/').filter(Boolean)
    const breadcrumbs = [{ label: '首页', path: '/' }]

    let currentPath = ''
    paths.forEach((path, index) => {
      currentPath += `/${path}`
      const menuItem = allMenuItems.find(item => item.path === currentPath)
      const systemItem = allSystemMenuItems.find(item => item.path === currentPath)

      if (menuItem) {
        breadcrumbs.push({ label: menuItem.label, path: currentPath })
      } else if (systemItem) {
        if (breadcrumbs[breadcrumbs.length - 1].label !== '系统管理') {
          breadcrumbs.push({ label: '系统管理', path: '/system' })
        }
        breadcrumbs.push({ label: systemItem.label, path: currentPath })
      } else if (index === paths.length - 1) {
        breadcrumbs.push({ label: path, path: currentPath })
      }
    })

    return breadcrumbs
  }

  const breadcrumbs = getBreadcrumbs()

  if (!initialized || loading) {
    return (
      <div className="flex min-h-[100dvh] bg-gray-50" role="status" aria-live="polite">
        <aside className="hidden w-64 border-r border-gray-200 bg-white p-6 md:block">
          <div className="h-8 w-32 animate-pulse rounded bg-gray-200" />
          <div className="mt-8 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded bg-gray-100" />
            ))}
          </div>
        </aside>
        <div className="flex-1 p-6">
          <div className="h-8 w-56 animate-pulse rounded bg-gray-200" />
          <div className="mt-6 h-64 animate-pulse rounded bg-white" />
          <span className="sr-only">正在加载用户权限…</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[100dvh] bg-gray-50">
      {/* Left Sidebar */}
      <aside className="flex w-64 flex-col border-r border-gray-200 bg-white">
        {/* Logo Area */}
        <div className="flex h-16 items-center border-b border-gray-200 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 shadow-sm">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-base font-bold text-gray-900">辰光 Agent</div>
              <div className="text-xs text-gray-500">Enterprise</div>
            </div>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          <div className="mb-2 px-3 text-xs font-semibold text-gray-400">平台功能</div>

          {menuItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.path ||
              (item.path !== '/' && location.pathname.startsWith(item.path))
            return (
              <Link key={item.path} to={item.path}>
                <div
                  className={`
                    relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-all
                    ${isActive
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-700 hover:bg-gray-100'
                    }
                  `}
                >
                  {isActive && (
                    <div className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" />
                  )}
                  <Icon className="h-5 w-5 flex-shrink-0" />
                  <span className="text-sm font-medium">{item.label}</span>
                </div>
              </Link>
            )
          })}

          {/* System Menu with Submenu */}
          {systemMenuItems.length > 0 && (
            <div className="pt-4">
              <div className="mb-2 px-3 text-xs font-semibold text-gray-400">系统设置</div>
              <div>
                <div
                  className={`
                    relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-all
                    ${isSystemPath
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-700 hover:bg-gray-100'
                    }
                  `}
                  onClick={() => setSystemMenuOpen(!systemMenuOpen)}
                >
                  {isSystemPath && (
                    <div className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" />
                  )}
                  <Settings className="h-5 w-5 flex-shrink-0" />
                  <span className="flex-1 text-sm font-medium">系统管理</span>
                  {systemMenuOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </div>

                {systemMenuOpen && (
                  <div className="ml-8 mt-1 space-y-1">
                    {systemMenuItems.map((item) => {
                      const isActive = location.pathname === item.path
                      return (
                        <Link key={item.path} to={item.path}>
                          <div
                            className={`
                              cursor-pointer rounded-lg px-3 py-2 text-sm transition-all
                              ${isActive
                                ? 'bg-blue-500 text-white'
                                : 'text-gray-600 hover:bg-gray-100'
                              }
                            `}
                          >
                            {item.label}
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </nav>

        {/* User Area at Bottom */}
        <div className="border-t border-gray-200 p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-all hover:bg-gray-100">
                <Avatar className="h-9 w-9 border-2 border-gray-200">
                  <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white">
                    {(user?.username || '?').slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-gray-900">{user?.username ?? '未登录'}</div>
                  <div className="truncate text-xs text-gray-500">{user?.email ?? '-'}</div>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-400" />
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>我的账户</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate('/profile')}>
                <User className="mr-2 h-4 w-4" />
                <span>个人资料</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/settings')}>
                <Settings className="mr-2 h-4 w-4" />
                <span>账户设置</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-red-600" onClick={logout}>
                <LogOut className="mr-2 h-4 w-4" />
                <span>退出登录</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* Right Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Breadcrumb Bar */}
        <header className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-6">
          <div className="flex items-center gap-2 text-sm">
            {breadcrumbs.map((crumb, index) => (
              <div key={crumb.path} className="flex items-center gap-2">
                {index > 0 && <ChevronRight className="h-4 w-4 text-gray-400" />}
                {index === breadcrumbs.length - 1 ? (
                  <span className="font-medium text-gray-900">{crumb.label}</span>
                ) : (
                  <Link
                    to={crumb.path}
                    className="text-gray-500 transition-colors hover:text-gray-900"
                  >
                    {index === 0 ? <Home className="h-4 w-4" /> : crumb.label}
                  </Link>
                )}
              </div>
            ))}
          </div>
          {permissionNotice && (
            <div role="alert" className="flex items-center gap-2 rounded-md bg-red-50 px-3 py-1.5 text-sm text-red-600">
              {permissionNotice}
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 text-sm text-amber-600">
              <span>{error}</span>
              <Button variant="outline" size="sm" onClick={() => void refresh()}>
                重试
              </Button>
            </div>
          )}
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-auto bg-gray-50">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
