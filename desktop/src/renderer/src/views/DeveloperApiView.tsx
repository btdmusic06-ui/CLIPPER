import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Send, Trash2, Webhook } from 'lucide-react';
import * as api from '../lib/api';
import type { ApiKeyItem, WebhookItem } from '../lib/types';

export function DeveloperApiView({ offline }: { offline: boolean }) {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [keyName, setKeyName] = useState('');
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState('project.completed,edit.rendered');
  const [whSecret, setWhSecret] = useState('');
  const [status, setStatus] = useState('');

  async function load() {
    if (offline) return;
    try {
      const [k, w] = await Promise.all([api.listApiKeys(), api.listWebhooks()]);
      setKeys(k);
      setWebhooks(w);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load API keys/webhooks');
    }
  }

  useEffect(() => {
    void load();
  }, [offline]);

  async function onCreateKey() {
    if (!keyName.trim()) return;
    setStatus('');
    try {
      const res = await api.createApiKey(keyName.trim(), ['read', 'write']);
      setCreatedKey(res.key || null);
      setKeyName('');
      await load();
      setStatus('API key created. Copy it now — it is only displayed once.');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Create key failed');
    }
  }

  async function onRevokeKey(id: string) {
    try {
      await api.revokeApiKey(id);
      await load();
      setStatus('API key revoked');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Revoke failed');
    }
  }

  async function onCreateWebhook() {
    if (!whUrl.trim()) return;
    setStatus('');
    try {
      const events = whEvents.split(',').map((s) => s.trim()).filter(Boolean);
      await api.createWebhook({ url: whUrl.trim(), events: events.length ? events : ['project.completed'], secret: whSecret.trim() || null, enabled: true });
      setWhUrl('');
      setWhSecret('');
      await load();
      setStatus('Webhook created');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Create webhook failed');
    }
  }

  async function onTestWebhook(id: string) {
    try {
      const res = await api.testWebhook(id);
      setStatus('Webhook test: ' + JSON.stringify(res));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Webhook test failed');
    }
  }

  async function onDeleteWebhook(id: string) {
    try {
      await api.deleteWebhook(id);
      await load();
      setStatus('Webhook deleted');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Delete webhook failed');
    }
  }

  async function copyNewKey() {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (offline) {
    return (
      <div className="max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPPER backend offline</p>
        <p className="text-xs text-amber-200/80">Start the FastAPI engine with <code>python -m clipper.serve</code> on port 8000 to manage Bearer API keys and HMAC webhooks.</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white">API Keys &amp; Webhooks</h2>
        <p className="text-sm text-zinc-400">Create Bearer API keys for FastAPI &amp; clipper-mcp, and register event webhooks with X-RateLimit-* protection.</p>
        {status ? <p className="mt-2 text-xs font-mono text-lime-300">{status}</p> : null}
      </div>

      {/* API Keys */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-lime-400" /> Bearer API Keys (GET/POST /api/keys)
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Key label (e.g. clipper-mcp-local)"
            className="flex-1 min-w-[200px] rounded-xl bg-black border border-white/10 px-3 py-2 text-sm text-white"
          />
          <button type="button" onClick={onCreateKey} className="inline-flex items-center gap-1.5 rounded-xl bg-white text-black px-4 py-2 text-xs font-semibold hover:bg-zinc-200">
            <Plus className="w-3.5 h-3.5" /> Create key
          </button>
        </div>

        {createdKey ? (
          <div className="rounded-xl border border-lime-400/40 bg-lime-400/10 p-3 flex flex-wrap items-center justify-between gap-2">
            <code className="text-xs font-mono text-lime-200 break-all">{createdKey}</code>
            <button type="button" onClick={copyNewKey} className="inline-flex items-center gap-1 rounded-lg bg-black/70 border border-white/15 px-3 py-1 text-xs text-white">
              {copied ? <Check className="w-3.5 h-3.5 text-lime-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy once'}
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-white/[0.06]">
          {keys.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">No API keys created yet.</p>
          ) : (
            keys.map((k) => (
              <div key={k.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-white">{k.name}</p>
                  <p className="text-zinc-500 font-mono">{k.prefix || k.id} · scopes: {(k.scopes || []).join(', ')}</p>
                </div>
                <button type="button" onClick={() => onRevokeKey(k.id)} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300 hover:bg-rose-500/20">
                  <Trash2 className="w-3 h-3" /> Revoke
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Webhooks */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Webhook className="w-4 h-4 text-lime-400" /> Event Webhooks (GET/POST /api/webhooks)
        </h3>
        <div className="grid sm:grid-cols-3 gap-2">
          <input value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://example.com/webhook" className="rounded-xl bg-black border border-white/10 px-3 py-2 text-xs text-white" />
          <input value={whEvents} onChange={(e) => setWhEvents(e.target.value)} placeholder="project.completed,edit.rendered" className="rounded-xl bg-black border border-white/10 px-3 py-2 text-xs text-white" />
          <div className="flex gap-2">
            <input value={whSecret} onChange={(e) => setWhSecret(e.target.value)} placeholder="Optional HMAC secret" className="flex-1 rounded-xl bg-black border border-white/10 px-3 py-2 text-xs text-white" />
            <button type="button" onClick={onCreateWebhook} className="rounded-xl bg-white text-black px-3.5 py-2 text-xs font-semibold hover:bg-zinc-200">Add</button>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {webhooks.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">No webhooks registered yet.</p>
          ) : (
            webhooks.map((w) => (
              <div key={w.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-mono text-white">{w.url}</p>
                  <p className="text-zinc-500">{(w.events || []).join(', ')}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => onTestWebhook(w.id)} className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-zinc-200 hover:bg-white/10">
                    <Send className="w-3 h-3" /> Test
                  </button>
                  <button type="button" onClick={() => onDeleteWebhook(w.id)} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300">
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
