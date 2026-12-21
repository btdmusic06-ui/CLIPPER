'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Lock,
  Mail,
  Search,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import { API_ENDPOINTS, ARCHIVE_PREVIEW_CLIPS } from '../../lib/businessData';
import { FeatureVideo } from '../features/FeatureVideo';

function PipelineBand({
  inputText,
  engineText,
  exportText,
}: {
  inputText: string;
  engineText: string;
  exportText: string;
}) {
  return (
    <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8">
      <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Local pipeline breakdown</p>
      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase tracking-[0.14em] text-zinc-500 text-[10px]">01 · What goes in</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{inputText}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase tracking-[0.14em] text-cyan-300 text-[10px]">02 · What CLIPPER does</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{engineText}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase tracking-[0.14em] text-zinc-500 text-[10px]">03 · What you export</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{exportText}</p>
        </div>
      </div>
    </section>
  );
}

/* 1. /business/api */
const CODE_TABS = {
  cURL:
    'curl -X POST http://127.0.0.1:8000/projects \\\n  -H "Authorization: Bearer $CLIPPER_API_KEY" \\\n  -F "file=@./interview.mp4" \\\n  -F "query=product launch" \\\n  -F "auto_edit=true"',
  TypeScript:
    'const form = new FormData();\nform.append("file", fileBlob, "interview.mp4");\nform.append("query", "product launch");\nconst res = await fetch("http://127.0.0.1:8000/projects", {\n  method: "POST",\n  headers: { Authorization: `Bearer ${CLIPPER_API_KEY}` },\n  body: form,\n});\nconst project = await res.json();',
  Python:
    'import requests\nwith open("interview.mp4", "rb") as f:\n    r = requests.post(\n        "http://127.0.0.1:8000/projects",\n        files={"file": f},\n        data={"query": "product launch", "auto_edit": "true"},\n        headers={"Authorization": f"Bearer {CLIPPER_API_KEY}"},\n    )\nprint(r.json())',
  JSON:
    '{\n  "id": "proj_local_01",\n  "status": "ready",\n  "clips": [\n    { "index": 0, "start": 142.4, "end": 188.1, "score": 0.91 }\n  ],\n  "export_xml": "/projects/proj_local_01/clips/0/export-xml?ratio=9:16"\n}',
} as const;

export function BusinessApiView() {
  const [tab, setTab] = useState<keyof typeof CODE_TABS>('cURL');

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
              <Code2 className="w-3.5 h-3.5 text-cyan-300" />
              Developer API
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              Ready · Bearer Auth & Webhooks
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              API Keys &amp; Webhooks: Planned
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Scriptable FastAPI OpenAPI backend on port 8000
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            CLIPPER exposes ~35 local REST routes via FastAPI with interactive OpenAPI docs at <code className="text-zinc-200">http://127.0.0.1:8000/docs</code>. Authenticate with <code className="text-zinc-200">Authorization: Bearer &lt;key&gt;</code> via <code className="text-zinc-200">/api/keys</code>, register webhooks via <code className="text-zinc-200">/api/webhooks</code>, enforce <code className="text-zinc-200">X-RateLimit-*</code> + HTTP 429, or connect agents via <code className="text-zinc-200">clipper-mcp</code>.
          </p>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.solBroadcast} aspect="video" label="Live (Localhost)" specBadge="FastAPI · OpenAPI /docs" />
        </div>
      </section>

      {/* Interactive Request/Response Code Tabs */}
      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-300" />
            Local ingest &amp; export example
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CODE_TABS) as Array<keyof typeof CODE_TABS>).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={
                  'px-3 py-1 rounded-full text-xs font-mono border transition-colors ' +
                  (tab === k
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.03] text-zinc-300 border-white/10 hover:text-white')
                }
              >
                {k}
              </button>
            ))}
          </div>
        </div>
        <pre className="rounded-2xl border border-white/[0.13] bg-black p-5 text-xs font-mono text-cyan-300 overflow-x-auto leading-relaxed">
          {CODE_TABS[tab]}
        </pre>
      </section>

      {/* Live Localhost Endpoints Table */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-white">Live localhost endpoints</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {API_ENDPOINTS.map((ep) => (
            <div key={ep.path} className="rounded-2xl border border-white/[0.14] bg-[#09090b] p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="text-xs font-mono text-cyan-300">
                  {ep.method} {ep.path}
                </code>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                  {ep.status}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">{ep.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <PipelineBand
        inputText="Local file upload (up to 4 GiB default) or SSRF-guarded public URL via POST /projects."
        engineText="FastAPI orchestrates Faster-Whisper, vision.py OpenCV tracking, brandkit.py captions, and FFmpeg."
        exportText="Rendered MP4s, batch ZIPs, or FCPXML 1.9 timelines returned directly from 127.0.0.1:8000."
      />
    </div>
  );
}

