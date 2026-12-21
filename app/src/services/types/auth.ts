export interface RoleBrief {
  id: number
  code: string
  name: string
}

export interface CurrentUser {
  id: number
  username: string
  email: string
  is_active: boolean
  is_superuser: boolean
  roles: RoleBrief[]
  permissions: string[]
}
