import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clapperboard, Film, KeyRound, Lock, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import {
  cloudAiApi,
  HOSTED_BYOK_BLOCKED_MESSAGE,
  isSubscriptionOrOAuthToken,
  suggestProvider,
  validateHiggsfieldKeyFormat,
  type CloudProviderId,
  type CloudStatus,
} from '../lib/cloudAi';

export function CloudProvidersPanel({
  openFaceless,
  openVideoStudio,
  openFilm3D,
  hostedBlocked = false,
  services = cloudAiApi,
}: {
  openFaceless: () => void;
  openVideoStudio?: () => void;
  openFilm3D?: () => void;
  hostedBlocked?: boolean;
  services?: typeof cloudAiApi;
}) {
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [provider, setProvider] = useState<CloudProviderId | ''>('');
  const [model, setModel] = useState('');
  const [rotatingProvider, setRotatingProvider] = useState<CloudProviderId | ''>('');
  const [hint, setHint] = useState<CloudProviderId | ''>('');
  const [busy, setBusy] = useState(!hostedBlocked);
  const [note, setNote] = useState(hostedBlocked ? '' : 'Reading protected key status…');
  const [videoBusy, setVideoBusy] = useState(false);
  const [rotatingVideo, setRotatingVideo] = useState(false);
  const [videoNote, setVideoNote] = useState('');

  // Secrets stay in uncontrolled DOM refs only — never in React state or renderer storage.
  const input = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hostedBlocked) return undefined;
    let current = true;
    void services
      .status()
      .then((value) => {
        if (current) {
          setStatus(value);
          setNote(value.available ? '' : 'Windows protected key storage is unavailable.');
        }
      })
      .catch(() => {
        if (current) setNote('This feature needs the updated local Windows engine. Restart CLIPEX and sign in.');
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
      if (input.current) input.current.value = '';
      if (videoInput.current) videoInput.current.value = '';
    };
  }, [services, hostedBlocked]);

  if (hostedBlocked) {
    return (
      <article className="ai-cloud-panel ai-hosted-blocked" aria-labelledby="ai-hosted-blocked-title">
        <Lock aria-hidden="true" />
        <h3 id="ai-hosted-blocked-title">AI Connections (BYOK) — Blocked in Hosted Studio</h3>
        <p>{HOSTED_BYOK_BLOCKED_MESSAGE}</p>
        <p className="ai-cloud-privacy">
          <ShieldCheck aria-hidden="true" /> No browser key input, localStorage secret persistence, or owner-PC key forwarding is enabled here. Free local 3D film creation remains available where supported without an API key.
        </p>
        {openFilm3D ? (
          <button type="button" onClick={openFilm3D}>
            Open Free Local 3D Films
          </button>
        ) : null}
      </article>
    );
  }

  const select = (value: CloudProviderId | '') => {
    setProvider(value);
    setRotatingProvider('');
    setModel(status?.providers.find((item) => item.id === value)?.model || '');
    setNote('');
  };

  const beginRotateDirector = (id: CloudProviderId) => {
    const existing = status?.providers.find((item) => item.id === id);
    setProvider(id);
    setModel(existing?.model || '');
    setRotatingProvider(id);
    setNote(`Rotate mode for ${existing?.label || id}: paste a new API key to replace the stored credential.`);
    if (input.current) {
      input.current.value = '';
      input.current.focus();
    }
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!status?.available || busy || !provider || !model.trim() || !input.current) return;
    let key = input.current.value.trim();
    if (!key) {
      setNote('Paste the API key from the selected provider.');
      return;
    }
    if (isSubscriptionOrOAuthToken(key)) {
      input.current.value = '';
      key = '';
      setHint('');
      setNote('Subscription login tokens (ChatGPT, Codex, Claude Pro/Max) and OAuth tokens are not accepted. Use an official developer API key.');
      return;
    }
    // A recognized prefix is only guidance: selecting and confirming the
    // provider is always required. The secret never enters React state.
    if (suggestProvider(key) && suggestProvider(key) !== provider) {
      input.current.value = '';
      key = '';
      setHint('');
      setNote('That key prefix belongs to another provider. Select its provider and paste the key again.');
      return;
    }
    input.current.value = '';
    setHint('');
    setBusy(true);
    setNote(rotatingProvider ? 'Rotating key securely on this PC…' : 'Saving securely on this PC…');
    try {
      const confirmed = await services.save(provider, model, key, status.owner_scope);
      setStatus(confirmed);
      setRotatingProvider('');
      setNote(
        'Key saved in Windows protected storage (masked). No external test ran; it will be used only when you confirm a text planning request.',
      );
    } catch {
      setNote('Key not saved. Check the provider, model ID and local engine. The previous stored key is unchanged.');
    } finally {
      key = '';
      setBusy(false);
    }
  }

  async function remove(id: CloudProviderId) {
    if (
      !status ||
      busy ||
      !window.confirm('Remove this saved API key from CLIPEX on this PC? This does not revoke the key at its provider.')
    ) {
      return;
    }
    setBusy(true);
    try {
      setStatus(await services.remove(id, status.owner_scope));
      if (rotatingProvider === id) setRotatingProvider('');
      setNote('Saved key removed. Previously sent requests cannot be recalled.');
    } catch {
      setNote('Could not remove the key. Check your local engine and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveVideoKey(e: FormEvent) {
    e.preventDefault();
    if (!status?.available || videoBusy || !videoInput.current) return;
    let key = videoInput.current.value.trim();
    const validationError = validateHiggsfieldKeyFormat(key);
    if (validationError) {
      videoInput.current.value = '';
      key = '';
      setVideoNote(validationError);
      return;
    }
    videoInput.current.value = '';
    setVideoBusy(true);
    setVideoNote(rotatingVideo ? 'Rotating Higgsfield key securely on this PC…' : 'Saving Higgsfield key securely on this PC…');
    try {
      const confirmed = await services.saveVideoKey(key, status.owner_scope);
      setStatus(confirmed);
      setRotatingVideo(false);
      setVideoNote(
        'Higgsfield API key saved in Windows protected storage (masked). No external request ran; every video generation requires your explicit cost & consent confirmation.',
      );
    } catch {
      setVideoNote('Higgsfield key not saved. Verify KEY_ID:KEY_SECRET format and local engine status.');
    } finally {
      key = '';
      setVideoBusy(false);
    }
  }

  async function removeVideoKey() {
    if (
      !status ||
      videoBusy ||
      !window.confirm('Remove your saved Higgsfield API key from CLIPEX on this PC? This does not revoke it in Higgsfield Console.')
    ) {
      return;
    }
    setVideoBusy(true);
    try {
      setStatus(await services.removeVideoKey(status.owner_scope));
      setRotatingVideo(false);
      setVideoNote('Higgsfield API key removed from this PC.');
    } catch {
      setVideoNote('Could not remove the Higgsfield key. Check your local engine and try again.');
    } finally {
      setVideoBusy(false);
    }
  }

  const enabled = Boolean(status?.available);
  const allProviders = status?.providers || [];
  const primaryDirector = allProviders.filter((p) => p.id === 'claude' || p.id === 'openai' || p.id === 'gemini');
  const additionalDirector = allProviders.filter((p) => p.id !== 'claude' && p.id !== 'openai' && p.id !== 'gemini');
  const videoStatus = status?.video;

  const renderProviderCard = (p: CloudStatus['providers'][number]) => (
    <div key={p.id} className="ai-provider-pill">
      <span className="ai-provider-symbol" aria-hidden="true">
        {({ gemini: 'G', claude: 'C', openai: 'O', grok: 'X', groq: 'Q' })[p.id]}
      </span>
      <div>
        <strong>{p.label}</strong>
        <small>{p.configured ? `Saved · ${p.masked_key || '••••••••••••'}` : 'Not added'}</small>
        {p.model ? <small className="ai-provider-model">{p.model}</small> : null}
      </div>
      {p.configured ? (
        <div className="ai-pill-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => beginRotateDirector(p.id)}
            aria-label={'Rotate ' + p.label + ' key'}
          >
            Rotate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove(p.id)}
            aria-label={'Remove ' + p.label + ' key'}
          >
            Remove
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="ai-connections-stack">
      <aside className="ai-local-default-banner" aria-label="Free local default">
        <Film aria-hidden="true" />
        <div>
          <strong>Free local Three.js 3D &amp; on-device tools are unlimited and default</strong>
          <p>
            You never need an API key for 3D Stickman/Freestyle films, local editing, captions, or exports. Bring your own API key below only when you want optional cloud planning or paid Higgsfield video rendering on your own balance.
          </p>
        </div>
        {openFilm3D ? (
          <button type="button" onClick={openFilm3D}>
            Open 3D Films
          </button>
        ) : null}
      </aside>

      {/* Section 1: AI Director (Text Planning) */}
      <article className="ai-cloud-panel" aria-labelledby="ai-key-title">
        <div className="ai-section-head">
          <KeyRound aria-hidden="true" />
          <span className="ai-role-badge">AI Director · Text Planning Only</span>
        </div>
        <h3 id="ai-key-title">AI Director (Claude, OpenAI, Gemini)</h3>
        <p>
          Connect your own developer API key to plan scripts, hooks, titles, and scene prompts. Never sends video, photos, or audio. Saving or refreshing never contacts the provider.
        </p>

        <div className="ai-cloud-providers" aria-label="Primary AI Director providers">
          {primaryDirector.map(renderProviderCard)}
        </div>
        {additionalDirector.length ? (
          <>
            <p className="ai-sub-label">Additional text providers</p>
            <div className="ai-cloud-providers" aria-label="Additional text providers">
              {additionalDirector.map(renderProviderCard)}
            </div>
          </>
        ) : null}

        <form className="ai-cloud-form" onSubmit={(e) => void save(e)} autoComplete="off">
          <label>
            {rotatingProvider ? 'New API key (rotate)' : 'Developer API key'}
            <input
              ref={input}
              type="password"
              maxLength={512}
              placeholder="Paste an official API key (never a login token)"
              aria-label="Provider API key"
              autoComplete="off"
              spellCheck={false}
              disabled={!enabled || busy}
              onChange={(e) => setHint(suggestProvider(e.currentTarget.value.trim()))}
            />
          </label>
          {hint ? (
            <small role="status">
              Likely {allProviders.find((p) => p.id === hint)?.label || hint}. Confirm the provider below.
            </small>
          ) : null}
          <label>
            Confirm provider
            <select
              aria-label="Confirm provider"
              disabled={!enabled || busy}
              value={provider}
              onChange={(e) => select(e.target.value as CloudProviderId | '')}
            >
              <option value="">Choose provider</option>
              {allProviders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Text model ID
            <input
              aria-label="Text model ID"
              value={model}
              maxLength={120}
              placeholder="Paste exact text model ID from provider docs"
              onChange={(e) => setModel(e.target.value)}
              disabled={!enabled || busy || !provider}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button type="submit" className="ai-primary" disabled={!enabled || busy || !provider || !model.trim()}>
            {rotatingProvider ? 'Rotate key' : 'Save key'}
          </button>
        </form>
        <p className="ai-cloud-privacy">
          <ShieldCheck aria-hidden="true" /> Encrypted in Windows current-user DPAPI storage scoped to your CLIPEX account. Official API keys only — never paste ChatGPT, Codex, or Claude Pro/Max subscription login tokens.
        </p>
        <p role="status">
          {note ||
            'Choose a saved AI Director provider in Faceless Studio or 3D Films, then confirm each text request explicitly.'}
        </p>
        <div className="ai-inline-links">
          <button type="button" onClick={openFaceless}>
            <Sparkles aria-hidden="true" /> Open Faceless story planner
          </button>
          {openFilm3D ? (
            <button type="button" onClick={openFilm3D}>
              <Film aria-hidden="true" /> Open 3D Films planner
            </button>
          ) : null}
        </div>
      </article>

      {/* Section 2: Premium Video (Higgsfield API) */}
      <article className="ai-cloud-panel ai-premium-video-panel" aria-labelledby="ai-video-key-title">
        <div className="ai-section-head">
          <Clapperboard aria-hidden="true" />
          <span className="ai-role-badge ai-role-video">Premium Video · Higgsfield API (BYOK)</span>
        </div>
        <h3 id="ai-video-key-title">Premium Video (Higgsfield API)</h3>
        <p>
          Optional cloud video rendering using your own Higgsfield developer API key and prepaid USD API balance (<code>api.higgsfield.ai</code>). Separate from AI Director text planning and separate from Higgsfield consumer subscriptions. CLIPEX never uses an owner key or starts paid video generation automatically.
        </p>

        <div className="ai-provider-pill ai-video-status-card">
          <span className="ai-provider-symbol" aria-hidden="true">
            H
          </span>
          <div>
            <strong>{videoStatus?.label || 'Higgsfield API (Premium Video)'}</strong>
            <small>
              {videoStatus?.configured
                ? `Saved · ${videoStatus.masked_key || '••••••••••••'}${
                    videoStatus.updated_at ? ` · Updated ${new Date(videoStatus.updated_at * 1000).toLocaleDateString()}` : ''
                  }`
                : 'Not added'}
            </small>
            <small className="ai-provider-model">{videoStatus?.host || 'api.higgsfield.ai'}</small>
          </div>
          {videoStatus?.configured ? (
            <div className="ai-pill-actions">
              <button
                type="button"
                disabled={videoBusy}
                onClick={() => {
                  setRotatingVideo(true);
                  setVideoNote('Rotate mode: paste your new Higgsfield KEY_ID:KEY_SECRET to replace the saved key.');
                  if (videoInput.current) {
                    videoInput.current.value = '';
                    videoInput.current.focus();
                  }
                }}
              >
                <RefreshCw aria-hidden="true" /> Rotate
              </button>
              <button type="button" disabled={videoBusy} onClick={() => void removeVideoKey()}>
                Remove
              </button>
            </div>
          ) : null}
        </div>

        <form className="ai-cloud-form" onSubmit={(e) => void saveVideoKey(e)} autoComplete="off">
          <label>
            {rotatingVideo ? 'New Higgsfield API key (rotate)' : 'Higgsfield API key (KEY_ID:KEY_SECRET)'}
            <input
              ref={videoInput}
              type="password"
              maxLength={512}
              placeholder="Paste KEY_ID:KEY_SECRET from Higgsfield Console"
              aria-label="Higgsfield API key"
              autoComplete="off"
              spellCheck={false}
              disabled={!enabled || videoBusy}
            />
          </label>
          <button type="submit" className="ai-primary" disabled={!enabled || videoBusy}>
            {rotatingVideo ? 'Rotate Higgsfield key' : videoStatus?.configured ? 'Update key' : 'Save Higgsfield key'}
          </button>
        </form>

        {videoStatus?.models?.length ? (
          <div className="ai-video-models" aria-label="Official Higgsfield video models">
            <p className="ai-sub-label">Documented Higgsfield models &amp; published regular cost estimates</p>
            <div className="ai-model-grid">
              {videoStatus.models.map((m) => (
                <div key={m.id} className="ai-model-card">
                  <strong>{m.label}</strong>
                  <small className="ai-provider-model">{m.id}</small>
                  <small>
                    {m.resolutions.join(' / ')} · {m.durations.map((d) => `${d}s`).join(', ')}
                  </small>
                  <small>Est. ~${m.default_estimated_cost_usd.toFixed(2)} for {m.default_duration}s ({m.default_resolution})</small>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <p className="ai-cloud-privacy">
          <ShieldCheck aria-hidden="true" /> Stored in a separate Windows DPAPI video-key scope per account. Every generation shows model, duration, resolution, estimated USD cost, and requires explicit per-generation confirmation and cost cap (plus explicit media upload consent for Image-to-Video).
        </p>
        {videoNote ? <p role="status">{videoNote}</p> : null}
        {openVideoStudio ? (
          <button type="button" onClick={openVideoStudio}>
            <Clapperboard aria-hidden="true" /> Open Premium Video Studio
          </button>
        ) : null}
      </article>
    </div>
  );
}