/* 2. /business/catalog-search */
export function BusinessCatalogSearchView() {
  const [q, setQ] = useState('');
  const filtered = ARCHIVE_PREVIEW_CLIPS.filter(
    (c) =>
      !q.trim() ||
      c.title.toLowerCase().includes(q.toLowerCase()) ||
      c.topic.toLowerCase().includes(q.toLowerCase()) ||
      c.speaker.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-12">
      <section className="max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-300">
            <Search className="w-3.5 h-3.5" />
            Ready · SQLite FTS5 Catalog Search
          </span>
          <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-[11px] font-mono text-sky-300">
            GET /api/catalog/search: Ready
          </span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Local archive &amp; cross-project transcript search
        </h1>
        <p className="text-base text-zinc-400 leading-relaxed">
          Query transcripts and face metadata across every archived local project via GET /api/catalog/search?q=...&project_id=...&has_face=...&limit=... backed by SQLite FTS5.
        </p>
      </section>

      {/* Interactive Roadmap UI Preview */}
      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-violet-300">
              Live Endpoint: GET /api/catalog/search?q=...&has_face=...
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">Try filtering a local archive index</h2>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter: podcast, broadcast, agency, real estate..."
              className="w-full rounded-full border border-white/15 bg-black pl-10 pr-4 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((clip) => (
            <div key={clip.id} className="rounded-2xl border border-white/[0.13] bg-black p-4 space-y-3">
              <FeatureVideo media={clip.media} aspect="video" label="SQLite FTS5" specBadge={clip.specBadge} />
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span className="text-cyan-300">{clip.timecode}</span>
                <span>Speaker: {clip.speaker}</span>
              </div>
              <h3 className="text-sm font-semibold text-white">{clip.title}</h3>
            </div>
          ))}
        </div>
      </section>

      <PipelineBand
        inputText="Existing local CLIPPER SQLite projects and Faster-Whisper transcript JSON files."
        engineText="Live SQLite FTS5 cross-project index (GET /api/catalog/search) with project_id & has_face filters."
        exportText="Jump to timecode in Studio Editor or export matched spans to FCPXML 1.9."
      />
    </div>
  );
}

