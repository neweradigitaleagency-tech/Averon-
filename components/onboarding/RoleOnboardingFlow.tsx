'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { useAveron } from '@/lib/averon-store';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import {
  ALL_ROLES,
  ATTRIBUTION_OPTIONS,
  deriveNameFromEmail,
  ROLE_ONBOARDING_CONFIG,
  saveOnboardingRecord,
} from '@/lib/onboarding-config';
import { Role } from '@/types/averon';
import { cn } from '@/lib/utils';

interface PendingInvite {
  id: string;
  email: string;
  role: Role;
}

interface RoleOnboardingFlowProps {
  initialRole: Role;
  onComplete: (role: Role, destinationTab: string) => void;
  onClose: () => void;
}

const DEMO_VERIFICATION_CODE = '428910';
const TOTAL_STEPS = 11;

export function RoleOnboardingFlow({
  initialRole,
  onComplete,
  onClose,
}: RoleOnboardingFlowProps) {
  const {
    state,
    setActiveRole,
    updateMemberProfile,
    addTeamMember,
    pushToast,
    bootstrapOrganization,
    backendReady,
    backendEmpty,
  } = useAveron();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [role, setRole] = useState<Role>(initialRole);
  const config = ROLE_ONBOARDING_CONFIG[role];

  const memberForRole = useMemo(
    () => state.team.find((m) => m.role === role) || state.team[0],
    [state.team, role]
  );

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  // Step 1: Sign-Up / Entry
  const [email, setEmail] = useState(memberForRole?.email || config.defaultEmailHint);
  const [authProvider, setAuthProvider] = useState<'email' | 'google' | 'microsoft'>('email');

  // Step 2: Inline Verification Code
  const [otp, setOtp] = useState<string[]>(['', '', '', '', '', '']);
  const [otpError, setOtpError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(28);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Step 3: Profile Customization
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState(memberForRole?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(memberForRole?.avatarUrl || null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Step 4: Progressive Profiling (4a–4d)
  const [usageChoice, setUsageChoice] = useState<string | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [contextChoice, setContextChoice] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<string | null>(null);

  // Step 5: Optional Integrations
  const [connectedIntegrations, setConnectedIntegrations] = useState<string[]>([]);

  // Step 6: Team Invites (always optional)
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>(config.defaultInviteRole);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  // Step 7: Plan Selection (Owner)
  const [selectedPlan, setSelectedPlan] = useState<'free' | 'business_trial'>('free');

  // Resend timer only when on step 1 (email verification)
  useEffect(() => {
    if (step !== 1 || resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [step, resendCooldown]);

  // Escape closes onboarding cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const goTo = (nextStep: number) => {
    setDirection(nextStep >= step ? 1 : -1);
    setStep(nextStep);
  };

  const handleSelectRole = (nextRole: Role) => {
    setRole(nextRole);
    const nextConfig = ROLE_ONBOARDING_CONFIG[nextRole];
    const nextMember = state.team.find((m) => m.role === nextRole);
    setEmail(nextMember?.email || nextConfig.defaultEmailHint);
    setPhone(nextMember?.phone || '');
    setAvatarUrl(nextMember?.avatarUrl || null);
    setInviteRole(nextConfig.defaultInviteRole);
    setUsageChoice(null);
    setGoals([]);
    setContextChoice(null);
    setConnectedIntegrations([]);
  };

  const handleEmailSignup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) return;
    setAuthProvider('email');
    if (!displayName.trim()) {
      setDisplayName(deriveNameFromEmail(cleaned) || memberForRole?.name || '');
    }
    setResendCooldown(28);
    setOtp(['', '', '', '', '', '']);
    setOtpError('');
    goTo(1);
  };

  const handleSsoEntry = (provider: 'google' | 'microsoft') => {
    const ssoEmail = email.trim() || config.defaultEmailHint;
    setAuthProvider(provider);
    setEmail(ssoEmail);
    setDisplayName(deriveNameFromEmail(ssoEmail) || memberForRole?.name || '');
    pushToast({
      title: `Signed in via ${provider === 'google' ? 'Google' : 'Microsoft'} (Demo)`,
      description:
        'Authentication is deferred by product decision — this demo step does not sign you in. OAuth will be wired with real accounts later.',
      tone: 'info',
    });
    goTo(2); // SSO skips manual email code step just like Notion
  };

  const handleOtpChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otp];
    next[index] = digit;
    setOtp(next);
    setOtpError('');
    if (digit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6).split('');
    if (!digits.length) return;
    const next = ['', '', '', '', '', ''];
    digits.forEach((d, i) => {
      next[i] = d;
    });
    setOtp(next);
    setOtpError('');
    otpRefs.current[Math.min(digits.length, 5)]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const code = otp.join('');
    if (code.length < 6) {
      setOtpError('Enter the 6-digit verification code to continue.');
      return;
    }
    // No email is actually sent (authentication deferred): the demo code shown
    // in this prototype is required instead of accepting any 6 digits.
    if (code !== DEMO_VERIFICATION_CODE) {
      setOtpError(`Demo code is ${DEMO_VERIFICATION_CODE} (no email is sent in this prototype).`);
      return;
    }
    if (!displayName.trim()) {
      setDisplayName(deriveNameFromEmail(email) || memberForRole?.name || '');
    }
    goTo(2);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({ title: 'Invalid image', description: 'Select a PNG, JPG, or WebP file.', tone: 'error' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      pushToast({ title: 'Image too large', description: 'Maximum avatar size is 2 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const toggleGoal = (id: string) => {
    setGoals((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  };

  const toggleIntegration = (id: string) => {
    setConnectedIntegrations((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddInvite = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = inviteEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) return;
    if (pendingInvites.some((i) => i.email === trimmed)) {
      setInviteEmail('');
      return;
    }
    setPendingInvites((prev) => [
      ...prev,
      { id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, email: trimmed, role: inviteRole },
    ]);
    setInviteEmail('');
  };

  const handleCopyInviteLink = async () => {
    const link = `${typeof window !== 'undefined' ? window.location.origin : 'https://averon.app'}/join?event=${state.activeEventId}&role=${config.defaultInviteRole}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      pushToast({ title: 'Invite link copied', description: 'Share it with your event team.', tone: 'success' });
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      pushToast({ title: 'Invite link ready', description: link, tone: 'info' });
    }
  };

  const handleFinish = async () => {
    const finalName = displayName.trim() || deriveNameFromEmail(email) || memberForRole?.name;

    if (backendReady && backendEmpty) {
      // Connected but empty database: create the real organization + owner
      // member + first event server-side, then continue in that workspace.
      const existingEvent = state.events[0];
      const ok = await bootstrapOrganization({
        organizationName: state.organizations[0]?.name || `${finalName || 'Averon'} Events`,
        ownerName: finalName || 'Owner',
        ownerEmail: email.trim(),
        ownerPhone: phone.trim() || undefined,
        eventName: existingEvent?.name ?? 'Main Event',
        venue: existingEvent?.venue ?? '',
        dateLabel: existingEvent?.dateLabel ?? '',
        targetRevenue: existingEvent?.targetRevenue ?? 0,
      });
      if (!ok) {
        pushToast({
          title: 'Setup failed',
          description: 'The server could not create your organization. Check the backend connection and retry.',
          tone: 'error',
        });
        return;
      }
      if (avatarUrl) updateMemberProfile({ avatarUrl });
    } else {
      // 1. Switch active role to the onboarded role
      setActiveRole(role);

      // 2. Apply profile edits directly to the matching team member in live state
      if (memberForRole && finalName) {
        updateMemberProfile({
          name: finalName,
          phone: phone.trim(),
          avatarUrl,
        });
      }
    }

    // 3. Persist any teammates invited by Owner / Manager
    if (config.canInviteTeammates && pendingInvites.length > 0) {
      const defaultBarId = state.bars[0]?.id;
      pendingInvites.forEach((inv) => {
        const exists = state.team.some((m) => m.email.toLowerCase() === inv.email.toLowerCase());
        if (!exists) {
          addTeamMember(
            deriveNameFromEmail(inv.email) || inv.email.split('@')[0],
            inv.email,
            inv.role,
            defaultBarId
          );
        }
      });
    }

    // 4. Save completion record locally
    saveOnboardingRecord(role, {
      completedAt: new Date().toISOString(),
      email: email.trim(),
      usage: usageChoice,
      goals,
      context: contextChoice,
      attribution,
      integrations: connectedIntegrations,
      selectedPlan: role === 'owner' ? selectedPlan : undefined,
    });

    pushToast({
      title: `${config.roleLabel} workspace ready`,
      description:
        pendingInvites.length > 0
          ? `Profile saved and ${pendingInvites.length} teammate invite(s) added.`
          : 'Your preferences and profile have been saved.',
      tone: 'success',
    });

    onComplete(role, config.firstDestinationTab);
  };

  const progressPct = Math.round(((step + 1) / TOTAL_STEPS) * 100);
  const activeEvent = state.events.find((e) => e.id === state.activeEventId) || state.events[0];
  const initials = (displayName || deriveNameFromEmail(email) || config.shortLabel)
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const slideVariants = {
    enter: (dir: number) => ({ opacity: 0, x: dir > 0 ? 18 : -18 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: dir > 0 ? -18 : 18 }),
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${config.roleLabel} Onboarding`}
      className="fixed inset-0 z-50 flex flex-col bg-[#f5f6f8]/70 backdrop-blur-md dark:bg-black/80"
    >
      {/* Top minimalist chrome */}
      <header className="flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <AveronLogo variant="full" />
          <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400">
            <span aria-hidden="true" className="mr-3 text-slate-300 dark:text-slate-700">·</span>
            {config.roleLabel} setup
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Step {step + 1} of {TOTAL_STEPS}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-white hover:text-slate-950 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300 dark:hover:text-white"
          >
            Skip setup
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Thin top progress rail */}
      <div className="mx-5 sm:mx-8 h-[2px] overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
        <motion.div
          className="h-full bg-emerald-500"
          initial={false}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>

      {/* Centered Notion-style onboarding card */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-6 sm:py-10">
        <div
          className={cn(
            'w-full rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-9 shadow-2xl shadow-slate-950/10 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/60',
            step === 9 && role === 'owner' ? 'max-w-2xl' : 'max-w-[520px]'
          )}
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={`${role}-${step}`}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* STEP 0: Simple Sign-Up & Role Selection */}
              {step === 0 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Preview onboarding by role
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                      {ALL_ROLES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleSelectRole(r)}
                          className={cn(
                            'flex-1 min-w-[68px] rounded-lg px-2 py-1.5 text-xs font-medium transition-colors',
                            role === r
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          )}
                        >
                          {ROLE_ONBOARDING_CONFIG[r].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                      {config.headline}
                    </h1>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {config.tagline}
                    </p>
                  </div>

                  {/* SSO options */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleSsoEntry('google')}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:hover:bg-slate-800"
                    >
                      <Mail className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Continue with Google
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSsoEntry('microsoft')}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:hover:bg-slate-800"
                    >
                      <Building2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      Continue with Microsoft SSO
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    <span>or continue with email</span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  </div>

                  <form onSubmit={handleEmailSignup} className="space-y-3">
                    <div>
                      <label
                        htmlFor="onboarding-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Work or event email
                      </label>
                      <input
                        id="onboarding-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={config.defaultEmailHint}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      Continue with email
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>

                  <p className="text-center text-xs text-slate-400 dark:text-slate-500">
                    Interactive local preview — no password required, no live emails sent.
                  </p>
                </div>
              )}

              {/* STEP 1: Inline Email Verification Code */}
              {step === 1 && (
                <form onSubmit={handleVerifyOtp} className="space-y-6">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      Check your email
                    </h2>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      Enter the 6-digit verification code sent to{' '}
                      <span className="font-medium text-slate-900 dark:text-white">{email}</span>.
                      Stay right here — no password or extra tab needed.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                      {otp.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            otpRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          aria-label={`Digit ${idx + 1}`}
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onPaste={handleOtpPaste}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          className="h-12 sm:h-14 w-full rounded-xl border border-slate-200 bg-slate-50 text-center font-mono text-lg font-semibold text-slate-900 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
                        />
                      ))}
                    </div>

                    {otpError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                        {otpError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => {
                          setOtp(DEMO_VERIFICATION_CODE.split(''));
                          setOtpError('');
                        }}
                        className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Auto-fill preview code ({DEMO_VERIFICATION_CODE})
                      </button>

                      {resendCooldown > 0 ? (
                        <span className="tabular-nums">Resend in {resendCooldown}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setResendCooldown(28);
                            pushToast({ title: 'Code resent (Demo)', description: `Use ${DEMO_VERIFICATION_CODE} or any 6 digits.`, tone: 'info' });
                          }}
                          className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-300"
                        >
                          <RefreshCw className="h-3 w-3" /> Resend code
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => goTo(0)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="submit"
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      Verify & continue
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: Profile Customization */}
              {step === 2 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    goTo(3);
                  }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      Create your profile
                    </h2>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                      This is how teammates across {activeEvent?.name || 'your event'} will recognize you.
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={displayName || 'Profile preview'}
                        className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900 font-display text-xl font-bold text-white dark:bg-emerald-600">
                        {initials}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Camera className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        Upload photo
                      </button>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl(null)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="onboarding-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Full name
                      </label>
                      <input
                        id="onboarding-name"
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your full name"
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="onboarding-phone"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Phone number <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="onboarding-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+221 77 000 00 00"
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                      />
                    </div>
                  </div>

                  <StepFooter
                    onBack={() => goTo(authProvider === 'email' ? 1 : 0)}
                    nextLabel="Continue"
                    submit
                  />
                </form>
              )}

              {/* STEP 3: 4a — Operational Scope / Usage */}
              {step === 3 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Tailoring your {config.shortLabel} workspace
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {config.usageQuestion}
                    </h2>
                  </div>

                  <div className="space-y-2.5">
                    {config.usageOptions.map((opt) => {
                      const active = usageChoice === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setUsageChoice(opt.id)}
                          className={cn(
                            'flex w-full items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-colors',
                            active
                              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {opt.label}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {opt.description}
                            </div>
                          </div>
                          <div
                            className={cn(
                              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                              active
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            )}
                          >
                            {active && <Check className="h-3 w-3" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <StepFooter
                    onBack={() => goTo(2)}
                    onNext={() => goTo(4)}
                    onSkip={() => goTo(4)}
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 4: 4b — Primary Goals (Multi-Select) */}
              {step === 4 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Select one or more
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {config.goalsQuestion}
                    </h2>
                  </div>

                  <div className="space-y-2">
                    {config.goalsOptions.map((opt) => {
                      const active = goals.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleGoal(opt.id)}
                          className={cn(
                            'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors',
                            active
                              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {opt.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {opt.description}
                            </div>
                          </div>
                          <div
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                              active
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            )}
                          >
                            {active && <Check className="h-3.5 w-3.5" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <StepFooter
                    onBack={() => goTo(3)}
                    onNext={() => goTo(5)}
                    onSkip={() => goTo(5)}
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 5: 4c — Role Context (Scale / Mix / Speed / Shift) */}
              {step === 5 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Quick calibration
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {config.contextQuestion}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {config.contextOptions.map((opt) => {
                      const active = contextChoice === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setContextChoice(opt.id)}
                          className={cn(
                            'rounded-2xl border p-4 text-left transition-colors',
                            active
                              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {opt.label}
                          </div>
                          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            {opt.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <StepFooter
                    onBack={() => goTo(4)}
                    onNext={() => goTo(6)}
                    onSkip={() => goTo(6)}
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 6: 4d — Attribution */}
              {step === 6 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      One quick question
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      How did you hear about Averon?
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ATTRIBUTION_OPTIONS.map((opt) => {
                      const active = attribution === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAttribution(opt.id)}
                          className={cn(
                            'rounded-2xl border p-3.5 text-left transition-colors',
                            active
                              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {opt.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <StepFooter
                    onBack={() => goTo(5)}
                    onNext={() => goTo(7)}
                    onSkip={() => goTo(7)}
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 7: Optional Integrations */}
              {step === 7 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      Connect your context
                    </h2>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {config.integrationsSubtitle}
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {config.integrations.map((item) => {
                      const connected = connectedIntegrations.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-4 p-4"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                {item.name}
                              </span>
                              <span className="text-[11px] text-slate-400">{item.category}</span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {item.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleIntegration(item.id)}
                            className={cn(
                              'min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-semibold transition-colors',
                              connected
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            )}
                          >
                            {connected ? 'Connected' : 'Connect'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <StepFooter
                    onBack={() => goTo(6)}
                    onNext={() => goTo(8)}
                    onSkip={() => goTo(8)}
                    skipLabel="Skip for now"
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 8: Team Invitations (Optional — Continue always enabled!) */}
              {step === 8 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {config.inviteTitle}
                    </h2>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {config.inviteSubtitle}
                    </p>
                  </div>

                  {config.canInviteTeammates ? (
                    <div className="space-y-4">
                      <form onSubmit={handleAddInvite} className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="email"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="teammate@venue.com"
                          className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
                        />
                        <select
                          aria-label="Invited member role"
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value as Role)}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <option value="manager">Manager</option>
                          <option value="cashier">Cashier</option>
                          <option value="bartender">Bartender</option>
                          <option value="staff">Staff</option>
                        </select>
                        <button
                          type="submit"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </button>
                      </form>

                      {pendingInvites.length > 0 && (
                        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                          {pendingInvites.map((inv) => (
                            <div key={inv.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 dark:text-white truncate">
                                  {inv.email}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400 capitalize">
                                  {inv.role}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingInvites((prev) => prev.filter((x) => x.id !== inv.id))
                                }
                                aria-label={`Remove ${inv.email}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-xs dark:border-slate-700">
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <UserPlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Share a quick invite link for {activeEvent?.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyInviteLink}
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedLink ? 'Copied' : 'Copy link'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {activeEvent?.name}
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        {activeEvent?.venue} · {activeEvent?.dateLabel}
                      </p>
                      <p className="border-t border-slate-100 pt-3 text-slate-600 dark:border-slate-800 dark:text-slate-300">
                        Your station and conversations are pre-linked to your event crew. You’ll see live updates immediately after setup.
                      </p>
                    </div>
                  )}

                  <StepFooter
                    onBack={() => goTo(7)}
                    onNext={() => goTo(9)}
                    nextLabel="Continue"
                  />
                </div>
              )}

              {/* STEP 9: Plan Selection (Owner) / Role Permissions Summary (All other roles) */}
              {step === 9 && (
                <div className="space-y-6">
                  {role === 'owner' ? (
                    <>
                      <div>
                        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                          Choose your workspace plan
                        </h2>
                        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                          Start free with no credit card required, or try Business features for 14 days.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <button
                          type="button"
                          onClick={() => setSelectedPlan('free')}
                          className={cn(
                            'flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors',
                            selectedPlan === 'free'
                              ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-500 dark:bg-emerald-950/25'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                Free
                              </span>
                              {selectedPlan === 'free' && (
                                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </div>
                            <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                              0 FCFA
                              <span className="ml-1 text-xs font-normal text-slate-500">/ mo</span>
                            </div>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                              No credit card required.
                            </p>
                            <ul className="mt-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> 1 active event</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Up to 5 team members</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Visual POS & Bar Queue</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Offline-first local sync</li>
                            </ul>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedPlan('business_trial')}
                          className={cn(
                            'flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors',
                            selectedPlan === 'business_trial'
                              ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-500 dark:bg-emerald-950/25'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          )}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                Business Trial
                              </span>
                              {selectedPlan === 'business_trial' && (
                                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </div>
                            <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                              14 days free
                            </div>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                              Try full operations with no lock-in.
                            </p>
                            <ul className="mt-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Unlimited events & spaces</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Interactive venue floor plans</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Manager delegation controls</li>
                              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Full audit logs & CSV exports</li>
                            </ul>
                          </div>
                        </button>
                      </div>

                      <StepFooter
                        onBack={() => goTo(8)}
                        onNext={() => goTo(10)}
                        nextLabel={selectedPlan === 'free' ? 'Continue with Free' : 'Start 14-day trial'}
                      />
                    </>
                  ) : (
                    <>
                      <div>
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Role access overview
                        </p>
                        <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                          What you can do as {config.roleLabel}
                        </h2>
                      </div>

                      <div className="space-y-4">
                        <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                            <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            Included in your workspace
                          </div>
                          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                            {config.permissionsCan.map((item) => (
                              <li key={item} className="flex items-start gap-2">
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="leading-relaxed">{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {config.permissionsCannot.length > 0 && (
                          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-800/40">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              <Lock className="h-3.5 w-3.5" />
                              Managed by Owner / Leadership
                            </div>
                            <ul className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                              {config.permissionsCannot.map((item) => (
                                <li key={item} className="leading-relaxed">
                                  · {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <StepFooter
                        onBack={() => goTo(8)}
                        onNext={() => goTo(10)}
                        nextLabel="Looks good"
                      />
                    </>
                  )}
                </div>
              )}

              {/* STEP 10: Desktop / Mobile PWA Install Prompt & Launch */}
              {step === 10 && (
                <div className="space-y-6 text-center">
                  <div className="mx-auto flex justify-center">
                    <AveronLogo variant="icon" className="h-16 w-16 rounded-2xl" />
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {isInstalled ? 'You’re all set' : 'Install Averon for faster shifts'}
                    </h2>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isInstalled
                        ? `Averon is installed and ready for ${config.roleLabel} offline operations.`
                        : 'Launch Averon directly from your desktop, tablet, or phone home screen with offline queue support.'}
                    </p>
                  </div>

                  {!isInstalled && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 space-y-3">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {isIOS
                          ? 'On iPhone / iPad: tap Share → Add to Home Screen'
                          : isInstallable
                            ? 'One-click desktop & mobile app install available'
                            : 'Browser install: open menu → Install Averon / Add to Home Screen'}
                      </div>
                      {isInstallable && (
                        <button
                          type="button"
                          onClick={install}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        >
                          <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          Install Averon app
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleFinish}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      {config.firstActionLabel}
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <div className="flex items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => goTo(9)}
                        className="min-h-[44px] text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Back
                      </button>
                      {!isInstalled && (
                        <button
                          type="button"
                          onClick={handleFinish}
                          className="min-h-[44px] text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          Skip for now
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function StepFooter({
  onBack,
  onNext,
  onSkip,
  skipLabel = 'Skip',
  nextLabel = 'Continue',
  submit = false,
}: {
  onBack: () => void;
  onNext?: () => void;
  onSkip?: () => void;
  skipLabel?: string;
  nextLabel?: string;
  submit?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 pt-1">
      <button
        type="button"
        onClick={onBack}
        aria-label="Previous step"
        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ArrowLeft className="h-4 w-4" />
      </button>

      <div className="flex items-center gap-2.5">
        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[44px] rounded-xl px-3.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {skipLabel}
          </button>
        )}
        <button
          type={submit ? 'submit' : 'button'}
          onClick={submit ? undefined : onNext}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          {nextLabel}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
