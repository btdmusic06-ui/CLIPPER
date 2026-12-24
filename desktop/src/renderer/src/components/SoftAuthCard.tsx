'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { ProviderSignIn } from './ProviderSignIn';
import styles from './SoftAuthCard.module.css';

const THEME_KEY = 'clipper_auth_theme';
const ORB_R = 63;
const ORB_C = 2 * Math.PI * ORB_R;
const BTN_R = 30.5;
const BTN_C = 2 * Math.PI * BTN_R;

export interface SoftAuthCardProps {
  initialMode?: 'signin' | 'join';
  allowJoin?: boolean;
  linkProviderLabel?: string | null;
  showProviders?: boolean;
  backendOffline?: boolean;
  backendStarting?: boolean;
  onRetryEngine?: () => void;
  onOpenLogs?: () => void;
  oauthError?: boolean;
  alreadySignedIn?: { email: string; continueHref: string } | null;
  statusNote?: string | null;
  externalError?: string | null;
  footerStatus?: string | null;
  forgotHref?: string | null;
  planNotice?: string | null;
  overlay?: boolean;
  /** Leaves the card: what Back does on the first screen. Without it Back is hidden there. */
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onJoin?: (displayName: string, email: string, password: string) => Promise<void>;
  onModeChange?: (mode: 'signin' | 'join') => void;
}

type StepKind = 'name' | 'email' | 'password';

