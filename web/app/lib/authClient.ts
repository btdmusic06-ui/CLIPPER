import { z } from 'zod';
import { CLIPEX_FREE } from './freeMode';

export const PlanIdSchema = z.enum(['free', 'starter', 'pro', 'business']);
export type PlanId = z.infer<typeof PlanIdSchema>;

export const BillingIntervalSchema = z.enum(['month', 'year']);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;

export const EntitlementsSchema = z.object({
  free_mode: z.boolean().optional(),
  plan: z.string(),
  minutes: z.number(),
  max_resolution: z.string(),
  watermark_free: z.boolean(),
  max_team_seats: z.number(),
  api_rate_limit: z.number(),
  features: z.array(z.string()),
});
export type Entitlements = z.infer<typeof EntitlementsSchema>;

export const SubscriptionSummarySchema = z.object({
  plan: z.string(),
  billing_interval: z.string().default('month'),
  status: z.string(),
  current_period_start: z.number().nullable().optional(),
  current_period_end: z.number().nullable().optional(),
  cancel_at_period_end: z.boolean().default(false),
});
export type SubscriptionSummary = z.infer<typeof SubscriptionSummarySchema>;

export const AccountSchema = z.object({
  free_mode: z.boolean().optional(),
  email: z.string(),
  display_name: z.string().optional().default(''),
  plan: z.string(),
  role: z.enum(['user', 'admin', 'owner']).optional().default('user'),
  used: z.number(),
  allowance: z.number(),
  base_allowance: z.number().optional(),
  extra_credits: z.number().optional().default(0),
  remaining: z.number(),
  retention_days: z.number().optional().default(90),
  entitlements: EntitlementsSchema.optional(),
  subscription: SubscriptionSummarySchema.nullable().optional(),
});
export type Account = z.infer<typeof AccountSchema>;

