import { useEffect, useState } from 'react';
import { SlidersHorizontal, Image, Captions, Link2 } from 'lucide-react';
import { jsonRequest, request } from '../lib/api';
import type { Capabilities } from '../lib/types';
import type { StudioView } from '../components/StudioSidebar';
import { CloudProvidersPanel } from './CloudProvidersPanel';
import './ai-settings.css';

export type Routes = { highlights: 'rules' | 'ollama'; captions: 'whisper' | 'manual' };
type LinkState = 'linked' | 'attention' | 'none';
type Summary = { routes: Routes; social: { youtube: LinkState; tiktok: LinkState } };
type Picture = { available: boolean; engine: string; reason?: string };
export const settingsApi = {
  status: () => request<Summary>('/api/native/ai-settings'),
  picture: () => request<Picture>('/api/faceless/picture/status'),
  save: (routes: Routes) => jsonRequest<Routes>('/api/native/ai-settings', 'PUT', routes),
};

export function AiSettings({
  caps,
  onNavigate,
  desktopMode = true,
  services = settingsApi,
}: {
  caps: Capabilities | null;
  onNavigate: (view: StudioView) => void;
  desktopMode?: boolean;
  services?: typeof settingsApi;
}) {
  const [snapshot, setSnapshot] = useState<Summary | null>(null);
  const [draft, setDraft] = useState<Routes | null>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [note, setNote] = useState(desktopMode ? 'Reading your local settings…' : '');
  const [busy, setBusy] = useState(desktopMode);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!desktopMode) return undefined;
    let current = true;
    setBusy(true);
    setNote('Reading your local settings…');
    setSnapshot(null);
    setDraft(null);
    setPicture(null);
    void services
      .status()
      .then((value) => {
        if (current) {
          setSnapshot(value);
          setDraft(value.routes);
          setNote('');
        }
      })
      .catch(() => {
        if (current) setNote('Could not read settings. Sign in to your local workspace and check the desktop engine.');
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    void services
      .picture()
      .then((value) => {
        if (current) setPicture(value);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [services, revision, desktopMode]);

  if (!desktopMode) {
    return (
      <section className="ai-routes" aria-labelledby="ai-routes-title">
        <header>
          <span className="ai-kicker">AI Connections · Hosted Studio</span>
          <h2 id="ai-routes-title">AI connections</h2>
          <p>Hosted Studio BYOK key storage and cloud provider execution are explicitly blocked in this deployment.</p>
        </header>
        <CloudProvidersPanel
          hostedBlocked
          openFaceless={() => onNavigate('faceless')}
          openFilm3D={() => onNavigate('film3d')}
        />
      </section>
    );
  }

  const dirty = Boolean(
    draft && snapshot && (draft.highlights !== snapshot.routes.highlights || draft.captions !== snapshot.routes.captions),
  );
  async function save() {
    if (!draft || !snapshot || !dirty || busy) return;
    setBusy(true);
    setNote('Saving…');
    try {
      const confirmed = await services.save(draft);
      setSnapshot({ ...snapshot, routes: confirmed });
      setDraft(confirmed);
      setNote('Saved for your next video import.');
    } catch {
      setNote('Not saved. Your previous settings are still active.');
    } finally {
      setBusy(false);
    }
  }
  const linkLabel = (value?: LinkState) =>
    value === 'linked'
      ? 'Linked on this PC'
      : value === 'attention'
        ? 'Check connection'
        : value === 'none'
          ? 'Not linked'
          : 'Not checked';
  return (
    <section className="ai-routes" aria-labelledby="ai-routes-title">
      <header>
        <span className="ai-kicker">AI Connections &amp; Studio settings · This computer</span>
        <h2 id="ai-routes-title">AI settings</h2>
        <p>
          Manage your own optional API keys (AI Director text planning and Higgsfield Premium Video) and choose how this local workspace handles highlights and speech. Free local Three.js 3D and on-device tools stay default.
        </p>
      </header>
      <CloudProvidersPanel
        openFaceless={() => onNavigate('faceless')}
        openVideoStudio={() => onNavigate('videogen')}
        openFilm3D={() => onNavigate('film3d')}
      />
      <div className="ai-grid" style={{ marginTop: 16 }}>
        <article>
          <SlidersHorizontal aria-hidden="true" />
          <h3>Find highlights &amp; titles</h3>
          <p>
            Choose the on-device engine that reads the transcript during a video import. AI Director keys write story titles and plans only; they do not automatically read imported footage.
          </p>
          <label>
            Clip provider
            <select
              disabled={!draft || busy}
              value={draft?.highlights || ''}
              onChange={(e) => {
                if (draft) setDraft({ ...draft, highlights: e.target.value as Routes['highlights'] });
                setNote('');
              }}
            >
              {!draft && <option value="">Not loaded</option>}
              <option value="rules">Built-in scoring · no model</option>
              <option value="ollama">Ollama · local model</option>
            </select>
          </label>
          <small>
            {draft?.highlights === 'ollama'
              ? 'Only verified on-device model weights qualify. If no model can run, CLIPEX falls back to built-in scoring.'
              : 'Uses timing and transcript cues without loading a language model.'}
          </small>
        </article>
        <article>
          <Captions aria-hidden="true" />
          <h3>Speech &amp; captions</h3>
          <p>For source videos that have audio but no supplied transcript.</p>
          <label>
            Speech provider
            <select
              disabled={!draft || busy}
              value={draft?.captions || ''}
              onChange={(e) => {
                if (draft) setDraft({ ...draft, captions: e.target.value as Routes['captions'] });
                setNote('');
              }}
            >
              {!draft && <option value="">Not loaded</option>}
              <option value="whisper">Faster-Whisper · on device</option>
              <option value="manual">Skip speech analysis · manual edit</option>
            </select>
          </label>
          <small>
            {draft?.captions === 'manual'
              ? 'Your original footage opens for manual editing. A transcript you supply can still be used to find highlights.'
              : caps?.faster_whisper?.available
                ? 'Speech runtime detected. First use may need model files; no audio is sent to a transcription service.'
                : 'Local speech runtime not confirmed. Model files must be installed before automatic transcription.'}
          </small>
        </article>
      </div>
      <div className="ai-actions">
        <button type="button" className="ai-primary" onClick={() => void save()} disabled={!dirty || busy}>
          Save preferences
        </button>
        <button type="button" disabled={busy || dirty} onClick={() => setRevision(revision + 1)}>
          Refresh status
        </button>
        <span role="status">{note || (dirty ? 'Unsaved changes' : 'Using saved preferences')}</span>
      </div>
      <div className="ai-grid">
        <article>
          <Image aria-hidden="true" />
          <h3>Pictures for faceless videos</h3>
          <p>
            {!picture
              ? 'Local picture setup has not been confirmed.'
              : picture.available
                ? 'The local SDXL-Turbo worker and model files were detected. A sample has not been rendered.'
                : 'SDXL-Turbo is not ready on this PC. Use your own artwork or finish local setup.'}
          </p>
          <button type="button" onClick={() => onNavigate('faceless')}>
            Open Faceless Studio
          </button>
        </article>
        <article>
          <Link2 aria-hidden="true" />
          <h3>Publish to TikTok and YouTube</h3>
          <p>Saved account status only. Checking this page does not contact either platform or publish a clip.</p>
          <dl>
            <div>
              <dt>YouTube</dt>
              <dd>{linkLabel(snapshot?.social.youtube)}</dd>
            </div>
            <div>
              <dt>TikTok</dt>
              <dd>{linkLabel(snapshot?.social.tiktok)}</dd>
            </div>
          </dl>
          <button type="button" onClick={() => onNavigate('socials')}>
            Manage connected accounts
          </button>
        </article>
      </div>
      <aside>
        <strong>On-device defaults &amp; explicit cloud consent</strong>
        <p>
          Local Three.js 3D films, editing, captions, narration, and exports remain free and default. AI Director keys send text prompts only. Premium Video (Higgsfield API) sends only the prompt (and a local reference image only when you explicitly approve Image-to-Video upload) after per-generation cost confirmation.
        </p>
      </aside>
    </section>
  );
}
