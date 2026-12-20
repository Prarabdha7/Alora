import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, CalendarDays, Clock3, HeartHandshake, MapPin, PackageCheck, ShieldCheck, Snowflake } from 'lucide-react'
import { useAuth } from './auth'
import AccountModal from './AccountModal'
import { claimDonation, completeDonation, createDonation, donationsApiEnabled, fetchDonations, fetchMyClaims, fetchNgoAlertPreferences, saveNgoAlertPreference, submitNgoApplication } from './foodshareApi'
import type { Donation, DonationDraft, NgoAlertPreference, NgoApplication } from './foodshareApi'
import { fetchImpactSummary, impactApiEnabled } from './impactApi'

const CAIT_SOURCE = 'https://cait.in/%E2%82%B97-5-lakh-crore-wedding-economy-india-gears-up-for-its-biggest-wedding-business-boom-52-lakh-weddings-in-25-days-indias-consumption-engine-set-for-an-unprecedented-surge/'

function localDateTime(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label>{label}{children}</label>
}

export default function WinterWeddingRescue() {
  const { idToken, signedIn } = useAuth()
  const [offerings, setOfferings] = useState<Donation[]>([])
  const [myClaims, setMyClaims] = useState<Donation[]>([])
  const [stats, setStats] = useState<{ availableOfferings: number; activeClaims: number; completedRescues: number; weddingRescues: number; weddingOfferings: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [showOffer, setShowOffer] = useState(false)
  const [showNgoForm, setShowNgoForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [alertNotice, setAlertNotice] = useState('')
  const [alertError, setAlertError] = useState('')
  const [alertPreferences, setAlertPreferences] = useState<NgoAlertPreference[]>([])
  const [showAccount, setShowAccount] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [accountIntent, setAccountIntent] = useState<'offer' | 'claim' | 'apply' | 'alerts' | null>(null)
  const [pendingClaim, setPendingClaim] = useState<Donation | null>(null)

  function requestAccount(intent: NonNullable<typeof accountIntent>, message: string, donation?: Donation) {
    setAccountIntent(intent)
    setPendingClaim(donation || null)
    setAccountError(message)
    setShowAccount(true)
  }

  function resumeAfterAuthentication(idTokenAfterSignIn: string) {
    const intent = accountIntent
    const donation = pendingClaim
    setShowAccount(false)
    setAccountIntent(null)
    setPendingClaim(null)
    setAccountError('')
    if (intent === 'offer') { setNotice(''); setShowOffer(true) }
    if (intent === 'apply') { setNotice(''); setShowNgoForm(true) }
    if (intent === 'claim' && donation) void reserveForNgo(donation, idTokenAfterSignIn)
  }

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      if (!donationsApiEnabled) throw new Error('The shared FoodShare API is not configured.')
      const rows = await fetchDonations({ sourceType: 'wedding' })
      setOfferings(rows)
      if (impactApiEnabled) {
        try { setStats(await fetchImpactSummary()) } catch { setStats(null) }
      }
      if (idToken) {
        try { setMyClaims((await fetchMyClaims(idToken)).filter(item => item.sourceType === 'wedding')) }
        catch { setMyClaims([]) }
        try { setAlertPreferences(await fetchNgoAlertPreferences(idToken)) }
        catch { setAlertPreferences([]) }
      } else { setMyClaims([]); setAlertPreferences([]) }
      setError('')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not load the shared wedding-rescue data.')
      setOfferings([])
    } finally { setLoading(false) }
  }, [idToken])

  useEffect(() => { void refresh() }, [refresh])

  async function submitOffering(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!idToken) { setShowOffer(false); requestAccount('offer', 'Create an account or sign in before offering wedding food.'); return }
    const form = new FormData(event.currentTarget)
    const deadline = new Date(String(form.get('collectionDeadline')))
    const priority = String(form.get('rescuePriority')) as 'urgent' | 'same-day' | 'next-day'
    const draft: DonationDraft = {
      title: String(form.get('title')).trim(), sourceType: 'wedding', category: String(form.get('category')).trim(),
      quantity: Number(form.get('quantity')), unit: String(form.get('unit')),
      preparedAt: new Date(String(form.get('preparedAt'))).toISOString(), collectionDeadline: deadline.toISOString(),
      storageMethod: String(form.get('storageMethod')), safetyNotes: String(form.get('safetyNotes')).trim(),
      allergens: String(form.get('allergens')).split(',').map(part => part.trim()).filter(Boolean),
      dietaryTags: String(form.get('dietaryTags')).split(',').map(part => part.trim()).filter(Boolean),
      location: { locality: String(form.get('locality')).trim(), region: String(form.get('region')).trim() },
      rescuePriority: priority,
    }
    setSaving(true); setError(''); setNotice('')
    try {
      await createDonation(draft, idToken)
      setShowOffer(false); setNotice('Wedding food offering saved to Alora’s shared AWS database. Verified local NGOs can now claim it.')
      await refresh()
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not save this offering.') }
    finally { setSaving(false) }
  }

  async function claimAsNgo(donation: Donation) {
    if (!idToken) { requestAccount('claim', 'Create an account or sign in before reserving food. NGO claims require manual verification.', donation); return }
    await reserveForNgo(donation, idToken)
  }

  async function reserveForNgo(donation: Donation, token: string) {
    setError(''); setNotice('')
    try {
      await claimDonation(donation.donationId, token, 'ngo')
      setOfferings(items => items.filter(item => item.donationId !== donation.donationId))
      setNotice('Reserved for your verified NGO. The offering is no longer available to other claimers.')
      await refresh()
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not reserve this offering.') }
  }

  async function applyForNgo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!idToken) { setShowNgoForm(false); requestAccount('apply', 'Create an account or sign in before applying for NGO verification.'); return }
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const application: NgoApplication = {
      organizationName: String(form.get('organizationName')).trim(), registrationId: String(form.get('registrationId')).trim(),
      region: String(form.get('region')).trim(), contactName: String(form.get('contactName')).trim(), website: String(form.get('website')).trim(),
    }
    setSaving(true); setError(''); setNotice('')
    try {
      const result = await submitNgoApplication(application, idToken)
      setShowNgoForm(false); setNotice(`Application ${result.applicationId} is saved as pending. The Alora team must review documents and manually verify the organization before it can claim.`)
      formElement.reset()
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not submit the NGO application.') }
    finally { setSaving(false) }
  }

  async function confirmCollection(donationId: string) {
    if (!idToken) return
    try {
      const result = await completeDonation(donationId, idToken)
      setMyClaims(current => current.map(item => item.donationId === donationId ? { ...item, ...result.donation } : item))
      setNotice(result.donation.status === 'delivered' ? 'Both sides confirmed the pickup. The rescue is now complete.' : result.message)
      await refresh()
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not mark this collection complete.') }
  }

  async function saveAlertPreference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!idToken) { setAlertError('Sign in first. Only manually verified NGOs can subscribe to local alerts.'); return }
    const form = new FormData(event.currentTarget)
    setAlertError(''); setAlertNotice(''); setSaving(true)
    try {
      const result = await saveNgoAlertPreference({ locality: String(form.get('alertLocality')).trim(), region: String(form.get('alertRegion')).trim(), alertsEnabled: true }, idToken)
      setAlertPreferences(current => [...current.filter(item => !(item.locality.toLowerCase() === result.preference.locality.toLowerCase() && item.region.toLowerCase() === result.preference.region.toLowerCase())), result.preference])
      setAlertNotice(result.message)
    } catch (issue) { setAlertError(issue instanceof Error ? issue.message : 'Could not save the alert preference.') }
    finally { setSaving(false) }
  }

  async function changeAlertPreference(preference: NgoAlertPreference, alertsEnabled: boolean) {
    if (!idToken) return
    setAlertError(''); setAlertNotice(''); setSaving(true)
    try {
      const result = await saveNgoAlertPreference({ ...preference, alertsEnabled }, idToken)
      setAlertPreferences(current => current.map(item => item.locality.toLowerCase() === preference.locality.toLowerCase() && item.region.toLowerCase() === preference.region.toLowerCase() ? result.preference : item))
      setAlertNotice(alertsEnabled ? 'Local urgent alerts resumed.' : 'Local urgent alerts paused.')
    } catch (issue) { setAlertError(issue instanceof Error ? issue.message : 'Could not update the alert preference.') }
    finally { setSaving(false) }
  }

  return <div className="subpage wrap winter-rescue-page">
    <section className="winter-rescue-hero">
      <div className="winter-rescue-copy"><p className="eyebrow"><Snowflake size={14} /> A WINTER WEDDING FOOD RESCUE</p><h1>Let the feast<br />find a <em>next table.</em></h1><p className="intro">A wedding celebration can leave safe, untouched food after the last toast. Alora helps hosts, caterers, and venues offer it while it is still fresh, so verified local NGOs can collect it for people who need a meal.</p><div className="winter-rescue-actions"><a className="button button-green" href="#wedding-offerings">Find food for your NGO <ArrowRight size={15} /></a><button className="button button-light" onClick={() => { if (!idToken) requestAccount('offer', 'Create an account or sign in before offering wedding food.'); else { setNotice(''); setShowOffer(true) } }}>Offer wedding food <ArrowUpRight size={15} /></button></div><p className="winter-rescue-safety"><ShieldCheck size={15} /> Only email-confirmed accounts can offer food. NGO claiming is restricted to manually reviewed organizations.</p></div>
      <div className="winter-rescue-stats-card"><span className="winter-rescue-stat-icon"><HeartHandshake size={22} /></span><p className="eyebrow">THE SCALE OF WINTER WEDDING SEASON</p><strong>52 lakh</strong><b>weddings projected in India</b><p>For Nov 21–Dec 15, 2026. CAIT’s estimate shows the scale of the season; it is not a food-waste estimate.</p><a href={CAIT_SOURCE} target="_blank" rel="noreferrer">Read CAIT’s estimate <ArrowUpRight size={13} /></a></div>
    </section>
    <section className="winter-rescue-live" aria-label="Live wedding rescue activity">
      <div><span><PackageCheck size={17} /></span><b>{stats?.weddingOfferings ?? '—'}</b><small>Wedding offerings recorded</small></div>
      <div><span><Clock3 size={17} /></span><b>{offerings.length}</b><small>Available to collect now</small></div>
      <div><span><CalendarDays size={17} /></span><b>{stats?.weddingRescues ?? '—'}</b><small>Pickups marked complete</small></div>
      <p>Live totals come from Alora’s AWS donation records. They start at zero and grow only when real offerings are posted and pickups completed.</p>
    </section>
    {notice && <p className="api-notice winter-rescue-notice" role="status">{notice}</p>}{error && <p className="api-notice winter-rescue-notice" role="alert">{error}</p>}
    <section className="winter-rescue-how"><div><p className="eyebrow">FROM VENUE TO COMMUNITY</p><h2>Fast, safe, <em>and accountable.</em></h2><p>Time matters for prepared food. The host shares what is safe, how it was stored, how much is available, and the collection deadline. Verified NGOs claim it and contact the giver to arrange pickup.</p></div><div className="winter-rescue-steps"><article><i>01</i><b>Host or caterer posts</b><span>Food, portions, locality, storage, allergens, and pickup deadline.</span></article><article><i>02</i><b>Verified NGO reserves</b><span>The first successful claim reserves the food in AWS and removes it from availability.</span></article><article><i>03</i><b>Both sides coordinate</b><span>The NGO and giver see each other’s confirmed account email after reservation.</span></article></div></section>
    <section className="winter-rescue-listings" id="wedding-offerings"><div className="section-heading"><div><p className="eyebrow">SHARED FROM REAL EVENTS</p><h2>Food ready for a <em>new table.</em></h2></div><button className="button button-light" onClick={() => void refresh()}>Refresh list <ArrowUpRight size={14} /></button></div>
      {loading && <p className="api-notice">Loading the live wedding offerings from AWS…</p>}
      {!loading && offerings.length === 0 && <p className="no-results">No wedding offerings are currently available. Check back soon or help a host share this page with their caterer.</p>}
      <div className="winter-rescue-grid">{offerings.map(item => <article className="winter-rescue-offer" key={item.donationId}><div className={`wedding-priority priority-${item.rescuePriority || 'next-day'}`}>{item.rescuePriority === 'urgent' ? 'Urgent · collect now' : item.rescuePriority === 'same-day' ? 'Same-day collection' : 'Next-day collection'}</div><h3>{item.title}</h3><p className="wedding-food-kind">{item.category} · {item.quantity} {item.unit}</p><p><MapPin size={14} /> {item.location.locality}, {item.location.region}</p><p><Clock3 size={14} /> Collect by {new Date(item.collectionDeadline).toLocaleString()}</p><p><b>Storage:</b> {item.storageMethod}{item.allergens?.length ? ` · Allergens: ${item.allergens.join(', ')}` : ''}</p>{item.safetyNotes && <p className="wedding-safety-note">{item.safetyNotes}</p>}<button className="button button-green" onClick={() => void claimAsNgo(item)}>Reserve for verified NGO <ArrowUpRight size={14} /></button></article>)}</div>
    </section>
    {myClaims.length > 0 && <section className="winter-rescue-my-claims"><p className="eyebrow">YOUR NGO COLLECTIONS</p><h2>Reserved for <em>your team.</em></h2>{myClaims.map(item => <article key={item.donationId}><div><b>{item.title}</b><span>Status: {item.status} · {item.quantity} {item.unit} · {item.location.locality}, {item.location.region}</span></div>{item.status === 'claimed' && item.donorEmail && <a className="button button-light" href={`mailto:${item.donorEmail}?subject=${encodeURIComponent(`Alora wedding food pickup: ${item.title}`)}`}>Contact food giver <ArrowUpRight size={14} /></a>}{item.status === 'claimed' && (item.claimerPickupConfirmedAt ? <span>You confirmed collection; waiting for the giver.</span> : <button className="button button-green" onClick={() => void confirmCollection(item.donationId)}>Confirm food collected <PackageCheck size={14} /></button>)}</article>)}</section>}
    <section className="winter-rescue-alerts"><div><p className="eyebrow">URGENT FOOD ALERTS</p><h2>Let nearby food find <em>your NGO.</em></h2><p>Verified NGOs can opt in for email when a host posts an urgent wedding offering in a locality. Alerts are sent only for the exact locality and region you enter.</p>{alertNotice && <p className="api-notice" role="status">{alertNotice}</p>}{alertError && <p className="api-notice" role="alert">{alertError}</p>}</div>{signedIn ? <div><form className="modal-form" onSubmit={saveAlertPreference}><Field label="Locality"><input name="alertLocality" required maxLength={100} /></Field><Field label="State / region"><input name="alertRegion" required maxLength={100} /></Field><button className="button button-green" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Get urgent alerts'} <ArrowUpRight size={14} /></button><small>Alerts are available to manually verified NGOs after email delivery is configured.</small></form>{alertPreferences.map(preference => <div className="ngo-alert-preference" key={`${preference.region}-${preference.locality}`}><span>{preference.locality}, {preference.region} · {preference.alertsEnabled ? 'Alerts on' : 'Paused'}</span><button className="quiet-link" disabled={saving} onClick={() => void changeAlertPreference(preference, !preference.alertsEnabled)}>{preference.alertsEnabled ? 'Pause alerts' : 'Resume alerts'}</button></div>)}</div> : <div className="winter-rescue-ngo-card"><ShieldCheck size={22} /><b>For verified NGOs</b><span>Sign in and set your locality. Verification is reviewed by the Alora team.</span><button className="button button-light" onClick={() => requestAccount('alerts', 'Create an account or sign in to set NGO alert preferences.')}>Sign in or create account <ArrowUpRight size={14} /></button></div>}</section>
    <section className="winter-rescue-ngo"><div><p className="eyebrow">FOR COMMUNITY ORGANIZATIONS</p><h2>Bring your NGO<br />to the <em>table.</em></h2><p>Apply once with your organization registration details. An Alora reviewer must validate your organization and add its account to the verified NGO list before it can reserve wedding food.</p></div><div className="winter-rescue-ngo-card"><ShieldCheck size={22} /><b>Manual verification protects the pickup flow</b><span>Creating an account or submitting this form does not mark an NGO as verified.</span><button className="button button-light" onClick={() => { if (!idToken) requestAccount('apply', 'Create an account or sign in before applying for NGO verification.'); else { setNotice(''); setShowNgoForm(true) } }}>Apply for NGO verification <ArrowUpRight size={14} /></button></div></section>
    {showOffer && <div className="winter-rescue-overlay"><section className="winter-rescue-dialog" role="dialog" aria-modal="true" aria-label="Offer wedding food"><button className="winter-rescue-close" onClick={() => setShowOffer(false)} aria-label="Close">×</button><p className="eyebrow">POST A WEDDING OFFERING</p><h2>Share what can be <em>rescued.</em></h2><p>Only food prepared and stored safely should be offered. The confirmed email on your account is shared with the NGO only after a successful claim.</p><form className="modal-form" onSubmit={submitOffering}>
      <Field label="Offering title"><input name="title" required maxLength={120} placeholder="Fresh vegetarian buffet portions" /></Field><Field label="Food or buffet category"><input name="category" required maxLength={80} placeholder="Cooked meals, breads, produce…" /></Field><div className="form-row"><Field label="Quantity"><input name="quantity" type="number" min="0.01" step="any" required /></Field><Field label="Unit"><select name="unit"><option value="servings">Servings</option><option value="kg">Kilograms</option><option value="boxes">Boxes</option><option value="items">Items</option></select></Field></div><div className="form-row"><Field label="Locality"><input name="locality" required maxLength={100} /></Field><Field label="State / region"><input name="region" required maxLength={100} /></Field></div><div className="form-row"><Field label="Prepared at"><input name="preparedAt" type="datetime-local" defaultValue={localDateTime(new Date())} required /></Field><Field label="Collect by"><input name="collectionDeadline" type="datetime-local" defaultValue={localDateTime(new Date(Date.now() + 4 * 60 * 60 * 1000))} required /></Field></div><div className="form-row"><Field label="Rescue priority"><select name="rescuePriority"><option value="urgent">Urgent — collect now</option><option value="same-day">Same day</option><option value="next-day">Next day</option></select></Field><Field label="Storage method"><select name="storageMethod"><option value="ambient">Room temperature</option><option value="chilled">Chilled</option><option value="frozen">Frozen</option><option value="insulated">Insulated</option><option value="other">Other</option></select></Field></div><Field label="Allergens (comma-separated)"><input name="allergens" maxLength={2000} placeholder="Peanuts, milk" /></Field><Field label="Dietary information (comma-separated)"><input name="dietaryTags" maxLength={2000} placeholder="Vegetarian, Jain, halal" /></Field><Field label="Food safety / pickup notes"><textarea name="safetyNotes" rows={3} maxLength={1000} placeholder="Sealed containers, kept chilled at 4°C…" /></Field>{error && <p className="api-notice" role="alert">{error}</p>}<button className="button button-green" disabled={saving} type="submit">{saving ? 'Saving to AWS…' : 'Publish offering'} <ArrowUpRight size={14} /></button></form></section></div>}
    {showNgoForm && <div className="winter-rescue-overlay"><section className="winter-rescue-dialog" role="dialog" aria-modal="true" aria-label="NGO verification application"><button className="winter-rescue-close" onClick={() => setShowNgoForm(false)} aria-label="Close">×</button><p className="eyebrow">VERIFIED NGO APPLICATION</p><h2>Tell us about your <em>organization.</em></h2><p>Applications are stored privately in AWS for manual review. Do not include personal identity documents in this form.</p><form className="modal-form" onSubmit={applyForNgo}><Field label="Organization name"><input name="organizationName" required maxLength={120} /></Field><Field label="Registration ID"><input name="registrationId" required maxLength={100} /></Field><div className="form-row"><Field label="State / region"><input name="region" required maxLength={100} /></Field><Field label="Contact name"><input name="contactName" required maxLength={100} /></Field></div><Field label="Organization website"><input name="website" type="url" maxLength={200} placeholder="https://…" /></Field>{error && <p className="api-notice" role="alert">{error}</p>}<button className="button button-green" disabled={saving} type="submit">{saving ? 'Submitting…' : 'Submit for review'} <ArrowUpRight size={14} /></button></form></section></div>}
    {showAccount && <AccountModal title="Sign in or join Alora." error={accountError} setError={setAccountError} onClose={() => { setShowAccount(false); setAccountIntent(null); setPendingClaim(null); setAccountError('') }} onAuthenticated={resumeAfterAuthentication} />}
  </div>
}
