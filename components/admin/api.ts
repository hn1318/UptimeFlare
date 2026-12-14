import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type AdminUser = {
  id: number
  username: string
  role: 'admin' | 'viewer'
  disabled: boolean
  createdAt: number
  lastLoginAt?: number | null
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Thin fetch wrapper that unwraps JSON errors from the admin API. */
export async function apiFetch<T = any>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })

  const text = await res.text()
  let data: any = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: text }
    }
  }

  if (!res.ok) {
    throw new ApiError(data?.error || `请求失败 (${res.status})`, res.status)
  }
  return data as T
}

export const api = {
  get: <T = any,>(url: string) => apiFetch<T>(url),
  post: <T = any,>(url: string, body?: unknown) =>
    apiFetch<T>(url, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T = any,>(url: string, body?: unknown) =>
    apiFetch<T>(url, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) }),
  del: <T = any,>(url: string) => apiFetch<T>(url, { method: 'DELETE' }),
}

type AuthState = {
  loading: boolean
  user: AdminUser | null
  needsBootstrap: boolean
  reload: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState>({
  loading: true,
  user: null,
  needsBootstrap: false,
  reload: async () => {},
  logout: async () => {},
})

export const AuthProvider = AuthContext.Provider

export function useAdminAuth(): AuthState {
  return useContext(AuthContext)
}

export function useAuthState(): AuthState {
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<AdminUser | null>(null)
  const [needsBootstrap, setNeedsBootstrap] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get('/api/admin/auth')
      setUser(data.authenticated ? data.user : null)
      setNeedsBootstrap(!!data.needsBootstrap)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.del('/api/admin/auth')
    } finally {
      setUser(null)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  return { loading, user, needsBootstrap, reload, logout }
}

/** Simple data loader with reload support. */
export function useLoader<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(!!url)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!url) return
    setLoading(true)
    setError(null)
    try {
      setData(await api.get<T>(url))
    } catch (e: any) {
      setError(e?.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }, [url])

  useEffect(() => {
    reload()
  }, [reload])

  return { data, loading, error, reload, setData }
}
