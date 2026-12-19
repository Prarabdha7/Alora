import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { signIn, signOut } from './foodshareApi'
import type { CognitoSession } from './foodshareApi'

type AuthValue = { idToken: string; signedIn: boolean; signInWithPassword: (email: string, password: string) => Promise<void>; signOut: () => Promise<void> }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<CognitoSession | null>(null)
  async function signInWithPassword(email: string, password: string) {
    setSession(await signIn(email, password))
  }
  async function logOut() {
    const active = session
    setSession(null)
    if (active) await signOut(active.accessToken)
  }
  return <AuthContext.Provider value={{ idToken: session?.idToken || '', signedIn: Boolean(session), signInWithPassword, signOut: logOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
