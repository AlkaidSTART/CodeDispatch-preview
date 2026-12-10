export async function hasActiveSession() {
  try {
    const response = await fetch('/api/v1/auth/me', {
      credentials: 'include',
    })
    return response.ok
  } catch {
    return false
  }
}
