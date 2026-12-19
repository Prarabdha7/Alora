import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { signIn } from './foodshareApi'

type AuthValue = { idToken: string; signInWithPassword: (email: string, password: string) => Promise<void> }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [idToken, setIdToken] = useState('')
  async function signInWithPassword(email: string, password: string) {
    setIdToken(await signIn(email, password))
  }
  return <AuthContext.Provider value={{ idToken, signInWithPassword }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
