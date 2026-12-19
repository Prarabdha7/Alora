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
  rescuePriority?: 'urgent' | 'same-day' | 'next-day'
  claimantEmail?: string
  donorEmail?: string
}

export type DonationDraft = Omit<Donation, 'donationId' | 'status' | 'createdAt' | 'claimantEmail' | 'donorEmail'>

type DonationList = { items: Donation[]; nextToken: string | null }

const apiBase = (import.meta.env.VITE_DONATIONS_API_URL || '').replace(/\/$/, '')
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID || ''
const region = import.meta.env.VITE_COGNITO_REGION || ''

export const donationsApiEnabled = Boolean(apiBase)

export type CognitoSession = { idToken: string; accessToken: string }
async function cognitoRequest<T>(target: string, payload: Record<string, unknown>): Promise<T> {
  if (!clientId || !region) throw new Error('Cognito is not configured for this frontend yet.')
  const response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}` },
    body: JSON.stringify({ ClientId: clientId, ...payload }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Cognito request failed.')
  return data as T
}

export async function register(email: string, password: string, fullName: string) {
  return cognitoRequest<{ CodeDeliveryDetails?: { Destination?: string } }>('SignUp', {
    Username: email, Password: password,
    UserAttributes: [{ Name: 'email', Value: email }, { Name: 'name', Value: fullName }],
  })
}

export async function confirmRegistration(email: string, code: string) {
  return cognitoRequest('ConfirmSignUp', { Username: email, ConfirmationCode: code })
}

export async function signIn(email: string, password: string): Promise<CognitoSession> {
  const data = await cognitoRequest<{ AuthenticationResult?: { IdToken?: string; AccessToken?: string } }>('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email, PASSWORD: password },
  })
  const result = data?.AuthenticationResult
  if (!result?.IdToken || !result.AccessToken) throw new Error('Cognito did not return a sign-in session. Try again.')
  return { idToken: result.IdToken, accessToken: result.AccessToken }
}

export async function signOut(accessToken: string) {
  return cognitoRequest('GlobalSignOut', { AccessToken: accessToken })
}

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

export async function fetchDonations(filters: { sourceType?: string } = {}): Promise<Donation[]> {
  const items: Donation[] = []
  let nextToken: string | null = null
  const seenTokens = new Set<string>()
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (filters.sourceType) query.set('sourceType', filters.sourceType)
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

export async function fetchMyClaims(idToken: string): Promise<Donation[]> {
  const data = await apiRequest<{ items: Donation[] }>(`${apiBase}/claimed`, idToken)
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

export async function claimDonation(donationId: string, idToken: string, claimType: 'individual' | 'ngo') {
  return apiRequest<{ donation: Donation }>(`${apiBase}/${encodeURIComponent(donationId)}/claim`, idToken, {
    method: 'POST', body: JSON.stringify({ claimType }),
  })
}

export async function completeDonation(donationId: string, idToken: string) {
  return apiRequest<{ donation: Donation }>(`${apiBase}/${encodeURIComponent(donationId)}/complete`, idToken, {
    method: 'POST', body: JSON.stringify({}),
  })
}

export type NgoApplication = { organizationName: string; registrationId: string; region: string; website?: string; contactName: string }
export async function submitNgoApplication(application: NgoApplication, idToken: string) {
  return apiRequest<{ applicationId: string; status: 'pending' }>(`${apiBase}/ngo-applications`, idToken, {
    method: 'POST', body: JSON.stringify(application),
  })
}
