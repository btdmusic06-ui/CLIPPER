# CLIPEX Studio editor roadmap

Goal: turn AI-generated shorts into fully editable projects, without requiring users to leave CLIPEX. Use original CLIPEX design, not third-party source code, assets, templates, or music. Existing entitlement and project ownership rules remain in force.

## First delivery: reliable single-source sequence editing

- Split, trim, select, reorder, and remove source ranges; numeric source In/Out supports accurate time entry even when a generated preview's clock differs from the original clip.
- Preserve the ordered sequence independently of the preview filmstrip. Draft changes export from the current payload, not a stale revision. Render to preview the complete edited sequence.
- Undo/redo stores the timeline, ratio, crop/reframe, caption settings, audio settings, transitions and selected overlay configuration.
- Keep existing animated captions and transcript correction, portrait/landscape/square reframe, branding, B-roll, and transition controls.
- Tests: source range validation and minimum duration, timeline indexing, payload fingerprint regression, actual reordered FFmpeg export from synthetic footage, isolated UI fixture verifying split/move/explicit trim/render payload.

## Next capabilities (do not represent as shipped until tested)

1. Independent original-audio gain, trim window and fades. Preserve video length and captions when only audio is edited. Test single clip, reordered timeline and source cuts with synthetic audio; no automatic music selection.
2. Non-destructive manual text and additional captions: new timed text blocks, caption editing with start/end, style, position, SRT/VTT import and export of the actual edited sequence.
3. Shared versioned project model and real multitrack timelines: independent video/audio/text/image layers, snapping, drag handles, tracks with mute/lock/visibility, ripple delete, safe undo, frame-accurate playback, autosave and restore. Use the same render graph for preview and export.
4. Transform/animation: position, scale, rotation, opacity, keyframes/easing, masks, overlays, crop transitions, speed and color controls. Each must affect actual export and have matching preview.
5. Media library and original assets, recording and optional creator-provided audio, waveform editing, transitions, fades, background removal, cleanup, quality controls. No unauthorized stock media, copyrighted music retrieval, or undisclosed cloud services.

## Release gate

Confirm generated-short → editor → trim/reorder/crop/caption/audio → render/export with synthetic fixtures locally; test installed Windows app including old project compatibility, saved revisions and local/hosted API interactions; ensure no OAuth credentials or private clips enter source/package; test in-app updater with signed feed where available. Release only tested capabilities, mark remaining features honestly. Public Google OAuth verification is separate from editorial functionality.
