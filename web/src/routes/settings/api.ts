import type { AuthMe, Settings, SettingsPageData } from './types'

const API_BASE = ''

export async function fetchSettingsPageData(): Promise<SettingsPageData> {
  const [settingsResponse, meResponse] = await Promise.all([
    fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
    fetch(`${API_BASE}/api/v1/auth/me`, { credentials: 'include' }),
  ])
  const payload = (await settingsResponse.json()) as {
    data?: Settings
    message?: string
  }
  const me = (await meResponse.json()) as {
    data?: AuthMe
    message?: string
  }
  if (!settingsResponse.ok || !meResponse.ok) {
    throw new Error(me.message ?? payload.message ?? '读取平台设置失败')
  }
  return {
    settings: payload.data ?? null,
    username: me.data?.username ?? '',
  }
}

export async function disconnectProvider(provider: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/auth/${provider}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  })
  if (!response.ok) {
    const payload = (await response.json()) as { message?: string }
    throw new Error(payload.message ?? '断开平台连接失败')
  }
}

export async function startProviderAuthorization(
  provider: string,
): Promise<string> {
  const response = await fetch(`${API_BASE}/api/v1/auth/${provider}/start`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  })
  const payload = (await response.json()) as {
    data?: { authorization_url: string }
    message?: string
  }
  if (!response.ok || !payload.data?.authorization_url) {
    throw new Error(payload.message ?? '无法开始平台授权')
  }
  return payload.data.authorization_url
}

export async function signOut(): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/auth/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  })
  if (!response.ok) throw new Error('退出登录失败')
}