export function SoftAuthCard({
  initialMode = 'signin',
  allowJoin = true,
  linkProviderLabel = null,
  showProviders = false,
  backendOffline = false,
  backendStarting = false,
  onRetryEngine,
  onOpenLogs,
  oauthError = false,
  alreadySignedIn = null,
  statusNote = null,
  externalError = null,
  footerStatus = null,
  forgotHref = '/forgot-password',
  planNotice = null,
  overlay = false,
  onBack,
  onSignIn,
  onJoin,
  onModeChange,
}: SoftAuthCardProps) {
  const canJoin = allowJoin && !linkProviderLabel && typeof onJoin === 'function';
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [mode, setMode] = useState<'signin' | 'join'>(canJoin ? initialMode : 'signin');
  const [step, setStep] = useState(0);
  const [slideDir, setSlideDir] = useState<'right' | 'left'>('right');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [phase, setPhase] = useState<'idle' | 'submitting' | 'success'>('idle');
  const [localError, setLocalError] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (phase === 'idle') {
      inputRef.current?.focus();
    }
  }, [step, mode, phase]);

  const steps: StepKind[] = mode === 'join' ? ['name', 'email', 'password'] : ['email', 'password'];
  const currentField: StepKind = steps[step] ?? 'email';
  const totalSteps = steps.length;
  const errorMessage = localError || externalError;

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function switchMode(nextMode: 'signin' | 'join') {
    if (phase === 'submitting' || phase === 'success') return;
    if (nextMode === 'join' && !canJoin) return;
    if (nextMode === mode) return;
    setSlideDir(nextMode === 'join' ? 'right' : 'left');
    setMode(nextMode);
    setStep(0);
    setLocalError(null);
    onModeChange?.(nextMode);
  }

  function triggerShake(msg: string) {
    setLocalError(msg);
    setShakeTick((t) => t + 1);
  }

  function goToStep(target: number) {
    if (phase !== 'idle' || target === step || target < 0 || target >= totalSteps) return;
    setSlideDir(target > step ? 'right' : 'left');
    setStep(target);
    setLocalError(null);
  }

  const canGoBack = phase === 'idle' && (step > 0 || mode === 'join' || Boolean(onBack));

  // One level at a time: previous field, then the Sign in tab, then out.
  function goBack() {
    if (step > 0) goToStep(step - 1);
    else if (mode === 'join') switchMode('signin');
    else onBack?.();
  }

  async function handleAdvance(e: FormEvent) {
    e.preventDefault();
    if (phase !== 'idle') return;
    setLocalError(null);
    if (backendOffline || backendStarting) return;

    if (currentField === 'name') {
      goToStep(step + 1);
      return;
    }

    if (currentField === 'email') {
      const trimmed = email.trim();
      if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        triggerShake('Enter a valid email address.');
        return;
      }
      goToStep(step + 1);
      return;
    }

    if (password.length < (mode === 'join' ? 12 : 1)) {
      triggerShake(mode === 'join' ? 'Password must be at least 12 characters.' : 'Enter your password.');
      return;
    }
    if (mode === 'join' && password.length > 128) {
      triggerShake('Password must be 128 characters or fewer.');
      return;
    }

    setPhase('submitting');
    try {
      if (mode === 'join' && onJoin) {
        await onJoin(displayName.trim(), email.trim(), password);
      } else {
        await onSignIn(email.trim(), password);
      }
      setPhase('success');
    } catch (err) {
      setPhase('idle');
      const msg = err instanceof Error && err.message ? err.message : 'Authentication failed.';
      triggerShake(msg);
    }
  }

  // Progress arc offsets matching the reference video
  const progressFraction =
    phase === 'success'
      ? 1
      : phase === 'submitting'
        ? 0.28
        : (step + 0.15) / totalSteps * 0.45;
  const orbDashOffset = ORB_C * (1 - progressFraction);
  const btnDashOffset = BTN_C * (1 - (phase === 'success' ? 1 : phase === 'submitting' ? 0.3 : 0));

  const title =
    phase === 'success'
      ? "You're in"
      : linkProviderLabel
        ? `Connect ${linkProviderLabel}`
        : mode === 'join'
          ? 'Create account'
          : 'Welcome back';

  const subtitle =
    phase === 'success'
      ? 'Signed in securely'
      : linkProviderLabel
        ? `Enter your approved CLIPEX login once to link ${linkProviderLabel}.`
        : mode === 'join'
          ? planNotice || 'It takes ten seconds'
          : 'Sign in to your space';

  const themeClass = theme === 'light' ? styles.themeLight : styles.themeDark;

  return (
    <div className={`${styles.stage} ${themeClass} ${overlay ? styles.stageOverlay : ''}`}>
      <div className={styles.shell}>
        <div className={styles.topBar}>
          <div className={styles.topLeft}>
            {canGoBack ? (
              <button type="button" onClick={goBack} className={styles.backBtn}>
                <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
                Back
              </button>
            ) : null}
            <span className={styles.brandTag}>CLIPEX</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className={styles.themeToggle}
          >
            <span
              className={`${styles.themeToggleThumb} ${theme === 'dark' ? styles.themeToggleThumbDark : ''}`}
            >
              {theme === 'light' ? <Sun size={15} strokeWidth={2} /> : <Moon size={14} strokeWidth={2} />}
            </span>
          </button>
        </div>

        <section
          key={shakeTick > 0 ? `shake-${shakeTick}` : 'card'}
          className={`${styles.card} ${shakeTick > 0 ? styles.cardShake : ''}`}
          aria-label={title}
        >
          {canJoin ? (
            <div className={styles.segmented} role="tablist" aria-label="Authentication mode">
              <div
                aria-hidden="true"
                className={`${styles.segmentedThumb} ${mode === 'join' ? styles.segmentedThumbRight : ''}`}
              />
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`${styles.segmentedBtn} ${mode === 'signin' ? styles.segmentedBtnActive : ''}`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'join'}
                onClick={() => switchMode('join')}
                className={`${styles.segmentedBtn} ${mode === 'join' ? styles.segmentedBtnActive : ''}`}
              >
                Join
              </button>
            </div>
          ) : (
            <div className={styles.singlePill}>
              {linkProviderLabel ? `Link ${linkProviderLabel}` : 'Sign in'}
            </div>
          )}

          {/* Central Fingerprint / Success Check Orb */}
          <div className={styles.orbOuter} aria-hidden="true">
            <svg
              className={`${styles.orbSvg} ${phase === 'submitting' ? styles.orbSvgSpin : ''}`}
              viewBox="0 0 136 136"
            >
              <circle className={styles.orbTrack} cx="68" cy="68" r={ORB_R} />
              <circle
                className={styles.orbArc}
                cx="68"
                cy="68"
                r={ORB_R}
                strokeDasharray={ORB_C}
                strokeDashoffset={orbDashOffset}
              />
            </svg>
            <div className={`${styles.orbInner} ${phase === 'success' ? styles.orbInnerSuccess : ''}`}>
              {phase === 'success' ? (
                <Check size={34} strokeWidth={2.5} />
              ) : (
                <Fingerprint size={38} strokeWidth={1.7} />
              )}
            </div>
          </div>

          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.subtitle}>{subtitle}</p>
          </div>

          {oauthError ? (
            <p role="alert" className={`${styles.notice} ${styles.noticeError}`}>
              Provider sign-in did not finish. Try again or sign in with your approved CLIPEX account.
            </p>
          ) : null}

          {backendStarting ? (
            <p role="status" className={`${styles.notice} ${styles.noticeInfo}`}>Starting the local engine. Please wait.</p>
          ) : backendOffline ? (
            <div role="alert" className={`${styles.notice} ${styles.noticeError} ${styles.noticeStack}`}>
              <span>The local engine could not start. Your account is not the problem.</span>
              {onRetryEngine || onOpenLogs ? (
                <div className={styles.noticeActions}>
                  {onRetryEngine ? (
                    <button type="button" className={styles.noticeAction} onClick={onRetryEngine}>
                      Restart engine
                    </button>
                  ) : null}
                  {onOpenLogs ? (
                    <button type="button" className={styles.noticeAction} onClick={onOpenLogs}>
                      Open diagnostic logs
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {alreadySignedIn && !linkProviderLabel && phase !== 'success' ? (
            <div className={`${styles.notice} ${styles.noticeInfo}`}>
              Signed in as {alreadySignedIn.email}.{' '}
              <a href={alreadySignedIn.continueHref} className={styles.metaLink} style={{ textDecoration: 'underline' }}>
                Continue →
              </a>
            </div>
          ) : null}

          {statusNote ? <p className={`${styles.notice} ${styles.noticeSuccess}`}>{statusNote}</p> : null}
          {errorMessage ? (
            <p role="alert" className={`${styles.notice} ${styles.noticeError}`}>
              {errorMessage}
            </p>
          ) : null}

          <form className={styles.form} onSubmit={(e) => void handleAdvance(e)} noValidate>
            <div className={styles.fieldViewport}>
              <div
                key={`${mode}-${currentField}`}
                className={`${styles.fieldRow} ${slideDir === 'right' ? styles.slideRight : styles.slideLeft}`}
              >
                <span className={styles.fieldIcon} aria-hidden="true">
                  {currentField === 'name' ? (
                    <User size={18} strokeWidth={2} />
                  ) : currentField === 'email' ? (
                    <Mail size={18} strokeWidth={2} />
                  ) : (
                    <Lock size={18} strokeWidth={2} />
                  )}
                </span>

                <div className={styles.fieldStack}>
                  <div className={styles.fieldLabelRow}>
                    <label htmlFor={`soft-${mode}-${currentField}`} className={styles.fieldLabel}>
                      {currentField === 'name' ? 'Full name (optional)' : currentField === 'email' ? 'Email' : 'Password'}
                    </label>
                    {currentField === 'password' && mode === 'join' ? (
                      <span className={`${styles.pwHint} ${password.length >= 12 ? styles.pwHintOk : ''}`}>
                        {password.length}/12+
                      </span>
                    ) : null}
                  </div>

                  {currentField === 'name' ? (
                    <input
                      ref={inputRef}
                      id={`soft-${mode}-name`}
                      type="text"
                      autoComplete="name"
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className={styles.input}
                      disabled={phase !== 'idle'}
                    />
                  ) : currentField === 'email' ? (
                    <input
                      ref={inputRef}
                      id={`soft-${mode}-email`}
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@studio.com"
                      className={styles.input}
                      disabled={phase !== 'idle'}
                    />
                  ) : (
                    <input
                      ref={inputRef}
                      id={`soft-${mode}-password`}
                      type={showPw ? 'text' : 'password'}
                      autoComplete={mode === 'join' ? 'new-password' : 'current-password'}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'join' ? 'At least 12 characters' : '••••••••••••'}
                      className={styles.input}
                      disabled={phase !== 'idle'}
                    />
                  )}
                </div>

                {currentField === 'password' ? (
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className={styles.eyeBtn}
                    tabIndex={-1}
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                ) : null}
              </div>
            </div>

            {/* Step Indicator Dots */}
            <div className={styles.dots} role="group" aria-label="Form steps">
              {steps.map((s, idx) => (
                <button
                  key={s}
                  type="button"
                  aria-label={`Step ${idx + 1}: ${s}`}
                  aria-current={idx === step ? 'step' : undefined}
                  onClick={() => goToStep(idx)}
                  className={`${styles.dotBtn} ${idx === step ? styles.dotBtnActive : ''}`}
                />
              ))}
            </div>

            {/* Bottom Circular Action Button */}
            <div className={styles.submitWrap}>
              <svg
                className={`${styles.submitSvg} ${phase === 'submitting' ? styles.orbSvgSpin : ''}`}
                viewBox="0 0 66 66"
                aria-hidden="true"
              >
                <circle className={styles.orbTrack} cx="33" cy="33" r={BTN_R} />
                <circle
                  className={styles.orbArc}
                  cx="33"
                  cy="33"
                  r={BTN_R}
                  strokeDasharray={BTN_C}
                  strokeDashoffset={btnDashOffset}
                  style={{ opacity: phase === 'idle' ? 0 : 1 }}
                />
              </svg>
              <button
                type="submit"
                disabled={phase !== 'idle' || backendOffline || backendStarting}
                aria-label={
                  phase === 'success'
                    ? 'Signed in'
                    : step < totalSteps - 1
                      ? 'Continue to next step'
                      : mode === 'join'
                        ? 'Create account'
                        : 'Sign in'
                }
                className={`${styles.submitBtn} ${phase === 'success' ? styles.submitBtnSuccess : ''}`}
              >
                {phase === 'success' ? (
                  <Check size={21} strokeWidth={2} />
                ) : (
                  <ArrowRight size={20} strokeWidth={2} />
                )}
              </button>
            </div>
          </form>

          <div className={styles.metaRow}>
            {mode === 'signin' && forgotHref && !linkProviderLabel ? (
              <a href={forgotHref} className={styles.metaLink}>
                Forgot password?
              </a>
            ) : null}
          </div>

          {showProviders && !linkProviderLabel && phase !== 'success' ? (
            <div className={styles.providersWrap}>
              <ProviderSignIn theme={theme} />
            </div>
          ) : null}

          {footerStatus ? (
            <p className={styles.footerStatus}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: '#ff9a3c',
                  display: 'inline-block',
                }}
              />
              {footerStatus}
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
