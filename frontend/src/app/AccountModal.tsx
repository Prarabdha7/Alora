import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Snowflake, X } from 'lucide-react'
import { useAuth } from './auth'
import { confirmPasswordReset, confirmRegistration, register, requestPasswordReset } from './foodshareApi'

type AccountModalProps = {
  error: string
  setError: (value: string) => void
  onClose: () => void
  onAuthenticated?: (idToken: string) => void
  initialMode?: 'signin' | 'signup'
  title?: string
}

export default function AccountModal({ error, setError, onClose, onAuthenticated, initialMode = 'signin', title }: AccountModalProps) {
  const { signInWithPassword } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup' | 'confirm' | 'forgot' | 'reset'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    try {
      if (mode === 'signin') {
        const idToken = await signInWithPassword(String(form.get('email')), String(form.get('password')))
        onAuthenticated?.(idToken)
        onClose()
        return
      }
      if (mode === 'signup') {
        const nextEmail = String(form.get('email')).trim()
        const nextPassword = String(form.get('password'))
        await register(nextEmail, nextPassword, String(form.get('fullName')).trim())
        setEmail(nextEmail)
        setPassword(nextPassword)
        setMode('confirm')
        setNotice('Check your inbox for the Cognito confirmation code.')
        return
      }
      if (mode === 'forgot') {
        const nextEmail = String(form.get('email')).trim()
        await requestPasswordReset(nextEmail)
        setEmail(nextEmail)
        setMode('reset')
        setNotice('If an account can receive a reset code, it should arrive in your inbox shortly.')
        return
      }
      if (mode === 'reset') {
        await confirmPasswordReset(email, String(form.get('code')).trim(), String(form.get('newPassword')))
        setMode('signin')
        setPassword('')
        setNotice('Your password has been reset. Sign in with your new password.')
        return
      }
      await confirmRegistration(email, String(form.get('code')).trim())
      const idToken = await signInWithPassword(email, password)
      onAuthenticated?.(idToken)
      onClose()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not complete the account request.')
    }
  }

  return <div className="modal-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-label={title || 'Alora account'}>
      <button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
      <p className="eyebrow"><Snowflake size={13} /> A LITTLE SOMETHING FROM THE COMMUNITY</p>
      <h2>{mode === 'signup' ? 'Create your Alora account.' : mode === 'confirm' ? 'Confirm your email.' : mode === 'forgot' ? 'Reset your password.' : mode === 'reset' ? 'Choose a new password.' : title || 'Welcome back.'}</h2>
      <p className="modal-subtitle">{mode === 'signup' ? 'Use a verified email to help neighbours connect safely.' : mode === 'confirm' ? `Enter the code sent to ${email}.` : mode === 'forgot' ? 'Enter the email address on your Alora account and we’ll send a reset code.' : mode === 'reset' ? `Enter the reset code sent to ${email} and choose a new password.` : 'Sign in or create an account to continue with Alora.'}</p>
      <form className="modal-form" onSubmit={submit}>
        {mode === 'signup' && <label>Your name<input name="fullName" autoComplete="name" required maxLength={100} /></label>}
        {(mode === 'signin' || mode === 'signup' || mode === 'forgot') && <label>Email address<input name="email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>}
        {(mode === 'signin' || mode === 'signup') && <label>Password<input name="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={10} required value={password} onChange={event => setPassword(event.target.value)} /></label>}
        {mode === 'confirm' && <label>Email confirmation code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>}
        {mode === 'reset' && <>
          <label>Password reset code<input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
          <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={10} required /></label>
        </>}
        {notice && <p className="api-notice" role="status">{notice}</p>}
        {error && <p className="api-notice" role="alert">{error}</p>}
        <button className="button button-green" type="submit">{mode === 'signup' ? 'Create account' : mode === 'confirm' ? 'Confirm and sign in' : mode === 'forgot' ? 'Send reset code' : mode === 'reset' ? 'Reset password' : 'Sign in'} <ArrowUpRight size={15} /></button>
      </form>
      {mode === 'signin' && <div className="account-modal-links"><button type="button" className="quiet-link" onClick={() => { setMode('forgot'); setError(''); setNotice('') }}>Forgot password?</button><button type="button" className="quiet-link" onClick={() => { setMode('signup'); setError(''); setNotice('') }}>New to Alora? Create an account</button></div>}
      {(mode === 'signup' || mode === 'forgot' || mode === 'reset') && <button type="button" className="quiet-link" onClick={() => { setMode('signin'); setError(''); setNotice('') }}>Back to sign in</button>}
    </section>
  </div>
}
