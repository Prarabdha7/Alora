const apiBase = (import.meta.env.VITE_SUBSCRIPTIONS_API_URL || '').replace(/\/$/, '')
export const subscriptionsApiEnabled = Boolean(apiBase)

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
