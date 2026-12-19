import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { beginGoogleSignIn, finishGoogleSignIn, googleSignInEnabled, signIn, signOut } from './foodshareApi'
import type { CognitoSession } from './foodshareApi'

type AuthValue = { idToken: string; signedIn: boolean; googleEnabled: boolean; googleError: string; signInWithPassword: (email: string, password: string) => Promise<void>; signInWithGoogle: () => Promise<void>; clearGoogleError: () => void; signOut: () => Promise<void> }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<CognitoSession | null>(null)
  const [googleError, setGoogleError] = useState('')
  const exchangeStarted = useRef(false)
  const location = useLocation()
  const navigate = useNavigate()
  async function signInWithPassword(email: string, password: string) {
    setSession(await signIn(email, password))
  }
  async function logOut() {
    const active = session
    setSession(null)
    if (active) await signOut(active.accessToken)
  }
  useEffect(() => {
    if (location.pathname !== '/oauth/callback') { exchangeStarted.current = false; return }
    if (exchangeStarted.current) return
    exchangeStarted.current = true
    finishGoogleSignIn().then(next => {
      setSession(next)
      navigate('/', { replace: true })
    }).catch(error => setGoogleError(error instanceof Error ? error.message : 'Google sign-in could not be completed.'))
  }, [location.pathname, navigate])
  return <AuthContext.Provider value={{ idToken: session?.idToken || '', signedIn: Boolean(session), googleEnabled: googleSignInEnabled, googleError, signInWithPassword, signInWithGoogle: beginGoogleSignIn, clearGoogleError: () => setGoogleError(''), signOut: logOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
