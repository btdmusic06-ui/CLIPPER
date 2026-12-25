// Public browser-pairing state. Redeem proof is intentionally never persisted.
export const QR_ORIGIN = 'https://clipper.chaseros.eu';
export const isQrOrigin = (origin: string): boolean => origin === QR_ORIGIN;
const RETURN_KEY = 'clipex_phone_pair_return_v1';
const PAIR_ID = /^[A-Za-z0-9_-]{22}$/;
const PROOF = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^\d{6}$/;
export const isPairId = (v: unknown): v is string => typeof v === 'string' && PAIR_ID.test(v);
export const isPairPath = (v: unknown): v is string => typeof v === 'string' && /^\/pair\/[A-Za-z0-9_-]{22}$/.test(v);
export const isPairCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v);
export type PairState = 'pending'|'approved'|'denied'|'expired'|'consumed'|'cancelled'|'signed_in';
export interface QrCapability { available: boolean; ttl_seconds: number; poll_interval_seconds: number }
export interface Challenge { pair_id: string; proof: string; code: string; expires_at: number; approve_url: string }
export interface DisplayChallenge { pair_id: string; code: string; expires_at: number; approve_url: string }
export interface PhonePending {
  status: 'pending'; expires_at: number; csrf: string;
  account: { email: string; display_name: string|null }; device: string;
}
export type PhoneRequest = PhonePending | { status: Exclude<PairState,'pending'> };
export class QrRequestError extends Error {
  readonly status: number;
  constructor(status: number) { super('Phone sign-in request could not be completed.'); this.status = status; }
}
function record(v: unknown): Record<string,unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new QrRequestError(502);
  return v as Record<string,unknown>;
}
function validStatus(v: unknown): v is PairState {
  return typeof v === 'string' && ['pending','approved','denied','expired','consumed','cancelled','signed_in'].includes(v);
}
function expiry(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) && v > 0; }
export function parseChallenge(value: unknown, now = Date.now()): Challenge {
  const x = record(value);
  if (!isPairId(x.pair_id) || typeof x.proof !== 'string' || !PROOF.test(x.proof) || !isPairCode(x.code)
    || !expiry(x.expires_at) || x.expires_at * 1000 <= now || x.expires_at * 1000 > now + 300_000
    || x.approve_url !== QR_ORIGIN + '/pair/' + x.pair_id) throw new QrRequestError(502);
  return { pair_id: x.pair_id, proof: x.proof, code: x.code, expires_at: x.expires_at, approve_url: x.approve_url };
}
export function publicChallenge(v: Challenge): DisplayChallenge {
  return { pair_id: v.pair_id, code: v.code, expires_at: v.expires_at, approve_url: v.approve_url };
}
function parseCapability(value: unknown): QrCapability {
  const x = record(value);
  const ttl = typeof x.ttl_seconds === 'number' && Number.isFinite(x.ttl_seconds) ? Math.min(300,Math.max(30,x.ttl_seconds)) : 180;
  const interval = typeof x.poll_interval_seconds === 'number' && Number.isFinite(x.poll_interval_seconds) ? Math.min(15,Math.max(3,x.poll_interval_seconds)) : 3;
  return { available: x.available === true, ttl_seconds: ttl, poll_interval_seconds: interval };
}
export function parsePhoneRequest(value: unknown): PhoneRequest {
  const x = record(value);
  if (!validStatus(x.status)) throw new QrRequestError(502);
  if (x.status !== 'pending') return { status: x.status };
  const account = record(x.account);
  if (!expiry(x.expires_at) || typeof x.csrf !== 'string' || !/^[a-f0-9]{64}$/.test(x.csrf)
    || typeof account.email !== 'string' || account.email.length > 254) throw new QrRequestError(502);
  return { status: 'pending', expires_at: x.expires_at, csrf: x.csrf,
    account: { email: account.email, display_name: typeof account.display_name === 'string' ? account.display_name.slice(0,120) : null },
    device: typeof x.device === 'string' ? x.device.slice(0,120) || 'Another browser' : 'Another browser' };
}
async function request(path: string, method: 'GET'|'POST', body?: unknown, signal?: AbortSignal, keepalive?: boolean): Promise<unknown> {
  const response = await fetch(path,{method,credentials:'same-origin',cache:'no-store',redirect:'error',signal,keepalive,
    ...(method === 'POST' ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body??{})} : {})});
  if (!response.ok) throw new QrRequestError(response.status);
  if (response.status === 204) return {};
  try { return await response.json(); } catch { throw new QrRequestError(502); }
}
function pairRoute(pairId: string): string {
  if (!isPairId(pairId)) throw new QrRequestError(400);
  return '/auth/qr/' + pairId;
}
export async function fetchQrCapability(signal?: AbortSignal): Promise<QrCapability> {
  return parseCapability(await request('/auth/qr/capability','GET',undefined,signal));
}
export async function startQr(signal?: AbortSignal): Promise<Challenge> {
  return parseChallenge(await request('/auth/qr/start','POST',{},signal));
}
export async function pollQr(pairId:string,proof:string,signal?:AbortSignal):Promise<PairState> {
  if (!PROOF.test(proof)) throw new QrRequestError(400);
  const x=record(await request(pairRoute(pairId)+'/poll','POST',{proof},signal));
  if(!validStatus(x.status)) throw new QrRequestError(502);
  return x.status;
}
export async function cancelQr(pairId:string,proof:string,keepalive=false):Promise<void> {
  if(!PROOF.test(proof))return;
  await request(pairRoute(pairId)+'/cancel','POST',{proof},undefined,keepalive);
}
export async function getPhoneRequest(pairId:string,signal?:AbortSignal):Promise<PhoneRequest> {
  return parsePhoneRequest(await request(pairRoute(pairId),'GET',undefined,signal));
}
export async function decidePhone(pairId:string,csrf:string,decision:'approve'|'deny',code?:string,signal?:AbortSignal):Promise<PairState> {
  if(decision==='approve'&&!isPairCode(code))throw new QrRequestError(400);
  const x=record(await request(pairRoute(pairId)+'/approve','POST',{csrf,decision,...(decision==='approve'?{code}:{})},signal));
  if(!validStatus(x.status))throw new QrRequestError(502);
  return x.status;
}
// Only the public /pair/<id> path is kept in the PHONE tab for the existing
// OAuth return-to-Studio flow. Never store proof, code, CSRF, account data or approval state.
export function rememberPairReturn(path:string):void {
  if(!isPairPath(path))return;
  try { sessionStorage.setItem(RETURN_KEY,JSON.stringify({path,expires:Date.now()+180_000})); } catch {}
}
export function clearPairReturn():void {try {sessionStorage.removeItem(RETURN_KEY);}catch{}}
export function takePairReturn():string|null {
  try {
    const raw=sessionStorage.getItem(RETURN_KEY); clearPairReturn(); if(!raw)return null;
    const value=JSON.parse(raw) as {path?:unknown;expires?:unknown};
    return isPairPath(value.path)&&typeof value.expires==='number'&&value.expires>Date.now()&&value.expires<=Date.now()+180_000?value.path:null;
  }catch{return null;}
}

