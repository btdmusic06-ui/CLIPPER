import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { cloudAiApi, suggestProvider, type CloudProviderId, type CloudStatus } from '../lib/cloudAi';

export function CloudProvidersPanel({ openFaceless, services=cloudAiApi }: {
  openFaceless: () => void; services?: typeof cloudAiApi;
}) {
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [provider, setProvider] = useState<CloudProviderId | ''>('');
  const [model, setModel] = useState('');
  const [hint, setHint] = useState<CloudProviderId | ''>('');
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('Reading protected key status…');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    void services.status().then(value => {
      if (current) { setStatus(value); setNote(value.available ? '' : 'Windows protected key storage is unavailable.'); }
    }).catch(() => { if (current) setNote('This feature needs the updated local Windows engine. Restart CLIPEX and sign in.'); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; if (input.current) input.current.value = ''; };
  }, [services]);

  const select = (value: CloudProviderId | '') => {
    setProvider(value);
    setModel(status?.providers.find(item => item.id === value)?.model || '');
    setNote('');
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!status?.available || busy || !provider || !model.trim() || !input.current) return;
    let key = input.current.value.trim();
    if (!key) { setNote('Paste the API key from the selected provider.'); return; }
    // A recognized prefix is only guidance: selecting and confirming the
    // provider is always required. The secret never enters React state.
    if (suggestProvider(key) && suggestProvider(key) !== provider) {
      input.current.value = ''; key = ''; setHint('');
      setNote('That key prefix belongs to another provider. Select its provider and paste the key again.'); return;
    }
    input.current.value = ''; setHint('');
    setBusy(true); setNote('Saving securely on this PC…');
    try {
      const confirmed = await services.save(provider, model, key, status.owner_scope);
      setStatus(confirmed);
      setNote('Key saved in Windows protected storage. No external test ran; it will be used only when you confirm a cloud text request.');
    } catch { setNote('Key not saved. Check the provider, model ID and local engine. The previous stored key is unchanged.'); }
    finally { key = ''; setBusy(false); }
  }
  async function remove(id: CloudProviderId) {
    if (!status || busy || !window.confirm('Remove this saved API key from CLIPEX on this PC? This does not revoke the key at its provider.')) return;
    setBusy(true);
    try { setStatus(await services.remove(id, status.owner_scope)); setNote('Saved key removed. Previously sent requests cannot be recalled.'); }
    catch { setNote('Could not remove the key. Check your local engine and try again.'); }
    finally { setBusy(false); }
  }
  const enabled = Boolean(status?.available);
  return <article className="ai-cloud-panel" aria-labelledby="ai-key-title">
    <KeyRound aria-hidden="true"/>
    <h3 id="ai-key-title">Bring your own AI key</h3>
    <p>Add the API key and text model you use to write stories, titles and scene prompts. Local generation is still the default. Saving or refreshing never sends the key to a provider.</p>
    <div className="ai-cloud-providers" aria-label="Provider key status">
      {(status?.providers || []).map(p => <div key={p.id} className="ai-provider-pill">
        <span className="ai-provider-symbol" aria-hidden="true">{({gemini:'G',claude:'C',openai:'O',grok:'X',groq:'Q'})[p.id]}</span>
        <div><strong>{p.label}</strong><small>{p.configured ? 'Saved (not tested)' : 'Not added'}</small>{p.model && <small className="ai-provider-model">{p.model}</small>}</div>
        {p.configured && <button type="button" disabled={busy} onClick={()=>void remove(p.id)} aria-label={'Remove '+p.label+' key'}>Remove</button>}
      </div>)}
    </div>
    <form className="ai-cloud-form" onSubmit={(e)=>void save(e)} autoComplete="off">
      <label>API key<input ref={input} type="password" maxLength={512} placeholder="Paste an API key here" aria-label="Provider API key" autoComplete="off" spellCheck={false} disabled={!enabled||busy} onChange={(e)=>setHint(suggestProvider(e.currentTarget.value.trim()))}/></label>
      {hint && <small role="status">Likely {status?.providers.find(p=>p.id===hint)?.label || hint}. Please select and confirm the provider below.</small>}
      <label>Confirm provider<select aria-label="Confirm provider" disabled={!enabled||busy} value={provider} onChange={e=>select(e.target.value as CloudProviderId | '')}>
        <option value="">Choose provider</option>{status?.providers.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
      </select></label>
      <label>Text model ID<input aria-label="Text model ID" value={model} maxLength={120} placeholder="Paste the exact text model ID from your provider" onChange={e=>setModel(e.target.value)} disabled={!enabled||busy||!provider} autoComplete="off" spellCheck={false}/></label>
      <button type="submit" className="ai-primary" disabled={!enabled||busy||!provider||!model.trim()}>Add key</button>
    </form>
    <p className="ai-cloud-privacy"><ShieldCheck aria-hidden="true"/> The key is encrypted on this Windows PC for your CLIPEX account. It is not returned or stored by the editor. OpenAI API keys, not ChatGPT or Codex subscription login tokens, are supported.</p>
    <p role="status">{note || 'Choose a saved provider in Faceless Studio, then confirm each cloud request. Your selected provider may charge for usage and receive the text you send.'}</p>
    <button type="button" onClick={openFaceless}>Open Faceless story &amp; scene planner</button>
  </article>;
}
