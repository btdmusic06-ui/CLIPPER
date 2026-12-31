import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  cloudAiApi,
  estimateHiggsfieldCostLocal,
  HOSTED_BYOK_BLOCKED_MESSAGE,
  type CloudStatus,
  type CloudVideoJob,
  type HiggsfieldModel,
} from '../lib/cloudAi';

export function PremiumVideoPanel({
  offline,
  nativeCloud,
  initialPrompt = '',
  onOpenAiSettings,
  onOpenInEditor,
  onNotify,
  services = cloudAiApi,
}: {
  offline: boolean;
  nativeCloud: boolean;
  initialPrompt?: string;
  onOpenAiSettings?: () => void;
  onOpenInEditor: (projectId: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  services?: typeof cloudAiApi;
}) {
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [loading, setLoading] = useState(nativeCloud && !offline);
  const [jobs, setJobs] = useState<CloudVideoJob[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [prompt, setPrompt] = useState(initialPrompt.trim());
  const [duration, setDuration] = useState<number>(5);
  const [resolution, setResolution] = useState<string>('720p');
  const [aspectRatio, setAspectRatio] = useState<string>('9:16');
  const [costCap, setCostCap] = useState<string>('1.00');
  const [consentChecked, setConsentChecked] = useState(false);
  const [mediaConsentChecked, setMediaConsentChecked] = useState(false);
  const [refImage, setRefImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refreshRequired, setRefreshRequired] = useState(false);
  const loadVersion = useRef(0);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    const version = ++loadVersion.current;
    if (!nativeCloud || offline) {
      setLoading(false);
      return;
    }
    try {
      const [cloudStatus, list] = await Promise.all([services.status(), services.listVideoJobs()]);
      if (version !== loadVersion.current) return;
      setRefreshRequired(false);
      setError('');
      setStatus(cloudStatus);
      setJobs(list.jobs || []);
      const models = cloudStatus.video?.models || [];
      if (models.length && !selectedModelId) {
        const first = models[0]!;
        setSelectedModelId(first.id);
        setDuration(first.default_duration);
        setResolution(first.default_resolution);
        setAspectRatio(first.default_aspect_ratio);
        const est = estimateHiggsfieldCostLocal(first, first.default_duration, first.default_resolution);
        setCostCap(Math.max(0.5, Math.ceil(est * 2) / 2).toFixed(2));
      }
    } catch {
      if (version !== loadVersion.current) return;
      setError('Could not load Premium Video settings. Check the local Windows engine.');
    } finally {
      setLoading(false);
    }
  }, [nativeCloud, offline, selectedModelId, services]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll active Higgsfield jobs safely.
  useEffect(() => {
    if (!nativeCloud || offline) return undefined;
    const activeIds = jobs.filter((j) => j.status === 'queued' || j.status === 'in_progress').map((j) => j.id);
    if (!activeIds.length) return undefined;
    let alive = true;
    const timer = window.setInterval(() => {
      void Promise.all(activeIds.map((id) => services.getVideoJob(id).catch(() => null))).then((updated) => {
        if (!alive) return;
        const map = new Map(updated.filter((j): j is CloudVideoJob => Boolean(j)).map((j) => [j.id, j]));
        if (map.size) {
          setJobs((prev) => prev.map((item) => map.get(item.id) || item));
        }
      });
    }, 2500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [jobs, nativeCloud, offline, services]);

  const videoStatus = status?.video;
  const models: HiggsfieldModel[] = videoStatus?.models || [];
  const activeModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0] || null,
    [models, selectedModelId],
  );

  const estimatedCost = useMemo(
    () => (activeModel ? estimateHiggsfieldCostLocal(activeModel, duration, resolution) : 0),
    [activeModel, duration, resolution],
  );
  const parsedCap = Number(costCap);
  const capValid = Number.isFinite(parsedCap) && parsedCap > 0 && parsedCap <= (videoStatus?.max_cost_cap_usd ?? 25);
  const capCoversEstimate = capValid && estimatedCost <= parsedCap + 1e-9;

  const selectModel = (modelId: string) => {
    const next = models.find((m) => m.id === modelId);
    if (!next) return;
    setSelectedModelId(next.id);
    const nextDur = next.durations.includes(duration) ? duration : next.default_duration;
    const nextRes = next.resolutions.includes(resolution) ? resolution : next.default_resolution;
    const nextAspect = next.aspect_ratios.includes(aspectRatio) ? aspectRatio : next.default_aspect_ratio;
    setDuration(nextDur);
    setResolution(nextRes);
    setAspectRatio(nextAspect);
    const est = estimateHiggsfieldCostLocal(next, nextDur, nextRes);
    setCostCap(Math.max(0.5, Math.ceil(est * 2) / 2).toFixed(2));
    setConsentChecked(false);
    setMediaConsentChecked(false);
    if (!next.requires_media_upload) {
      setRefImage(null);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
    setError('');
  };

  if (!nativeCloud) {
    return (
      <section className="rounded-2xl border border-amber-400/30 bg-layer-1 p-6 space-y-3" aria-labelledby="hosted-video-blocked">
        <div className="flex items-center gap-2 text-amber-300">
          <Lock className="h-5 w-5" />
          <h3 id="hosted-video-blocked" className="text-base font-semibold text-white">
            Premium Video (Higgsfield BYOK) is blocked in Hosted Studio
          </h3>
        </div>
        <p className="text-sm text-zinc-300">{HOSTED_BYOK_BLOCKED_MESSAGE}</p>
        <p className="text-xs text-zinc-400">
          No API keys are accepted or persisted in the browser. Use CLIPEX Windows Desktop for OS-encrypted per-account Higgsfield API keys, or switch to Local AI Video / Free Local 3D Films.
        </p>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-layer-1 p-6 text-sm text-zinc-300">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading Premium Video (Higgsfield) status…
      </div>
    );
  }

  const setup = videoStatus?.configured === false ? (
    <section className="lg:col-span-6 rounded-2xl border border-white/10 bg-layer-1 p-6 space-y-4">
      <div className="flex items-start gap-3">
        <KeyRound className="h-5 w-5 text-orange-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-white">Connect your own Higgsfield API key</h3>
          <p className="text-sm text-zinc-400">
            Premium Video runs strictly on your own Higgsfield developer API key and prepaid API balance (<code>api.higgsfield.ai</code>). CLIPEX never uses an owner key or triggers paid rendering automatically.
          </p>
        </div>
      </div>
      {onOpenAiSettings ? (
        <button
          type="button"
          onClick={onOpenAiSettings}
          className="inline-flex items-center gap-2 rounded-xl bg-orange-400 px-4 py-2 text-sm font-semibold text-black hover:brightness-110"
        >
          <KeyRound className="h-4 w-4" /> Open AI Connections (Add Higgsfield Key)
        </button>
      ) : null}
    </section>
  ) : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!status || !activeModel || submitting || refreshRequired || offline) return;
    setError('');
    if (prompt.trim().length < 4) {
      setError('Enter a video prompt (at least 4 characters).');
      return;
    }
    if (!capCoversEstimate) {
      setError(`Set a cost cap at or above the estimated $${estimatedCost.toFixed(2)} USD.`);
      return;
    }
    if (!consentChecked) {
      setError('Check the per-generation confirmation box before sending a paid request.');
      return;
    }
    if (activeModel.requires_media_upload) {
      if (!refImage) {
        setError('Choose a PNG, JPEG, or WebP reference image for Image to Video.');
        return;
      }
      if (!mediaConsentChecked) {
        setError('Confirm media upload consent before uploading your reference image to Higgsfield.');
        return;
      }
    }

    ++loadVersion.current;
    setSubmitting(true);
    try {
      const created = await services.createVideoJob({
        owner_scope: status.owner_scope,
        model_id: activeModel.id,
        prompt: prompt.trim(),
        duration_s: duration,
        resolution,
        aspect_ratio: aspectRatio,
        consent: true,
        max_estimated_cost_usd: parsedCap,
        media_upload_consent: activeModel.requires_media_upload ? true : false,
        reference_image: activeModel.requires_media_upload ? refImage : null,
      });
      setJobs((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      onNotify(`Submitted ${activeModel.label} to Higgsfield (${created.status}).`, 'success');
    } catch (err) {
      setRefreshRequired(true);
      await loadAll();
      const reason = err instanceof Error ? err.message : 'No confirmation received.';
      setError(reason + ' Check the job history before confirming another paid request.');
    } finally {
      setConsentChecked(false);
      setMediaConsentChecked(false);
      setSubmitting(false);
    }
  }

  async function handleCancel(jobId: string) {
    if (!status || cancelingId) return;
    setCancelingId(jobId);
    try {
      const next = await services.cancelVideoJob(jobId, status.owner_scope);
      setJobs((prev) => prev.map((j) => (j.id === jobId ? next : j)));
      onNotify('Cancellation sent to Higgsfield.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not cancel job.', 'error');
    } finally {
      setCancelingId(null);
    }
  }

  async function handleOpenInEditor(jobId: string) {
    if (!status || openingId) return;
    setOpeningId(jobId);
    try {
      const res = await services.openVideoInEditor(jobId, status.owner_scope);
      onNotify('Imported Premium Video clip into CLIPEX Editor.', 'success');
      onOpenInEditor(res.project_id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not import clip into Editor.', 'error');
    } finally {
      setOpeningId(null);
    }
  }

  async function handleDelete(jobId: string) {
    if (!status) return;
    try {
      await services.deleteVideoJob(jobId, status.owner_scope);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete job.', 'error');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {error ? (
        <p role="alert" className="lg:col-span-12 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </p>
      ) : null}

      {refreshRequired && !submitting ? (
        <p role="alert" className="lg:col-span-12 text-sm text-amber-300">
          The request may have been accepted. Refresh jobs successfully before trying again.
        </p>
      ) : null}
      {videoStatus?.configured ? <form
        onSubmit={(e) => void handleSubmit(e)}
        className="lg:col-span-6 space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-300">
              Premium Video · Customer API Key ({videoStatus.masked_key})
            </p>
            <h3 className="text-base font-semibold text-white">Higgsfield API ({videoStatus.host})</h3>
          </div>
          {onOpenAiSettings ? (
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="rounded-lg border border-white/10 bg-layer-2 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/25"
            >
              Manage key
            </button>
          ) : null}
        </div>

        <label className="block text-xs text-zinc-300">
          Documented Higgsfield model
          <select
            value={activeModel?.id || ''}
            onChange={(e) => selectModel(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-layer-2 px-3 py-2 text-xs text-white"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.id})
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs text-zinc-300">
          Scene prompt
          <textarea
            rows={4}
            maxLength={1500}
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              setConsentChecked(false);
            }}
            placeholder="Describe the shot, subject motion, camera angle, and lighting…"
            className="mt-1 w-full rounded-xl border border-white/10 bg-layer-2 p-3 text-sm text-white placeholder:text-zinc-500"
          />
        </label>

        {activeModel ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs text-zinc-300">
              Duration
              <select
                value={duration}
                onChange={(e) => {
                  setDuration(Number(e.target.value));
                  setConsentChecked(false);
                }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white"
              >
                {activeModel.durations.map((d) => (
                  <option key={d} value={d}>
                    {d}s
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-zinc-300">
              Resolution
              <select
                value={resolution}
                onChange={(e) => {
                  setResolution(e.target.value);
                  setConsentChecked(false);
                }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white"
              >
                {activeModel.resolutions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-zinc-300">
              Aspect ratio
              <select
                value={aspectRatio}
                onChange={(e) => {
                  setAspectRatio(e.target.value);
                  setConsentChecked(false);
                }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white"
              >
                {activeModel.aspect_ratios.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}

        {activeModel?.requires_media_upload ? (
          <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 space-y-2">
            <label className="block text-xs font-medium text-amber-100">
              Reference image (PNG, JPEG, or WebP · max 10 MB)
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-layer-2 px-3 py-1.5 text-xs text-white"
                >
                  <Upload className="h-3.5 w-3.5" /> {refImage ? refImage.name : 'Choose image'}
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    setRefImage(e.target.files?.[0] || null);
                    setMediaConsentChecked(false);
                    setConsentChecked(false);
                  }}
                />
              </div>
            </label>
            <label className="flex items-start gap-2 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={mediaConsentChecked}
                onChange={(e) => setMediaConsentChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I explicitly consent to uploading this local reference image to Higgsfield (<code>api.higgsfield.ai</code>) for this single generation.
              </span>
            </label>
          </div>
        ) : null}

        {activeModel ? (
          <div className="rounded-xl border border-white/10 bg-black/35 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-400">Estimated provider cost</span>
              <strong className="text-base font-semibold text-orange-300">~${estimatedCost.toFixed(2)} USD</strong>
            </div>
            <p className="text-[11px] text-zinc-400">
              {activeModel.pricing_source}. Billed directly to your Higgsfield prepaid API balance; actual provider charge may vary with promotional rates.
            </p>
            <label className="block text-xs text-zinc-300">
              Per-generation cost cap (USD, max ${videoStatus.max_cost_cap_usd.toFixed(2)})
              <input
                type="number"
                step="0.05"
                min="0.05"
                max={videoStatus.max_cost_cap_usd}
                value={costCap}
                onChange={(e) => {
                  setCostCap(e.target.value);
                  setConsentChecked(false);
                }}
                className="mt-1 w-36 rounded-lg border border-white/10 bg-layer-2 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            {!capCoversEstimate ? (
              <p className="text-rose-300">
                Estimated cost (${estimatedCost.toFixed(2)}) exceeds your cost cap. Increase cap or shorten duration/resolution.
              </p>
            ) : null}
            <label className="flex items-start gap-2 text-xs text-zinc-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm sending 1 request to <strong>{activeModel.label}</strong> ({duration}s · {resolution} · {aspectRatio}) on <code>{videoStatus.host}</code> using my saved Higgsfield API key, capped at ${capValid ? parsedCap.toFixed(2) : '0.00'} USD.
              </span>
            </label>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={
            submitting || refreshRequired || offline ||
            !activeModel ||
            !consentChecked ||
            !capCoversEstimate ||
            prompt.trim().length < 4 ||
            (activeModel.requires_media_upload && (!refImage || !mediaConsentChecked))
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
          {submitting ? 'Submitting to Higgsfield…' : `Confirm & Generate (~$${estimatedCost.toFixed(2)} USD)`}
        </button>

        <p className="flex items-start gap-2 text-[11px] text-zinc-400">
          <ShieldCheck className="h-4 w-4 shrink-0 text-orange-300" />
          No automatic retries or background generation. Your API key stays encrypted in the local Windows vault and is never logged or exposed to the renderer.
        </p>
      </form> : setup}

      {/* Right: Jobs & Editor Handoff */}
      <section className="lg:col-span-6 space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">Premium Video Jobs</h3>
          <button
            type="button"
            disabled={offline || submitting}
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-layer-2 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/25"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {!jobs.length ? (
          <p className="rounded-xl border border-white/[0.06] bg-black/25 p-5 text-xs text-zinc-400">
            No Premium Video jobs yet. Confirmed Higgsfield generations appear here with live status, cancellation, preview, and one-click Editor import.
          </p>
        ) : (
          <ul className="space-y-3">
            {jobs.map((job) => {
              const active = job.status === 'queued' || job.status === 'in_progress';
              return (
                <li key={job.id} className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">{job.model_label}</p>
                      <p className="text-[11px] text-zinc-400">
                        {job.duration_s}s · {job.resolution} · {job.aspect_ratio} · est. ${job.estimated_cost_usd.toFixed(2)} (cap ${job.cost_cap_usd.toFixed(2)})
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase ${
                        job.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                          : active
                            ? 'bg-orange-400/15 text-orange-200 border border-orange-400/30'
                            : 'bg-rose-500/15 text-rose-200 border border-rose-400/30'
                      }`}
                    >
                      {active ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                      {job.status === 'completed' ? <CheckCircle2 className="h-3 w-3" /> : null}
                      {job.status}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-300 line-clamp-2">{job.prompt}</p>
                  {job.error ? <p className="text-xs text-rose-300">{job.error}</p> : null}

                  {job.status === 'completed' && job.has_media ? (
                    <video
                      controls
                      preload="metadata"
                      src={services.videoMediaUrl(job.id)}
                      className="max-h-64 w-full rounded-lg bg-black"
                    />
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    {active ? (
                      <button
                        type="button"
                        disabled={cancelingId === job.id}
                        onClick={() => void handleCancel(job.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Square className="h-3 w-3" /> {cancelingId === job.id ? 'Canceling…' : 'Cancel'}
                      </button>
                    ) : null}
                    {job.status === 'completed' && job.has_media ? (
                      <button
                        type="button"
                        disabled={openingId === job.id}
                        onClick={() => void handleOpenInEditor(job.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-orange-400 px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110 disabled:opacity-50"
                      >
                        {openingId === job.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
                        {openingId === job.id ? 'Importing…' : 'Open in Editor'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleDelete(job.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/10 bg-layer-2 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-white/25"
                      aria-label="Delete job"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
