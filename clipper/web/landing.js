'use strict';

(() => {
  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const PENDING_KEY = 'clipper_pending_import';
  const state = {
    capabilities: null,
    account: null,
    projects: [],
    mode: 'clip',
    preset: 'talking-head',
    targetLength: 'auto',
    activePollId: null,
    submitting: false,
  };

  const urlInput = document.getElementById('studioUrlInput');
  const fileInput = document.getElementById('landingFileInput');
  const uploadBtn = document.getElementById('landingUploadBtn');
  const getClipsBtn = document.getElementById('getClipsBtn');
  const noticeBox = document.getElementById('landingNotice');
  const processingBox = document.getElementById('studioProcessing');
  const processingBar = document.getElementById('processingBar');
  const processingPct = document.getElementById('processingPct');
  const processingStatus = document.getElementById('processingStatus');
  const recentProjects = document.getElementById('recentProjectsList');
  const recentLibraryLabel = document.getElementById('recentLibraryLabel');

  const showNotice = (text, tone = 'info', linkHref = '', linkLabel = '') => {
    if (!noticeBox) return;
    if (!text) {
      noticeBox.classList.add('hidden');
      noticeBox.innerHTML = '';
      return;
    }
    const borderClass =
      tone === 'error'
        ? 'border-amber-400/60 text-amber-300'
        : tone === 'ok'
          ? 'border-emerald-500/30 text-emerald-400'
          : 'border-white/[0.12] text-silver';
    noticeBox.className = `rounded-xl bg-surface border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${borderClass}`;
    const linkHtml = linkHref
      ? `<a href="${escapeHtml(linkHref)}" class="shrink-0 font-semibold text-crisp underline hover:text-white">${escapeHtml(linkLabel || 'Open Studio →')}</a>`
      : '';
    noticeBox.innerHTML = `<span>${escapeHtml(text)}</span>${linkHtml}`;
  };

  const extractError = async (resp) => {
    try {
      const data = await resp.json();
      if (typeof data.detail === 'string') return data.detail;
      if (Array.isArray(data.detail)) {
        return data.detail.map((d) => (d && d.msg ? d.msg : 'Invalid request')).join('; ');
      }
    } catch (_) {
      // ignore parse failure
    }
    return `Request failed (${resp.status})`;
  };

  // 1. Live /api/capabilities reflection
  const applyCapabilities = (caps) => {
    state.capabilities = caps;
    const engineText = document.getElementById('capEngineText');
    const engineDot = document.getElementById('capEngineDot');
    const asrPill = document.getElementById('capAsrPill');
    const outPill = document.getElementById('capOutPill');
    const heroLine = document.getElementById('heroCapabilitiesLine');
    const cardHw = document.getElementById('capCardHardware');
    const cardEnc = document.getElementById('capCardEncoder');
    const cardSpeed = document.getElementById('capCardSpeed');
    const cardBar = document.getElementById('capCardBar');

    const hasNvenc = !!(caps && caps.nvenc && caps.nvenc.available);
    const hasCuda = !!(caps && caps.cuda && caps.cuda.available);
    const gpuName = caps && caps.cuda && caps.cuda.gpu_name ? caps.cuda.gpu_name : null;
    const hasWhisper = !!(caps && caps.faster_whisper && caps.faster_whisper.available);
    const whisperDev = caps && caps.faster_whisper ? caps.faster_whisper.default_device : null;
    const has4k = !!(caps && caps.features && Array.isArray(caps.features.resolutions) && caps.features.resolutions.includes('4k'));

    if (engineText) {
      engineText.textContent = hasNvenc ? 'GPU · NVENC' : 'CPU · LIBX264';
    }
    if (engineDot) {
      engineDot.className = hasNvenc ? 'w-1.5 h-1.5 rounded-full bg-emerald-400' : 'w-1.5 h-1.5 rounded-full bg-amber-400';
    }
    if (asrPill && !state.account) {
      if (hasWhisper) {
        asrPill.textContent = whisperDev === 'cuda' ? 'WHISPER CUDA' : 'WHISPER CPU';
      } else {
        asrPill.textContent = 'MANUAL TRANSCRIPT';
      }
    }
    if (outPill) {
      outPill.textContent = has4k ? '4K OUT' : '1080P OUT';
    }
    if (heroLine) {
      const parts = [
        gpuName ? `${gpuName}` : hasNvenc ? 'NVENC GPU' : 'Local CPU Engine',
        hasNvenc ? 'h264_nvenc' : 'libx264',
        hasWhisper ? `Faster-Whisper (${whisperDev || 'local'})` : 'Local captions',
        'Up to 4K exports',
      ];
      heroLine.textContent = parts.join(' · ');
    }
    if (cardHw) {
      cardHw.textContent = gpuName || (hasCuda ? 'CUDA GPU' : 'CPU Mode');
    }
    if (cardEnc) {
      cardEnc.textContent = hasNvenc ? 'Hardware h264_nvenc' : 'CPU libx264 Fallback';
    }
    if (cardSpeed) {
      cardSpeed.textContent = hasNvenc ? 'Verified' : 'Ready';
    }
    if (cardBar) {
      cardBar.style.width = hasNvenc ? '100%' : '50%';
    }
  };

  const loadCapabilities = async () => {
    try {
      const resp = await fetch('/api/capabilities', { credentials: 'include' });
      if (!resp.ok) return;
      const caps = await resp.json();
      applyCapabilities(caps);
    } catch (_) {
      const engineText = document.getElementById('capEngineText');
      if (engineText) engineText.textContent = 'API OFFLINE';
    }
  };

  // 2. Real session + Recent Projects loader
  const statusBadgeHtml = (status) => {
    if (status === 'complete') {
      return '<span class="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono text-[10px] font-semibold">Ready</span>';
    }
    if (status === 'failed' || status === 'needs_source') {
      return '<span class="shrink-0 px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-300 font-mono text-[10px] font-semibold">Failed</span>';
    }
    return `<span class="shrink-0 px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300 font-mono text-[10px] font-semibold">${escapeHtml(String(status || 'queued').toUpperCase())}</span>`;
  };

  const renderRecentProjects = () => {
    if (!recentProjects) return;
    const asrPill = document.getElementById('capAsrPill');
    if (state.account) {
      if (recentLibraryLabel) {
        recentLibraryLabel.textContent = `${state.account.email} · ${state.account.remaining} min left`;
      }
      if (asrPill && Number.isFinite(state.account.remaining)) {
        asrPill.textContent = `${state.account.remaining} MIN`;
      }
    } else if (recentLibraryLabel) {
      recentLibraryLabel.innerHTML = '<a href="/studio" class="text-silver hover:text-crisp transition">Sign in via Studio →</a>';
    }

    if (!state.account) {
      recentProjects.className = 'rounded-xl border border-dashed border-white/[0.1] bg-surface/50 p-5 text-center text-xs text-zinc-500 space-y-2';
      recentProjects.innerHTML =
        '<div>Sign in to CLIPPER Studio to upload videos, import public URLs, and view your local projects.</div>' +
        '<div><a href="/studio" class="inline-flex items-center gap-1 text-crisp font-semibold hover:underline">Open Studio &amp; sign in →</a></div>';
      return;
    }

    if (!state.projects.length) {
      recentProjects.className = 'rounded-xl border border-dashed border-white/[0.1] bg-surface/50 p-5 text-center text-xs text-zinc-500';
      recentProjects.textContent = 'No projects yet. Click Upload or paste a direct downloadable video-file URL above to start real local processing.';
      return;
    }

    recentProjects.className = 'space-y-2';
    recentProjects.innerHTML = state.projects
      .slice(0, 5)
      .map((p) => {
        const shortId = p.id.slice(0, 8);
        const clipMeta =
          p.status === 'complete' && Number.isFinite(p.clip_count)
            ? `${p.clip_count} clip${p.clip_count === 1 ? '' : 's'} ready`
            : (p.status === 'failed' || p.status === 'needs_source')
              ? p.error || 'Processing failed'
              : `Status: ${p.status}`;
        const encMeta = state.capabilities && state.capabilities.nvenc && state.capabilities.nvenc.available ? 'NVENC' : 'CPU';
        const href = `/studio?project=${encodeURIComponent(p.id)}`;
        return `
          <a href="${href}" class="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface hover:bg-elevated border border-white/[0.08] hover:border-white/25 text-left transition">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-crisp truncate">Project ${escapeHtml(shortId)}</div>
              <div class="text-[10px] font-mono text-zinc-500 mt-0.5 truncate">${escapeHtml(clipMeta)} · Local ${escapeHtml(encMeta)}</div>
            </div>
            ${statusBadgeHtml(p.status)}
          </a>
        `;
      })
      .join('');
  };

  const loadProjects = async () => {
    if (!state.account) {
      state.projects = [];
      renderRecentProjects();
      return;
    }
    try {
      const resp = await fetch('/projects', { credentials: 'include' });
      if (resp.status === 401) {
        state.account = null;
        state.projects = [];
        renderRecentProjects();
        return;
      }
      if (!resp.ok) return;
      const list = await resp.json();
      const enriched = Array.isArray(list) ? list : [];
      await Promise.all(
        enriched.slice(0, 5).map(async (item) => {
          if (item.status !== 'complete') return;
          try {
            const detailResp = await fetch(`/projects/${encodeURIComponent(item.id)}`, { credentials: 'include' });
            if (detailResp.ok) {
              const detail = await detailResp.json();
              if (detail && detail.meta && Number.isFinite(detail.meta.clip_count)) {
                item.clip_count = detail.meta.clip_count;
              }
            }
          } catch (_) {
            // optional detail enrichment
          }
        })
      );
      state.projects = enriched;
      renderRecentProjects();
    } catch (_) {
      // keep existing UI if offline
    }
  };

  const loadSession = async () => {
    try {
      const resp = await fetch('/auth/session', { credentials: 'include' });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.authenticated && data.account) {
          state.account = data.account;
          await loadProjects();
          return;
        }
      }
      state.account = null;
      state.projects = [];
      renderRecentProjects();
    } catch (_) {
      state.account = null;
      renderRecentProjects();
    }
  };

  // 3. Mode Toggle Pills & Preset Chips
  const modeBtns = document.querySelectorAll('.studio-mode-btn');
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode || 'clip';
      if (state.mode === 'auto-edit' && state.targetLength === 'auto') {
        state.targetLength = 'short';
      } else if (state.mode === 'clip' && state.preset === 'talking-head') {
        state.targetLength = 'auto';
      }
      modeBtns.forEach((b) => {
        b.className = 'studio-mode-btn px-4 py-1.5 rounded-lg text-xs font-medium text-silver hover:text-crisp transition';
        b.setAttribute('aria-pressed', 'false');
      });
      btn.className = 'studio-mode-btn px-4 py-1.5 rounded-lg text-xs font-semibold bg-white text-obsidian transition';
      btn.setAttribute('aria-pressed', 'true');
    });
  });

  const presetChips = document.querySelectorAll('.preset-chip');
  presetChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.preset = chip.dataset.preset || 'talking-head';
      state.targetLength = chip.dataset.targetLength || 'auto';
      presetChips.forEach((c) => {
        c.className = 'preset-chip px-3 py-1 rounded-full bg-surface border border-white/[0.08] text-silver hover:text-crisp text-xs font-medium transition';
        c.setAttribute('aria-pressed', 'false');
      });
      chip.className = 'preset-chip px-3 py-1 rounded-full bg-white text-obsidian text-xs font-semibold transition';
      chip.setAttribute('aria-pressed', 'true');
    });
  });

  // Left rail Home button focuses input
  document.querySelectorAll('[data-rail-action="home"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (urlInput) urlInput.focus();
    });
  });

  // 4. Real Job Submission & Real Backend Status Polling
  const savePendingIntentAndGoToStudio = (extra = {}) => {
    try {
      sessionStorage.setItem(
        PENDING_KEY,
        JSON.stringify({
          mode: state.mode,
          preset: state.preset,
          target_length: state.targetLength,
          url: urlInput ? urlInput.value.trim() : '',
          ...extra,
        })
      );
    } catch (_) {
      // sessionStorage may be blocked
    }
    window.location.href = '/studio';
  };

  const setJobProgress = (statusText, badgeText, barPercent) => {
    if (!processingBox || !processingBar || !processingPct || !processingStatus) return;
    processingBox.classList.remove('hidden');
    processingStatus.textContent = statusText;
    processingPct.textContent = badgeText;
    processingBar.style.width = `${barPercent}%`;
  };

  const pollJobUntilDone = async (projectId) => {
    state.activePollId = projectId;
    while (state.activePollId === projectId) {
      try {
        const resp = await fetch(`/projects/${encodeURIComponent(projectId)}`, { credentials: 'include' });
        if (resp.status === 401) {
          state.account = null;
          renderRecentProjects();
          setJobProgress('Session expired — please sign in via Studio.', 'AUTH', 0);
          return;
        }
        if (!resp.ok) {
          const msg = await extractError(resp);
          setJobProgress(`Unable to read job status: ${msg}`, 'ERROR', 100);
          return;
        }
        const job = await resp.json();
        if (job.status === 'queued') {
          setJobProgress(`Project ${projectId.slice(0, 8)} queued on local worker…`, 'QUEUED', 30);
        } else if (job.status === 'processing') {
          setJobProgress(`Transcribing with Faster-Whisper & rendering clips (${projectId.slice(0, 8)})…`, 'PROCESSING', 70);
        } else if (job.status === 'complete') {
          const count = job.meta && Number.isFinite(job.meta.clip_count) ? job.meta.clip_count : null;
          const label = count !== null ? `${count} clip${count === 1 ? '' : 's'} ready` : 'Clips ready';
          setJobProgress(`Done — ${label} locally.`, 'COMPLETE', 100);
          showNotice(
            `Project ${projectId.slice(0, 8)} finished (${label}).`,
            'ok',
            `/studio?project=${encodeURIComponent(projectId)}`,
            'Open in Studio →'
          );
          await loadSession();
          return;
        } else if ((job.status === 'failed' || job.status === 'needs_source')) {
          setJobProgress(job.error || 'Processing failed.', 'FAILED', 100);
          showNotice(job.error || 'Processing failed on the local backend.', 'error');
          await loadProjects();
          return;
        }
      } catch (err) {
        setJobProgress(`Connection error: ${err && err.message ? err.message : 'local API unreachable'}`, 'ERROR', 100);
        return;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
    }
  };

  const submitFormDataProject = async (formData, label) => {
    if (state.submitting) return;
    state.submitting = true;
    showNotice('');
    if (getClipsBtn) getClipsBtn.disabled = true;
    if (uploadBtn) uploadBtn.disabled = true;
    setJobProgress(label, 'SUBMITTING', 15);

    try {
      const resp = await fetch('/projects', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (resp.status === 401) {
        state.account = null;
        renderRecentProjects();
        savePendingIntentAndGoToStudio();
        return;
      }
      if (!resp.ok) {
        const msg = await extractError(resp);
        setJobProgress(`Import rejected: ${msg}`, 'ERROR', 0);
        showNotice(msg, 'error');
        return;
      }
      const created = await resp.json();
      if (urlInput) urlInput.value = '';
      try {
        sessionStorage.setItem(
          'clipper_landing_preset',
          JSON.stringify({ mode: state.mode, preset: state.preset, projectId: created.id })
        );
      } catch (_) {
        // optional preset hint
      }
      await loadSession();
      await pollJobUntilDone(created.id);
    } catch (err) {
      const msg = err && err.message ? err.message : 'Could not reach the local CLIPPER API.';
      setJobProgress(msg, 'ERROR', 0);
      showNotice(msg, 'error');
    } finally {
      state.submitting = false;
      if (getClipsBtn) getClipsBtn.disabled = false;
      if (uploadBtn) uploadBtn.disabled = false;
    }
  };

  if (getClipsBtn && urlInput) {
    getClipsBtn.addEventListener('click', async () => {
      const rawUrl = urlInput.value.trim();
      if (!state.account) {
        showNotice('Sign in to CLIPPER Studio to process videos locally. Redirecting to Studio…', 'info', '/studio', 'Open Studio →');
        savePendingIntentAndGoToStudio({ url: rawUrl, wantUpload: !rawUrl });
        return;
      }
      if (!rawUrl) {
        showNotice('Paste a direct downloadable video-file URL above, or click Upload to select a local video file.', 'info');
        urlInput.focus();
        return;
      }
      if (!/^https?:\/\//i.test(rawUrl)) {
        showNotice('Enter a direct downloadable http:// or https:// video-file URL, or click Upload for a local file.', 'error');
        urlInput.focus();
        return;
      }
      if (state.capabilities && state.capabilities.features && !state.capabilities.features.url_import) {
        showNotice('Direct file import is unavailable. Click Upload to process a video file you own or are authorized to edit.', 'error');
        return;
      }
      const fd = new FormData();
      fd.append('url', rawUrl);
      fd.append('target_length', state.targetLength);
      await submitFormDataProject(fd, 'Checking direct downloadable video file…');
    });

    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        getClipsBtn.click();
      }
    });
  }

  // Source buttons: real local Upload + honest status for unavailable external connectors
  document.querySelectorAll('.source-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const source = btn.dataset.source;
      if (source === 'upload') {
        if (!state.account) {
          savePendingIntentAndGoToStudio({ wantUpload: true });
          return;
        }
        if (fileInput) {
          fileInput.value = '';
          fileInput.click();
        }
        return;
      }
      if (source === 'google-drive') {
        showNotice(
          'Google Drive OAuth connector is not configured in this local build. Download the video to your PC and click Upload, or paste a direct downloadable video-file URL.',
          'info',
          '/studio',
          'Open Studio →'
        );
        return;
      }
      if (source === 'live-stream') {
        showNotice(
          'Live RTMP stream ingestion is not supported in this local build. Use an exported recording’s direct file URL or upload a local video file instead.',
          'info',
          '/studio',
          'Open Studio →'
        );
      }
    });
  });

  if (fileInput) {
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (!state.account) {
        savePendingIntentAndGoToStudio({ wantUpload: true });
        return;
      }
      if (file.size === 0) {
        showNotice('The selected video file is empty.', 'error');
        return;
      }
      if (file.size > 500 * 1024 * 1024) {
        showNotice('Video exceeds the 4 GiB local upload limit.', 'error');
        return;
      }
      const fd = new FormData();
      fd.append('video', file, file.name);
      fd.append('target_length', state.targetLength);
      await submitFormDataProject(fd, `Uploading ${file.name} to local CLIPPER engine…`);
    });
  }

  // 5. Before / After Interactive Split Slider
  const compareContainer = document.getElementById('compareContainer');
  const beforeOverlay = document.getElementById('beforeOverlay');
  const splitHandle = document.getElementById('splitHandle');
  let dragging = false;
  let currentSplitPct = 50;

  function applySplit(pct) {
    currentSplitPct = Math.max(8, Math.min(92, pct));
    beforeOverlay.style.width = `${currentSplitPct}%`;
    splitHandle.style.left = `${currentSplitPct}%`;
    splitHandle.setAttribute('aria-valuenow', String(Math.round(currentSplitPct)));
  }

  function updateSplit(clientX) {
    const rect = compareContainer.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    applySplit(pct);
  }

  if (compareContainer && beforeOverlay && splitHandle) {
    splitHandle.addEventListener('pointerdown', (e) => {
      dragging = true;
      if (splitHandle.setPointerCapture) {
        try {
          splitHandle.setPointerCapture(e.pointerId);
        } catch (_) {
          // Ignore synthetic pointer events without an active pointer ID
        }
      }
      updateSplit(e.clientX);
    });

    compareContainer.addEventListener('pointerdown', (e) => {
      if (e.target === splitHandle || splitHandle.contains(e.target)) return;
      dragging = true;
      updateSplit(e.clientX);
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      updateSplit(e.clientX);
    });

    const stopDragging = (e) => {
      if (!dragging) return;
      dragging = false;
      if (e && splitHandle.hasPointerCapture && splitHandle.hasPointerCapture(e.pointerId)) {
        try {
          splitHandle.releasePointerCapture(e.pointerId);
        } catch (_) {
          // Ignore if capture was already released
        }
      }
    };

    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);

    splitHandle.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        applySplit(currentSplitPct - 4);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        applySplit(currentSplitPct + 4);
      }
    });
  }

  // 6. Control Room Interactive Tabs & Live Caption Presets
  const scTabs = document.querySelectorAll('.sc-tab');
  const scPanels = document.querySelectorAll('.sc-panel');
  const scPresets = document.querySelectorAll('.sc-preset');
  const showcaseCaption = document.getElementById('showcaseCaption');
  const showcaseBadge = document.getElementById('showcaseBadge');
  let activeCaptionLabel = showcaseBadge ? showcaseBadge.textContent : 'Captions · Bold';

  scTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.scTab;
      scTabs.forEach((t) => {
        t.className = 'sc-tab py-1.5 rounded-lg text-xs font-medium text-silver hover:text-crisp transition';
      });
      tab.className = 'sc-tab py-1.5 rounded-lg text-xs font-semibold bg-white text-obsidian transition';

      scPanels.forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `sc-panel-${target}`);
      });

      if (showcaseBadge) {
        if (target === 'captions') showcaseBadge.textContent = activeCaptionLabel;
        else if (target === 'reframe') showcaseBadge.textContent = 'Reframe · Active Speaker';
        else if (target === 'audio') showcaseBadge.textContent = 'Audio · -14 LUFS';
      }
    });
  });

  scPresets.forEach((preset) => {
    preset.addEventListener('click', () => {
      scPresets.forEach((p) => {
        p.className = 'sc-preset w-full p-3 rounded-xl bg-surface border border-white/[0.08] hover:border-white/25 text-left text-xs font-medium text-silver';
      });
      preset.className = 'sc-preset w-full p-3 rounded-xl bg-elevated border border-white text-left text-xs font-semibold text-crisp';

      if (showcaseCaption && preset.dataset.presetClass) {
        showcaseCaption.className = `inline-block tracking-tight transition-all ${preset.dataset.presetClass}`;
      }
      if (preset.dataset.label) {
        activeCaptionLabel = preset.dataset.label;
        if (showcaseBadge) showcaseBadge.textContent = activeCaptionLabel;
      }
    });
  });

  // 7. FAQ Accordion
  document.querySelectorAll('.faq-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      if (!item) return;
      const isOpen = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(isOpen));
    });
  });

  // Boot: fetch real capabilities and session state
  loadCapabilities();
  loadSession();
})();