export const SessionResponseSchema = z.object({
  authenticated: z.boolean(),
  account: AccountSchema.nullable(),
  offline: z.boolean().optional(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const BillingPlanSchema = z.object({
  id: PlanIdSchema,
  name: z.string(),
  minutes: z.number(),
  monthly_price_usd: z.number(),
  annual_price_usd: z.number(),
  checkout_enabled: z.boolean(),
  intervals: z
    .object({
      month: z.boolean(),
      year: z.boolean(),
    })
    .optional(),
  entitlements: EntitlementsSchema,
});
export type BillingPlan = z.infer<typeof BillingPlanSchema>;

export const BillingStatusSchema = z.object({
  free_mode: z.boolean().optional(),
  configured: z.boolean(),
  mode: z.enum(['unconfigured', 'test', 'live']).catch('unconfigured'),
  webhook_configured: z.boolean().optional().default(false),
  plans: z.array(BillingPlanSchema),
  offline: z.boolean().optional(),
});
export type BillingStatus = z.infer<typeof BillingStatusSchema>;

export const UsageLedgerEntrySchema = z.object({
  id: z.string(),
  project_id: z.string().nullable().optional(),
  delta_minutes: z.number(),
  reason: z.string(),
  period_start: z.number().nullable().optional(),
  created_at: z.string(),
});
export type UsageLedgerEntry = z.infer<typeof UsageLedgerEntrySchema>;

export const BillingMeSchema = z.object({
  account: AccountSchema,
  entitlements: EntitlementsSchema,
  subscription: SubscriptionSummarySchema.nullable().optional(),
  billing_configured: z.boolean().optional(),
  configured: z.boolean().optional(),
  billing_mode: z.enum(['unconfigured', 'test', 'live']).catch('unconfigured').optional(),
  portal_available: z.boolean().optional().default(false),
  usage_ledger: z.array(UsageLedgerEntrySchema).optional().default([]),
});
export type BillingMe = z.infer<typeof BillingMeSchema>;

export const CheckoutResponseSchema = z.object({
  url: z.string().url(),
  session_id: z.string(),
});
export type CheckoutResponse = z.infer<typeof CheckoutResponseSchema>;

export const PortalResponseSchema = z.object({
  url: z.string().url(),
});
export type PortalResponse = z.infer<typeof PortalResponseSchema>;

export const DEFAULT_PLANS: BillingPlan[] = [
  {
    id: 'free',
    name: 'Free',
    minutes: 30,
    monthly_price_usd: 0,
    annual_price_usd: 0,
    checkout_enabled: false,
    entitlements: {
      plan: 'free',
      minutes: 30,
      max_resolution: '720p',
      watermark_free: false,
      max_team_seats: 1,
      api_rate_limit: 0,
      features: [],
    },
  },
  {
    id: 'starter',
    name: 'Starter',
    minutes: 150,
    monthly_price_usd: 19,
    annual_price_usd: 180,
    checkout_enabled: false,
    intervals: { month: false, year: false },
    entitlements: {
      plan: 'starter',
      minutes: 150,
      max_resolution: '1080p',
      watermark_free: true,
      max_team_seats: 1,
      api_rate_limit: 0,
      features: ['brand_kit', 'broll', 'enhance_speech', 'publishing', 'thumbnails'],
    },
  },
  {
    id: 'pro',
    name: 'Pro',
    minutes: 500,
    monthly_price_usd: 49,
    annual_price_usd: 468,
    checkout_enabled: false,
    intervals: { month: false, year: false },
    entitlements: {
      plan: 'pro',
      minutes: 500,
      max_resolution: '4k',
      watermark_free: true,
      max_team_seats: 1,
      api_rate_limit: 60,
      features: [
        'ai_producer',
        'api_keys',
        'batch_zip',
        'brand_kit',
        'broll',
        'catalog_search',
        'dubbing',
        'enhance_speech',
        'export_xml',
        'gallery_publish',
        'publishing',
        'thumbnails',
      ],
    },
  },
  {
    id: 'business',
    name: 'Business',
    minutes: 1500,
    monthly_price_usd: 149,
    annual_price_usd: 1428,
    checkout_enabled: false,
    intervals: { month: false, year: false },
    entitlements: {
      plan: 'business',
      minutes: 1500,
      max_resolution: '4k',
      watermark_free: true,
      max_team_seats: 10,
      api_rate_limit: 300,
      features: [
        'ai_producer',
        'api_keys',
        'batch_zip',
        'brand_kit',
        'broll',
        'catalog_search',
        'dubbing',
        'enhance_speech',
        'export_xml',
        'gallery_publish',
        'publishing',
        'teams',
        'thumbnails',
      ],
    },
  },
];

export const OFFLINE_BILLING_STATUS: BillingStatus = {
  configured: false,
  mode: 'unconfigured',
  webhook_configured: false,
  plans: DEFAULT_PLANS,
  offline: true,
};

export class ApiError extends Error {
  status: number;
  code?: string;
  offline: boolean;
  retryAfter?: number;
  detail: unknown;

  constructor(
    message: string,
    opts: { status: number; code?: string; offline?: boolean; retryAfter?: number; detail?: unknown }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.offline = Boolean(opts.offline);
    this.retryAfter = opts.retryAfter;
    this.detail = opts.detail;
  }
}

export class UpgradeRequiredError extends ApiError {
  feature: string;
  currentPlan: string;
  requiredPlan: string;
  upgradeUrl: string;

  constructor(payload: {
    message: string;
    feature: string;
    current_plan: string;
    required_plan: string;
    upgrade_url?: string;
  }) {
    super(payload.message, { status: 403, code: 'upgrade_required', detail: payload });
    this.name = 'UpgradeRequiredError';
    this.feature = payload.feature;
    this.currentPlan = payload.current_plan;
    this.requiredPlan = payload.required_plan;
    this.upgradeUrl = payload.upgrade_url || '/pricing';
  }
}

export class QuotaExceededError extends ApiError {
  currentPlan: string;
  allowance: number;
  used: number;
  remaining: number;
  requiredMinutes: number;
  upgradeUrl: string;

  constructor(payload: {
    message: string;
    current_plan: string;
    allowance: number;
    used: number;
    remaining: number;
    required_minutes: number;
    upgrade_url?: string;
  }) {
    super(payload.message, { status: 402, code: 'quota_exceeded', detail: payload });
    this.name = 'QuotaExceededError';
    this.currentPlan = payload.current_plan;
    this.allowance = payload.allowance;
    this.used = payload.used;
    this.remaining = payload.remaining;
    this.requiredMinutes = payload.required_minutes;
    this.upgradeUrl = payload.upgrade_url || '/pricing';
  }
}

export function normalizePlan(plan?: string | null): PlanId {
  const clean = (plan || 'free').trim().toLowerCase();
  if (clean === 'creator') return 'starter';
  if (clean === 'agency') return 'business';
  if (clean === 'starter' || clean === 'pro' || clean === 'business') return clean;
  return 'free';
}

export function planLabel(plan?: string | null): string {
  const norm = normalizePlan(plan);
  return norm.charAt(0).toUpperCase() + norm.slice(1);
}

export function isSafeNextPath(next?: string | null): next is string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\');
}

export function parseStructuredError(status: number, body: unknown, retryAfter?: number): ApiError {
  const root = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const detail = root.detail && typeof root.detail === 'object' ? (root.detail as Record<string, unknown>) : root;

  if (status === 403 && detail.code === 'upgrade_required') {
    return new UpgradeRequiredError({
      message: String(detail.message || 'This feature requires a higher plan.'),
      feature: String(detail.feature || 'pro_feature'),
      current_plan: String(detail.current_plan || 'free'),
      required_plan: String(detail.required_plan || 'pro'),
      upgrade_url: typeof detail.upgrade_url === 'string' ? detail.upgrade_url : '/pricing',
    });
  }

  if (status === 402 && detail.code === 'quota_exceeded') {
    return new QuotaExceededError({
      message: String(detail.message || 'Monthly processing minutes exceeded.'),
      current_plan: String(detail.current_plan || 'free'),
      allowance: Number(detail.allowance || 0),
      used: Number(detail.used || 0),
      remaining: Number(detail.remaining || 0),
      required_minutes: Number(detail.required_minutes || 0),
      upgrade_url: typeof detail.upgrade_url === 'string' ? detail.upgrade_url : '/pricing',
    });
  }

  const msg =
    typeof root.detail === 'string'
      ? root.detail
      : typeof detail.detail === 'string'
        ? detail.detail
        : typeof detail.message === 'string'
          ? detail.message
          : status >= 500
            ? 'Local CLIPEX backend is unreachable. Start it with python -m clipper.serve.'
            : 'Request failed';

  const code = typeof detail.error === 'string' ? detail.error : typeof detail.code === 'string' ? detail.code : undefined;

  return new ApiError(msg, {
    status,
    code,
    offline: status === 0 || status === 502 || status === 503 || status === 504 || (status === 500 && !code && !root.detail),
    retryAfter,
    detail: root.detail ?? body,
  });
}

async function requestJson(url: string, init?: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Local CLIPEX backend is unreachable. Start it with python -m clipper.serve.', {
      status: 0,
      offline: true,
    });
  }

  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const retryHeader = res.headers.get('Retry-After');
    const retryAfter = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    throw parseStructuredError(res.status, body, Number.isFinite(retryAfter) ? retryAfter : undefined);
  }

  return body;
}

