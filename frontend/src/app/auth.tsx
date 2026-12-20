import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { refreshCognitoSession, signIn, signOut } from './foodshareApi'
import type { CognitoSession } from './foodshareApi'

const SESSION_KEY = 'alora.cognito.session'
function readStoredSession(): CognitoSession | null {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY)
    if (!stored) return null
    const session = JSON.parse(stored) as CognitoSession
    if (typeof session.idToken !== 'string' || typeof session.accessToken !== 'string' || typeof session.expiresAt !== 'number') return null
    return session
  } catch { return null }
}

type AuthValue = { idToken: string; signedIn: boolean; ready: boolean; signInWithPassword: (email: string, password: string) => Promise<string>; signOut: () => Promise<void> }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<CognitoSession | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    async function restore() {
      const stored = readStoredSession()
      if (!stored) {
        sessionStorage.removeItem(SESSION_KEY)
        setReady(true)
        return
      }
      try {
        const next = stored.expiresAt > Date.now() + 60_000 ? stored : await refreshCognitoSession(stored)
        if (!cancelled) {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
          setSession(next)
        }
      } catch {
        sessionStorage.removeItem(SESSION_KEY)
        if (!cancelled) setSession(null)
      } finally {
        if (!cancelled) setReady(true)
      }
    }
    void restore()
    return () => { cancelled = true }
  }, [])
  async function signInWithPassword(email: string, password: string) {
    const next = await signIn(email, password)
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
    setSession(next)
    return next.idToken
  }
  async function logOut() {
    const active = session
    setSession(null)
    sessionStorage.removeItem(SESSION_KEY)
    if (active) await signOut(active.accessToken)
  }
  return <AuthContext.Provider value={{ idToken: session?.idToken || '', signedIn: Boolean(session), ready, signInWithPassword, signOut: logOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
