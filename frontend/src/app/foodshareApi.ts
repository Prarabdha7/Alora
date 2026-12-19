export type Donation = {
  donationId: string
  title: string
  sourceType: string
  category: string
  quantity: number
  unit: string
  preparedAt: string
  collectionDeadline: string
  storageMethod: string
  safetyNotes?: string
  allergens?: string[]
  dietaryTags?: string[]
  location: { locality: string; region: string }
  status: string
  createdAt: string
}

export type DonationDraft = Omit<Donation, 'donationId' | 'status' | 'createdAt'>

type DonationList = { items: Donation[]; nextToken: string | null }

const apiBase = (import.meta.env.VITE_DONATIONS_API_URL || '').replace(/\/$/, '')
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID || ''
const region = import.meta.env.VITE_COGNITO_REGION || ''

export const donationsApiEnabled = Boolean(apiBase)

async function apiRequest<T>(url: string, idToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', Authorization: idToken, ...init?.headers } })
  return readResponse<T>(response)
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `Request failed (${response.status}).`
    throw new Error(message)
  }
  return data as T
}

export async function fetchDonations(): Promise<Donation[]> {
  const items: Donation[] = []
  let nextToken: string | null = null
  const seenTokens = new Set<string>()
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (nextToken) query.set('nextToken', nextToken)
    const response = await fetch(`${apiBase}?${query}`)
    const page = await readResponse<DonationList>(response)
    items.push(...page.items)
    nextToken = page.nextToken
    if (nextToken && seenTokens.has(nextToken)) break
    if (nextToken) seenTokens.add(nextToken)
  } while (nextToken && items.length < 500)
  return items
}

export async function createDonation(draft: DonationDraft, idToken: string): Promise<Donation> {
  const response = await fetch(apiBase, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: idToken },
    body: JSON.stringify(draft),
  })
  return readResponse<Donation>(response)
}

export async function fetchMyDonations(idToken: string): Promise<Donation[]> {
  const data = await apiRequest<{ items: Donation[] }>(`${apiBase}/mine`, idToken)
  return data.items
}

export async function expressDonationInterest(donationId: string, idToken: string): Promise<string> {
  const data = await apiRequest<{ message: string }>(`${apiBase}/${encodeURIComponent(donationId)}/interests`, idToken, {
    method: 'POST', body: JSON.stringify({ shareEmail: true }),
  })
  return data.message
}

export type DonationInterest = { requesterEmail: string; requestedAt: string }
export async function fetchDonationInterests(donationId: string, idToken: string): Promise<DonationInterest[]> {
  const data = await apiRequest<{ interests: DonationInterest[] }>(`${apiBase}/${encodeURIComponent(donationId)}/interests`, idToken)
  return data.interests
}

export async function signIn(email: string, password: string): Promise<string> {
  if (!clientId || !region) throw new Error('Cognito is not configured for this frontend yet.')
  const response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
    },
    body: JSON.stringify({
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: clientId,
      AuthParameters: { USERNAME: email, PASSWORD: password },
    }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Sign-in failed. Check your email and password.')
  const idToken = data?.AuthenticationResult?.IdToken
  if (!idToken) throw new Error('Cognito did not return a sign-in token. Try signing in again.')
  return idToken
}
