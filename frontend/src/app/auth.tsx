import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { beginGoogleSignIn, finishGoogleSignIn, googleSignInEnabled, refreshCognitoSession, signIn, signOut } from './foodshareApi'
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

type AuthValue = { idToken: string; signedIn: boolean; ready: boolean; googleEnabled: boolean; googleError: string; signInWithPassword: (email: string, password: string) => Promise<void>; signInWithGoogle: () => Promise<void>; clearGoogleError: () => void; signOut: () => Promise<void> }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<CognitoSession | null>(null)
  const [ready, setReady] = useState(false)
  const [googleError, setGoogleError] = useState('')
  const exchangeStarted = useRef(false)
  const location = useLocation()
  const navigate = useNavigate()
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
  }
  async function logOut() {
    const active = session
    setSession(null)
    sessionStorage.removeItem(SESSION_KEY)
    if (active) await signOut(active.accessToken)
  }
  useEffect(() => {
    if (location.pathname !== '/oauth/callback') { exchangeStarted.current = false; return }
    if (exchangeStarted.current) return
    exchangeStarted.current = true
    finishGoogleSignIn().then(next => {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
      setSession(next)
      navigate('/', { replace: true })
    }).catch(error => setGoogleError(error instanceof Error ? error.message : 'Google sign-in could not be completed.'))
  }, [location.pathname, navigate])
  return <AuthContext.Provider value={{ idToken: session?.idToken || '', signedIn: Boolean(session), ready, googleEnabled: googleSignInEnabled, googleError, signInWithPassword, signInWithGoogle: beginGoogleSignIn, clearGoogleError: () => setGoogleError(''), signOut: logOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
