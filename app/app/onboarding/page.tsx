'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AveronProvider, useAveron } from '@/lib/averon-store';
import { AveronLogo } from '@/components/brand/AveronLogo';
import type { Role } from '@/types/averon';

/**
 * Persistent onboarding wizard (stabilization Phase 4).
 * Progress is derived from server data (org -> event -> bars -> team), so it
 * resumes across sessions/devices with no local progress state. The final
 * step flips app_members.onboarding_status (and the org's
 * onboarding_completed_at for owners) through the API.
 */
function OnboardingWizard() {
  const {
    state,
    hydrated,
    backendReady,
    sessionUser,
    toasts,
    bootstrapOrganization,
    createEvent,
    activateEvent,
    addBarStation,
    createInvitation,
    updateMemberProfile,
    updateOnboardingStatus,
    signOut,
    locale,
  } = useAveron();
  const fr = locale === 'fr';

  const me = state.team.find((m) => m.id === state.activeMemberId);
  const myOrg = state.organizations.find((o) => o.id === state.activeOrganizationId) ?? state.organizations[0];
  const isOwner = Boolean(myOrg && me && myOrg.ownerMemberId === me.id);
  const orgComplete = Boolean(myOrg?.onboardingCompletedAt);
  const personalPending = Boolean(me && me.onboardingStatus && me.onboardingStatus !== 'completed');

  // Step derivation from persisted data.
  let step = 0;
  if (myOrg) {
    const hasEvent = state.events.length > 0;
    const hasBar = state.bars.length > 0;
    const hasTeam = state.team.length > 1 || state.invitations.some((i) => i.status === 'Pending');
    step = !hasEvent ? 1 : !hasBar ? 2 : !hasTeam ? 3 : 4;
    if (orgComplete) step = 4;
  }
  const [manualStep, setManualStep] = useState<number | null>(null);
  const effectiveStep = personalPending && !isOwner ? 0 : (manualStep ?? step);
  const showPersonal = personalPending && !isOwner;

  // Redirect away once onboarding is complete.
  useEffect(() => {
    if (!hydrated || !sessionUser) return;
    if (!personalPending && orgComplete) window.location.replace('/app');
  }, [hydrated, sessionUser, personalPending, orgComplete]);

  // Auto-activate the draft event created in step 2 once it appears in state.
  const pendingActivateRef = useRef(false);
  useEffect(() => {
    if (!pendingActivateRef.current) return;
    const draft = state.events.find((e) => e.status === 'Draft');
    if (draft) {
      pendingActivateRef.current = false;
      activateEvent(draft.id);
    }
  }, [state.events, activateEvent]);

  // Step 1 fields
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState('');
  const [country, setCountry] = useState('');
  const [contactEmail, setContactEmail] = useState(sessionUser?.email ?? '');
  const [contactPhone, setContactPhone] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  // Step 2 fields
  const [eventName, setEventName] = useState('');
  const [venue, setVenue] = useState('');
  const [dateLabel, setDateLabel] = useState('');
  const [targetRevenue, setTargetRevenue] = useState('1000000');
  // Step 3 fields
  const [barName, setBarName] = useState('');
  const [barZone, setBarZone] = useState('');
  const [barCap, setBarCap] = useState('120');
  // Step 4 fields
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('staff');
  // Personal fields
  const [profileName, setProfileName] = useState(me?.name ?? '');
  const [profilePhone, setProfilePhone] = useState(me?.phone ?? '');

  if (!hydrated) {
    return <main className="grid min-h-screen place-items-center bg-[var(--averon-canvas)] dark:bg-black"><p className="text-sm text-slate-400">…</p></main>;
  }

  const inputCls =
    'mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white';
  const labelCls = 'text-xs font-medium text-slate-600 dark:text-slate-300';
  const primaryCls =
    'inline-flex min-h-[48px] items-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500';

  const stepLabels = fr
    ? ['Organisation', 'Événement', 'Bars', 'Équipe', 'Terminé']
    : ['Organization', 'Event', 'Bars', 'Team', 'Complete'];

  const finish = () => {
    updateOnboardingStatus('completed');
    window.setTimeout(() => window.location.replace('/app'), 350);
  };

  const createOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) return;
    setCreating(true);
    setCreateError(null);
    const ok = await bootstrapOrganization({
      organizationName: orgName.trim(),
      ownerName: me?.name ?? sessionUser?.email ?? 'Owner',
      ownerEmail: sessionUser?.email ?? contactEmail.trim(),
      organizationType: orgType.trim() || undefined,
      country: country.trim() || undefined,
      contactEmail: contactEmail.trim() || undefined,
      contactPhone: contactPhone.trim() || undefined,
    });
    setCreating(false);
    if (!ok) {
      const lastErr = [...toasts].reverse().find((t) => t.tone === 'error');
      setCreateError(
        lastErr?.description ||
          (fr
            ? 'La création a échoué. Vérifiez la connexion ou les logs serveur puis réessayez.'
            : 'Creation failed. Check your connection or server error and retry.'),
      );
    }
  };

  return (
    <main className="min-h-screen bg-[var(--averon-canvas)] px-4 py-10 dark:bg-black">
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center justify-between">
          <AveronLogo variant="full" className="px-2 py-1" />
          {sessionUser && (
            <button type="button" onClick={() => signOut()} className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {fr ? 'Se déconnecter' : 'Sign out'}
            </button>
          )}
        </div>

        {!backendReady && sessionUser && (
          <p role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {fr ? 'Backend indisponible. Vérifiez la connexion puis rechargez la page.' : 'Backend unavailable. Check your connection and reload the page.'}
          </p>
        )}

        {showPersonal ? (
          <section className="mt-8 rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {fr ? 'Bienvenue dans votre équipe' : 'Welcome to your team'}
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {fr ? 'Complétez votre profil pour accéder à votre espace.' : 'Complete your profile to access your workspace.'}
            </p>
            <form
              className="mt-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                updateMemberProfile({ name: profileName.trim() || undefined, phone: profilePhone.trim() || undefined });
                finish();
              }}
            >
              <div>
                <label htmlFor="ob-name" className={labelCls}>{fr ? 'Nom complet' : 'Full name'}</label>
                <input id="ob-name" className={inputCls} value={profileName} onChange={(e) => setProfileName(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="ob-phone" className={labelCls}>{fr ? 'Téléphone' : 'Phone'}</label>
                <input id="ob-phone" className={inputCls} value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} />
              </div>
              <button type="submit" className={primaryCls}>{fr ? 'Terminer et ouvrir mon espace' : 'Finish and open my workspace'}</button>
            </form>
          </section>
        ) : (
          <>
            <ol className="mt-8 flex flex-wrap gap-2" aria-label={fr ? 'Étapes' : 'Steps'}>
              {stepLabels.map((label, idx) => (
                <li
                  key={label}
                  aria-current={effectiveStep === idx ? 'step' : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-semibold ${
                    effectiveStep === idx
                      ? 'bg-slate-900 text-white dark:bg-emerald-600'
                      : idx < effectiveStep
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-white text-slate-500 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {idx + 1}. {label}
                </li>
              ))}
            </ol>

            <section className="mt-6 rounded-3xl border border-slate-200/80 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              {effectiveStep === 0 && (
                <form onSubmit={createOrg} className="space-y-4">
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {fr ? 'Créez votre organisation' : 'Create your organization'}
                  </h1>
                  <div>
                    <label htmlFor="ob-org-name" className={labelCls}>{fr ? 'Nom de l\'organisation' : 'Organization name'}</label>
                    <input id="ob-org-name" className={inputCls} value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ob-org-type" className={labelCls}>{fr ? 'Type' : 'Type'}</label>
                      <input id="ob-org-type" className={inputCls} value={orgType} onChange={(e) => setOrgType(e.target.value)} placeholder={fr ? 'Lieu événementiel' : 'Venue'} />
                    </div>
                    <div>
                      <label htmlFor="ob-country" className={labelCls}>{fr ? 'Pays' : 'Country'}</label>
                      <input id="ob-country" className={inputCls} value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Côte d'Ivoire" />
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ob-contact-email" className={labelCls}>{fr ? 'Email de contact' : 'Contact email'}</label>
                      <input id="ob-contact-email" type="email" className={inputCls} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="ob-contact-phone" className={labelCls}>{fr ? 'Téléphone de contact' : 'Contact phone'}</label>
                      <input id="ob-contact-phone" className={inputCls} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                    </div>
                  </div>
                  <button type="submit" disabled={creating || !orgName.trim()} className={primaryCls}>
                    {creating ? (fr ? 'Création…' : 'Creating…') : fr ? 'Créer l\'organisation' : 'Create organization'}
                  </button>
                </form>
              )}

              {effectiveStep === 1 && (
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!eventName.trim()) return;
                    pendingActivateRef.current = true;
                    createEvent(eventName.trim(), venue.trim(), dateLabel.trim(), Number(targetRevenue) || 0);
                  }}
                >
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {fr ? 'Votre premier événement' : 'Your first event'}
                  </h1>
                  <div>
                    <label htmlFor="ob-event-name" className={labelCls}>{fr ? 'Nom de l\'événement' : 'Event name'}</label>
                    <input id="ob-event-name" className={inputCls} value={eventName} onChange={(e) => setEventName(e.target.value)} required />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ob-venue" className={labelCls}>{venueLabel(fr)}</label>
                      <input id="ob-venue" className={inputCls} value={venue} onChange={(e) => setVenue(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="ob-date" className={labelCls}>{fr ? 'Date / horaire' : 'Date / time'}</label>
                      <input id="ob-date" className={inputCls} value={dateLabel} onChange={(e) => setDateLabel(e.target.value)} placeholder="2027-02-14 · 19:00" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="ob-target" className={labelCls}>{fr ? 'Objectif de recette (FCFA)' : 'Revenue target (FCFA)'}</label>
                    <input id="ob-target" type="number" min={0} className={inputCls} value={targetRevenue} onChange={(e) => setTargetRevenue(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button type="submit" disabled={!eventName.trim()} className={primaryCls}>{fr ? 'Créer et activer' : 'Create and activate'}</button>
                    <button type="button" onClick={() => setManualStep(4)} className="inline-flex min-h-[48px] items-center rounded-xl px-4 text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400">
                      {fr ? 'Passer cette étape' : 'Skip this step'}
                    </button>
                  </div>
                </form>
              )}

              {effectiveStep === 2 && (
                <div className="space-y-4">
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {fr ? 'Configurez vos bars' : 'Set up your bars'}
                  </h1>
                  <div className="flex flex-wrap gap-2">
                    {state.bars.map((bar) => (
                      <span key={bar.id} className="inline-flex min-h-[44px] items-center rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {bar.name}
                      </span>
                    ))}
                  </div>
                  <form
                    className="grid gap-4 sm:grid-cols-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!barName.trim()) return;
                      addBarStation(barName.trim(), barZone.trim(), Number(barCap) || 0);
                      setBarName('');
                    }}
                  >
                    <div>
                      <label htmlFor="ob-bar-name" className={labelCls}>{fr ? 'Nom du bar' : 'Bar name'}</label>
                      <input id="ob-bar-name" className={inputCls} value={barName} onChange={(e) => setBarName(e.target.value)} required />
                    </div>
                    <div>
                      <label htmlFor="ob-bar-zone" className={labelCls}>Zone</label>
                      <input id="ob-bar-zone" className={inputCls} value={barZone} onChange={(e) => setBarZone(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="ob-bar-cap" className={labelCls}>{fr ? 'Boissons / h' : 'Drinks / hr'}</label>
                      <input id="ob-bar-cap" type="number" min={0} className={inputCls} value={barCap} onChange={(e) => setBarCap(e.target.value)} />
                    </div>
                    <button type="submit" disabled={!barName.trim()} className={primaryCls}>{fr ? 'Ajouter un bar' : 'Add bar'}</button>
                  </form>
                  <button type="button" onClick={() => setManualStep(state.team.length > 1 ? 4 : 3)} className="inline-flex min-h-[44px] items-center text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400">
                    {fr ? 'Continuer' : 'Continue'}
                  </button>
                </div>
              )}

              {effectiveStep === 3 && (
                <div className="space-y-4">
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {fr ? 'Invitez votre équipe' : 'Invite your team'}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {fr ? 'Chaque personne recevra un email d\'invitation sécurisé (7 jours).' : 'Each person receives a secure invitation email (7 days).'}
                  </p>
                  <form
                    className="grid gap-4 sm:grid-cols-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!inviteEmail.trim()) return;
                      createInvitation({ email: inviteEmail.trim(), role: inviteRole, eventId: state.activeEventId || undefined });
                      setInviteEmail('');
                    }}
                  >
                    <div className="sm:col-span-1">
                      <label htmlFor="ob-invite-email" className={labelCls}>Email</label>
                      <input id="ob-invite-email" type="email" className={inputCls} value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
                    </div>
                    <div>
                      <label htmlFor="ob-invite-role" className={labelCls}>Rôle</label>
                      <select id="ob-invite-role" className={inputCls} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)}>
                        <option value="manager">Event Manager</option>
                        <option value="cashier">Cashier</option>
                        <option value="bartender">Bartender</option>
                        <option value="staff">Staff</option>
                      </select>
                    </div>
                    <button type="submit" disabled={!inviteEmail.trim()} className={primaryCls}>{fr ? 'Envoyer l\'invitation' : 'Send invitation'}</button>
                  </form>
                  {state.invitations.filter((i) => i.status === 'Pending').length > 0 && (
                    <ul className="space-y-2">
                      {state.invitations.filter((i) => i.status === 'Pending').map((inv) => (
                        <li key={inv.id} className="rounded-xl border border-slate-200/80 px-3 py-2 text-xs dark:border-slate-800">
                          {inv.email} · {inv.role}
                        </li>
                      ))}
                    </ul>
                  )}
                  <button type="button" onClick={() => setManualStep(4)} className="inline-flex min-h-[44px] items-center text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400">
                    {fr ? 'Passer cette étape' : 'Skip this step'}
                  </button>
                </div>
              )}

              {effectiveStep === 4 && (
                <div className="space-y-4 text-center">
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {fr ? 'Tout est prêt' : 'You are all set'}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {myOrg?.name ?? ''} · {state.events.length} {fr ? 'événement(s)' : 'event(s)'} · {state.bars.length} {fr ? 'bar(s)' : 'bar(s)'} · {state.team.length} {fr ? 'membre(s)' : 'member(s)'}
                  </p>
                  <button type="button" onClick={finish} className={primaryCls}>
                    {fr ? 'Terminer et ouvrir mon espace' : 'Finish and open my workspace'}
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function venueLabel(fr: boolean): string {
  return fr ? 'Lieu' : 'Venue';
}

export default function OnboardingPage() {
  return (
    <AveronProvider>
      <OnboardingWizard />
    </AveronProvider>
  );
}
