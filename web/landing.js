'use strict';

(() => {
  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  // 1. Studio Mode Toggle Pills
  const modeBtns = document.querySelectorAll('.studio-mode-btn');
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      modeBtns.forEach((b) => {
        b.className = 'studio-mode-btn px-4 py-1.5 rounded-lg text-xs font-medium text-silver hover:text-crisp transition';
      });
      btn.className = 'studio-mode-btn px-4 py-1.5 rounded-lg text-xs font-semibold bg-white text-obsidian transition';
    });
  });

  // 2. Preset Chips Toggle
  const presetChips = document.querySelectorAll('.preset-chip');
  presetChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      presetChips.forEach((c) => {
        c.className = 'preset-chip px-3 py-1 rounded-full bg-surface border border-white/[0.08] text-silver hover:text-crisp text-xs font-medium transition';
      });
      chip.className = 'preset-chip px-3 py-1 rounded-full bg-white text-obsidian text-xs font-semibold transition';
    });
  });

  // 2b. Source Buttons populate the input cleanly
  const urlInput = document.getElementById('studioUrlInput');
  document.querySelectorAll('.source-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!urlInput) return;
      if (btn.dataset.sample) {
        urlInput.value = btn.dataset.sample;
      }
      urlInput.focus();
    });
  });

  // 3. Simulated Processing & Add to Recent Projects
  const getClipsBtn = document.getElementById('getClipsBtn');
  const processingBox = document.getElementById('studioProcessing');
  const processingBar = document.getElementById('processingBar');
  const processingPct = document.getElementById('processingPct');
  const processingStatus = document.getElementById('processingStatus');
  const recentProjects = document.getElementById('recentProjectsList');

  const projects = [];
  let processingTimer = null;

  if (getClipsBtn && urlInput && processingBox && processingBar && processingPct && processingStatus && recentProjects) {
    getClipsBtn.addEventListener('click', () => {
      if (processingTimer) {
        clearInterval(processingTimer);
        processingTimer = null;
      }
      const raw = urlInput.value.trim() || 'https://youtu.be/demo-podcast-ep42';
      processingBox.classList.remove('hidden');
      processingBar.style.width = '0%';
      processingPct.textContent = '0%';
      processingStatus.textContent = 'Pulling audio & running local WhisperX...';

      let pct = 0;
      processingTimer = setInterval(() => {
        pct += 25;
        processingBar.style.width = `${pct}%`;
        processingPct.textContent = `${pct}%`;
        if (pct === 50) processingStatus.textContent = 'Scoring hooks & reframing active speaker...';
        if (pct === 75) processingStatus.textContent = 'Generating word-level captions...';
        if (pct >= 100) {
          clearInterval(processingTimer);
          processingTimer = null;
          processingStatus.textContent = 'Done — 10 clips ready locally.';
          const title = raw.length > 44 ? `${raw.slice(0, 44)}...` : raw;
          projects.unshift({ title, clips: 10, score: 94 });
          recentProjects.className = 'space-y-2';
          recentProjects.innerHTML = projects
            .map(
              (p) => `
            <div class="flex items-center justify-between p-3 rounded-xl bg-surface border border-white/[0.08] text-left">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-crisp truncate">${escapeHtml(p.title)}</div>
                <div class="text-[10px] font-mono text-zinc-500 mt-0.5">${p.clips} clips generated · Local NVENC</div>
              </div>
              <span class="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono text-[10px] font-semibold">Top ${p.score}</span>
            </div>
          `
            )
            .join('');
          urlInput.value = '';
        }
      }, 380);
    });
  }

  // 4. Before / After Interactive Split Slider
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

  // 5. Control Room Interactive Tabs & Live Caption Presets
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

  // 6. FAQ Accordion
  document.querySelectorAll('.faq-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      if (!item) return;
      const isOpen = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(isOpen));
    });
  });
})();