export async function fetchSession(): Promise<SessionResponse> {
  try {
    const data = await requestJson('/auth/session', { method: 'GET' });
    const parsed = SessionResponseSchema.safeParse(data);
    if (parsed.success) {
      return { ...parsed.data, offline: false };
    }
    return { authenticated: false, account: null, offline: true };
  } catch {
    return { authenticated: false, account: null, offline: true };
  }
}

export async function login(email: string, password: string, link?: string): Promise<Account> {
  // Connecting a sign-in provider is done by the /gpu gateway, which holds the pending
  // provider identity. Plain /auth may go straight to the engine (CLIPPER_API_URL).
  const data = await requestJson(link ? '/gpu/auth/login' : '/auth/login', {
    method: 'POST',
    headers: link ? { 'x-clipper-link': link } : undefined,
    body: JSON.stringify({ email: email.trim(), password }),
  });
  return AccountSchema.parse(data);
}

export async function register(email: string, password: string, displayName?: string): Promise<Account> {
  const payload: Record<string, string> = { email: email.trim(), password };
  if (displayName && displayName.trim()) {
    payload.display_name = displayName.trim();
  }
  const data = await requestJson('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return AccountSchema.parse(data);
}

export async function logout(): Promise<void> {
  try {
    await requestJson('/auth/logout', { method: 'POST' });
  } catch {
    // Clearing local state even if backend is offline or session already expired.
  }
}

export async function logoutAll(): Promise<{ revoked_sessions?: number }> {
  const data = await requestJson('/auth/logout-all', { method: 'POST' });
  return (data && typeof data === 'object' ? data : {}) as { revoked_sessions?: number };
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await requestJson('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export async function fetchBillingStatus(): Promise<BillingStatus> {
  try {
    const data = await requestJson('/api/billing/status', { method: 'GET' });
    const parsed = BillingStatusSchema.safeParse(data);
    if (parsed.success) {
      return { ...parsed.data, offline: false };
    }
    return OFFLINE_BILLING_STATUS;
  } catch {
    return OFFLINE_BILLING_STATUS;
  }
}

export async function fetchBillingMe(): Promise<BillingMe> {
  const data = await requestJson('/api/billing/me', { method: 'GET' });
  return BillingMeSchema.parse(data);
}

export async function createCheckout(
  plan: Exclude<PlanId, 'free'>,
  interval: BillingInterval
): Promise<CheckoutResponse> {
  if (CLIPEX_FREE) throw new Error('CLIPEX is free. Purchases are disabled.');
  const data = await requestJson('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({ plan, interval }),
  });
  return CheckoutResponseSchema.parse(data);
}

export async function createPortal(): Promise<PortalResponse> {
  const data = await requestJson('/api/billing/portal', {
    method: 'POST',
  });
  return PortalResponseSchema.parse(data);
}

export async function forgotPassword(email: string): Promise<{ status: string; message: string; email_dispatched?: boolean }> {
  const data = await requestJson('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
  return (data && typeof data === 'object' ? data : { status: 'ok', message: 'Reset requested.' }) as {
    status: string;
    message: string;
    email_dispatched?: boolean;
  };
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await requestJson('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token: token.trim(), new_password: newPassword }),
  });
}

export async function updateProfile(payload: { display_name?: string; retention_days?: number }): Promise<Account> {
  const data = await requestJson('/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return AccountSchema.parse(data);
}

export async function createCreditPackCheckout(packId: string, currency = 'usd'): Promise<CheckoutResponse> {
  if (CLIPEX_FREE) throw new Error('CLIPEX is free. Purchases are disabled.');
  const data = await requestJson('/api/billing/credits/checkout', {
    method: 'POST',
    body: JSON.stringify({ pack_id: packId, currency }),
  });
  return CheckoutResponseSchema.parse(data);
}

export async function fetchInvoices(): Promise<Array<{ id: string; amount_cents: number; currency: string; status: string; description?: string; hosted_invoice_url?: string | null; created_at: string }>> {
  const data = await requestJson('/api/billing/invoices', { method: 'GET' });
  return Array.isArray(data) ? data : [];
}

export async function fetchNotifications(): Promise<{ unread_count: number; items: Array<{ id: string; kind: string; title: string; body: string; read_at?: string | null; created_at: string }> }> {
  const data = await requestJson('/api/notifications', { method: 'GET' });
  return (data && typeof data === 'object' ? data : { unread_count: 0, items: [] }) as {
    unread_count: number;
    items: Array<{ id: string; kind: string; title: string; body: string; read_at?: string | null; created_at: string }>;
  };
}

export async function markAllNotificationsRead(): Promise<void> {
  await requestJson('/api/notifications/read-all', { method: 'POST' });
}

export async function listSupportTickets(): Promise<Array<{ id: string; subject: string; message: string; status: string; admin_reply?: string | null; created_at: string }>> {
  const data = await requestJson('/api/support/tickets', { method: 'GET' });
  return Array.isArray(data) ? data : [];
}

export async function createSupportTicket(subject: string, message: string): Promise<void> {
  await requestJson('/api/support/tickets', {
    method: 'POST',
    body: JSON.stringify({ subject, message }),
  });
}

export async function exportAccountData(): Promise<unknown> {
  return requestJson('/api/account/export', { method: 'GET' });
}

export async function deleteAccount(password: string): Promise<void> {
  await requestJson('/api/account', {
    method: 'DELETE',
    body: JSON.stringify({ password }),
  });
}

export async function adminFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  return (await requestJson(path, init)) as T;
}