/* 3. /business/teams */
export function BusinessTeamsView() {
  const [viewMode, setViewMode] = useState<'ready' | 'planned'>('ready');

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
              <Users className="w-3.5 h-3.5 text-cyan-300" />
              Teams &amp; Agencies
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              Brand Kit &amp; FCPXML: Ready
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              Teams, RBAC & Audit Logs: Ready
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Repeatable client deliverables without cloud bottlenecks
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Agencies and studio editors use CLIPPER’s Brand Kit, immutable SQLite revisions, batch ZIP export, and FCPXML 1.9 handoff today — alongside live Team Workspaces (/api/teams), owner/admin/editor/viewer RBAC (/api/teams/{'{team_id}'}/members), and team audit logs (/api/teams/{'{team_id}'}/audit-logs).
          </p>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.solAgency} aspect="video" label="Agency Workflow" specBadge="Brand Kit · FCPXML 1.9" />
        </div>
      </section>

      {/* Interactive Ready vs Planned Switcher */}
      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-white">Honest capability split</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setViewMode('ready')}
              className={
                'px-4 py-1.5 rounded-full text-xs font-medium border ' +
                (viewMode === 'ready'
                  ? 'bg-emerald-400/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white')
              }
            >
              Ready today
            </button>
            <button
              type="button"
              onClick={() => setViewMode('planned')}
              className={
                'px-4 py-1.5 rounded-full text-xs font-medium border ' +
                (viewMode === 'planned'
                  ? 'bg-violet-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white')
              }
            >
              Planned items
            </button>
          </div>
        </div>

        {viewMode === 'ready' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            {[
              ['Brand Kit assets', 'Logo PNG watermarks, music beds with speech ducking, local B-roll cutaways, and intro bumpers via /api/brand-kit.'],
              ['Immutable SQLite revisions', 'Every render saves a new revision in GET /projects/{id}/revisions so editors never overwrite prior client cuts.'],
              ['Batch ZIP & 4K MP4 export', 'Export entire batches of vertical/square/landscape clips at once via POST /projects/{id}/export-zip.'],
              ['FCPXML 1.9 NLE handoff', 'Deliver structured single-clip or 20-segment timelines directly to Final Cut Pro and DaVinci Resolve.'],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-2xl border border-emerald-400/20 bg-black p-5">
                <p className="font-semibold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> {title}
                </p>
                <p className="mt-2 text-xs text-zinc-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            {[
              ['Teams & RBAC (/api/teams)', 'Live: GET/POST /api/teams and GET/POST/DELETE /api/teams/{team_id}/members with owner, admin, editor, and viewer roles.'],
              ['Team Audit Logs', 'Live: GET /api/teams/{team_id}/audit-logs records member changes, project actions, and exports locally in SQLite.'],
              ['External IdP SSO / SAML (Planned)', 'Enterprise SAML/OIDC single sign-on with external identity providers remains on the roadmap.'],
              ['Shared quotas & approval queues', 'Internal review sign-off workflow before handing off final renders.'],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-2xl border border-amber-400/20 bg-black p-5">
                <p className="font-semibold text-white">{title}</p>
                <p className="mt-2 text-xs text-zinc-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <PipelineBand
        inputText="Client raw masters (MP4/MOV/MKV) + Brand Kit logo, music bed, and local B-roll assets."
        engineText="20-segment Studio Editor assembly, OpenCV active-speaker crop, and libass caption burn-in."
        exportText="Batch ZIP archive of MP4s + FCPXML 1.9 timeline ready for DaVinci Resolve or Final Cut Pro."
      />
    </div>
  );
}

/* 4. /business/security */
export function BusinessSecurityView() {
  return (
    <div className="space-y-12">
      <section className="max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            Security &amp; Local Control · Live Architecture
          </span>
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-mono text-violet-300">
            RBAC &amp; Audit Logs: Ready · External IdP SSO/SAML: Planned
          </span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Your footage never leaves your hardware
        </h1>
        <p className="text-base text-zinc-400 leading-relaxed">
          CLIPPER is built local-first by design: transcription, vision tracking, caption burn-in, and FCPXML generation all execute on your own machine with zero cloud uploads and zero third-party model training on your media.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {[
          { title: '100% Local Execution', tag: 'Live', body: 'FastAPI, Faster-Whisper, OpenCV, and FFmpeg run locally on 127.0.0.1:8000 — raw masters stay on your disk or LAN storage.' },
          { title: 'Zero Cloud Media Uploads', tag: 'Live', body: 'Unreleased interviews, embargoes, and client raw cuts are never uploaded to third-party SaaS buckets or external inference APIs.' },
          { title: 'Zero Third-Party Model Training', tag: 'Live', body: 'Because your videos and transcripts stay on your machine, nothing is ever used to train external AI models.' },
          { title: 'SSRF-Guarded URL Import', tag: 'Live', body: 'ingestion.py restricts yt-dlp imports to public HTTP/HTTPS hosts and blocks loopback and private network IP ranges.' },
          { title: 'Hashed Local Sessions', tag: 'Live', body: 'Local session tokens are SHA-256 hashed in SQLite with same-origin checks protecting state-changing routes.' },
          { title: 'RBAC & Team Audit Logs', tag: 'Live', body: 'Owner/admin/editor/viewer role management (/api/teams/{id}/members) and local SQLite audit logs (/api/teams/{id}/audit-logs) are live.' },
          { title: 'External IdP SSO / SAML', tag: 'Planned', body: 'Enterprise SAML/OIDC single sign-on against external identity providers remains on the roadmap.' },
        ].map((item) => (
          <div key={item.title} className="rounded-2xl border border-white/[0.14] bg-[#09090b] p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Lock className="w-4 h-4 text-cyan-300" />
              <span
                className={
                  'rounded-full px-2 py-0.5 text-[10px] font-mono uppercase border ' +
                  (item.tag === 'Live'
                    ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                    : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                }
              >
                {item.tag}
              </span>
            </div>
            <h2 className="text-base font-semibold text-white">{item.title}</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">{item.body}</p>
          </div>
        ))}
      </div>

      <PipelineBand
        inputText="Private local masters on workstation SSD/NAS (no cloud storage bucket required)."
        engineText="Isolated local Python + FFmpeg processes with SSRF guard and SHA-256 SQLite sessions."
        exportText="Local MP4s, ZIPs, and FCPXML 1.9 timelines stored strictly under your own directory permissions."
      />
    </div>
  );
}

/* 5. /business/contact */
export function BusinessContactView() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [teamSize, setTeamSize] = useState('2–10 editors');
  const [workflow, setWorkflow] = useState('Agency / Client Deliverables');
  const [stack, setStack] = useState('DaVinci Resolve + NVIDIA GPU');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [brief, setBrief] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !email.includes('@')) {
      setError('Please enter your name and a valid work email address.');
      return;
    }
    setError('');
    const text = [
      'CLIPPER Architecture Review Brief',
      '---------------------------------',
      'Name: ' + name.trim(),
      'Work Email: ' + email.trim(),
      'Team Size: ' + teamSize,
      'Primary Workflow: ' + workflow,
      'Hardware / NLE Stack: ' + stack,
      'Notes: ' + (notes.trim() || 'None provided'),
    ].join('\n');
    setBrief(text);
    setCopied(false);
  }

  async function copyBrief() {
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      {/* Left Column: Honest Deployment Readiness Checklist */}
      <div className="lg:col-span-5 space-y-6">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
          <Mail className="w-3.5 h-3.5 text-cyan-300" />
          Contact Sales &amp; Architecture
        </span>
        <h1 className="text-4xl font-bold tracking-tight text-white">
          Plan your local CLIPPER deployment
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          Build a structured Architecture Review Brief covering your workstation hardware, NLE handoff format, and API requirements.
        </p>

        <div className="rounded-2xl border border-white/[0.14] bg-[#09090b] p-5 space-y-3">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">
            Local-deployment readiness checklist
          </p>
          <ul className="space-y-2.5 text-xs text-zinc-300">
            {[
              'GPU / FFmpeg: NVIDIA CUDA/NVENC (optional) or CPU libx264 + FFmpeg compiled with libass',
              'Expected volume: Default upload limit is 4 GiB (adjustable via CLIPPER_MAX_UPLOAD_MB)',
              'NLE export format: FCPXML 1.9 is live for Final Cut Pro & DaVinci Resolve',
              'API & Teams: Bearer API keys (/api/keys), webhooks, Teams/RBAC & audit logs are live; external SSO/SAML is planned',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <Link href="/resources/help-center" className="text-cyan-300 hover:underline inline-flex items-center gap-1">
            Read Help Center docs <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href="/business/security" className="text-zinc-300 hover:text-white inline-flex items-center gap-1">
            Security &amp; local control <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Right Column: Validated Form + Local Brief Generator */}
      <div className="lg:col-span-7 rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-300">Name *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
              />
            </label>
            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-300">Work Email *</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@studio.example"
                className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-300">Team Size</span>
              <select
                value={teamSize}
                onChange={(e) => setTeamSize(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400/60"
              >
                <option>Solo creator / 1 editor</option>
                <option>2–10 editors</option>
                <option>11–50 media team</option>
                <option>50+ broadcast / enterprise</option>
              </select>
            </label>
            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-300">Primary Workflow</span>
              <select
                value={workflow}
                onChange={(e) => setWorkflow(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400/60"
              >
                <option>Agency / Client Deliverables</option>
                <option>Podcast &amp; Broadcast Clipping</option>
                <option>Developer REST API Automation</option>
                <option>Local Archive &amp; Catalog Search</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="text-zinc-300">Hardware / NLE Stack</span>
            <input
              type="text"
              value={stack}
              onChange={(e) => setStack(e.target.value)}
              placeholder="e.g. DaVinci Resolve, Final Cut Pro, RTX 4090 / Apple Silicon"
              className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="text-zinc-300">Notes</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Monthly source hours, local NAS setup, or roadmap questions..."
              className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
            />
          </label>

          {error ? <p className="text-xs text-rose-400">{error}</p> : null}

          <button
            type="submit"
            className="w-full rounded-full bg-white text-black py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
          >
            Generate Architecture Review Brief
          </button>
        </form>

        {brief ? (
          <div className="mt-6 rounded-2xl border border-cyan-400/30 bg-black p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-cyan-300">
                Local Architecture Review Brief ready
              </p>
              <button
                type="button"
                onClick={copyBrief}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs text-white hover:bg-white/10"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Brief'}
              </button>
            </div>
            <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap">{brief}</pre>
            <p className="text-[11px] text-zinc-400 border-t border-white/[0.13] pt-3">
              Notice: This static web app generated your brief locally in your browser — no external email or server request was sent. Copy the brief above to share with your team or architecture contact.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
