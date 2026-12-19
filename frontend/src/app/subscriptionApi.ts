const apiBase = (import.meta.env.VITE_SUBSCRIPTIONS_API_URL || '').replace(/\/$/, '')
export const subscriptionsApiEnabled = Boolean(apiBase)
export const weeklyEmailsEnabled = import.meta.env.VITE_EMAIL_UPDATES_ENABLED === 'true'

export async function subscribeToUpdates(email: string) {
  const response = await fetch(apiBase, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, consent: true }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.error?.message || `Signup failed (${response.status}).`)
  return data.message as string
}

export async function unsubscribeFromUpdates(token: string) {
  const response = await fetch(`${apiBase}/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.error?.message || `Unsubscribe failed (${response.status}).`)
  return data.message as string
}
