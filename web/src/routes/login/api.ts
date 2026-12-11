export type AuthMode = 'login' | 'register'

export async function authenticate(
  mode: AuthMode,
  username: string,
  password: string,
): Promise<void> {
  const response = await fetch(
    `/api/v1/auth/${mode === 'login' ? 'login' : 'register'}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    },
  )
  const payload = (await response.json()) as { message?: string }
  if (!response.ok) throw new Error(payload.message ?? '认证失败')
}
