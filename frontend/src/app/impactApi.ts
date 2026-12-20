const apiUrl = (import.meta.env.VITE_IMPACT_API_URL || '').replace(/\/$/, '')
export const impactApiEnabled = Boolean(apiUrl)
export type ImpactSummary = { availableOfferings: number; activeClaims: number; completedRescues: number; weddingRescues: number; weddingOfferings: number; updatedAt: string }

export async function fetchImpactSummary(): Promise<ImpactSummary> {
  const response = await fetch(apiUrl)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.error?.message || `Impact request failed (${response.status}).`)
  return data as ImpactSummary
}
