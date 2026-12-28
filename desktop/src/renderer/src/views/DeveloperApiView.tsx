import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Send, Trash2, Webhook } from 'lucide-react';
import * as api from '../lib/api';
import { AssistantReviewPanel } from '../components/AssistantReviewPanel';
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
      setStatus('API key created — copy it now, it is only shown once.');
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
      const events = whEvents
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.createWebhook({
        url: whUrl.trim(),
        events: events.length ? events : ['project.completed'],
        secret: whSecret.trim() || null,
        enabled: true,
      });
      setWhUrl('');
      setWhSecret('');
      await load();
      setStatus('Webhook endpoint saved');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Create webhook failed');
    }
  }

  async function onTestWebhook(id: string) {
    try {
      await api.testWebhook(id);
      setStatus('Test event dispatched');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Webhook test failed');
    }
  }

  async function onDeleteWebhook(id: string) {
    try {
      await api.deleteWebhook(id);
      await load();
      setStatus('Webhook removed');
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
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPEX engine unavailable</p>
        <p className="text-xs text-amber-200/80">
          Restart the local engine from the sidebar to manage Bearer API keys and HMAC webhooks.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
          <KeyRound className="h-5 w-5 text-violet-400" /> API Keys &amp; Webhooks
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Authenticate automation scripts or the CLIPEX MCP server and receive signed event webhooks.
        </p>
        {status ? <p className="mt-2 font-mono text-[11px] text-orange-300">{status}</p> : null}
      </div>

      <AssistantReviewPanel />

      {/* API Keys */}
      <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <KeyRound className="h-4 w-4 text-orange-400" /> Bearer API Keys
          </h3>
          <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {keys.filter((k) => !k.revoked).length} active
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Key label (e.g. clipper-mcp-local)"
            className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white outline-none focus:border-violet-500/60"
          />
          <button
            type="button"
            onClick={() => void onCreateKey()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" /> Create key
          </button>
        </div>

        {createdKey ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-400/40 bg-orange-400/10 p-3">
            <code className="break-all font-mono text-xs text-orange-200">{createdKey}</code>
            <button
              type="button"
              onClick={() => void copyNewKey()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/70 px-3 py-1 text-xs text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-orange-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy once'}
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-white/[0.06]">
          {keys.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">No API keys created yet.</p>
          ) : (
            keys.map((k) => (
              <div key={k.id} className="flex items-center justify-between gap-2 py-3 text-xs">
                <div className={k.revoked ? 'opacity-60' : ''}>
                  <p className="font-medium text-white">
                    {k.name}{' '}
                    {k.revoked ? (
                      <span className="ml-1.5 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                        revoked
                      </span>
                    ) : null}
                  </p>
                  <p className="font-mono text-zinc-500">
                    {k.prefix || k.id} · scopes: {(k.scopes || []).join(', ')}
                  </p>
                </div>
                {k.revoked ? (
                  <span className="font-mono text-[10px] text-zinc-500">Revoked</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onRevokeKey(k.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" /> Revoke
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Webhooks */}
      <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Webhook className="h-4 w-4 text-orange-400" /> Event Webhooks
          </h3>
          <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] text-zinc-400">
            HMAC signed
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={whUrl}
            onChange={(e) => setWhUrl(e.target.value)}
            placeholder="https://example.com/webhook"
            className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <input
            value={whEvents}
            onChange={(e) => setWhEvents(e.target.value)}
            placeholder="project.completed,edit.rendered"
            className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white"
          />
          <div className="flex gap-2">
            <input
              value={whSecret}
              onChange={(e) => setWhSecret(e.target.value)}
              placeholder="Optional secret"
              className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => void onCreateWebhook()}
              className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              Add
            </button>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {webhooks.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">No webhooks registered yet.</p>
          ) : (
            webhooks.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div>
                  <p className="font-mono text-white">{w.url}</p>
                  <p className="text-zinc-500">{(w.events || []).join(', ')}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void onTestWebhook(w.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-zinc-200 hover:bg-white/10"
                  >
                    <Send className="h-3 w-3" /> Test
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteWebhook(w.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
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
