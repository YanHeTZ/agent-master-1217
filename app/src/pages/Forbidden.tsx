import { Link } from 'react-router-dom'
import { ShieldX, Home, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'

interface ForbiddenProps {
  embedded?: boolean
}

export default function Forbidden({ embedded = false }: ForbiddenProps) {
  const { logout } = useAuth()

  return (
    <div className={embedded ? 'p-6' : 'min-h-[100dvh] flex items-center justify-center bg-gray-50 p-6'}>
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
          <ShieldX className="h-8 w-8 text-red-500" />
        </div>
        <div className="mt-6 text-5xl font-bold tracking-tighter text-gray-900">403</div>
        <h1 className="mt-3 text-xl font-semibold text-gray-900">无权限访问该页面</h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          当前账号没有访问此资源所需的权限。如需使用，请联系管理员为你的角色分配对应权限。
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button asChild>
            <Link to="/">
              <Home className="mr-2 h-4 w-4" />
              返回首页
            </Link>
          </Button>
          <Button variant="outline" onClick={logout}>
            <LogOut className="mr-2 h-4 w-4" />
            退出登录
          </Button>
        </div>
      </div>
    </div>
  )
}
