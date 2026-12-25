# CLIPEX Studio editor roadmap

Goal: turn AI-generated shorts into fully editable projects, without requiring users to leave CLIPEX. Use original CLIPEX design, not third-party source code, assets, templates, or music. Existing entitlement and project ownership rules remain in force.

## First delivery: reliable single-source sequence editing

- Split, trim, select, reorder, and remove source ranges; numeric source In/Out supports accurate time entry even when a generated preview's clock differs from the original clip.
- Preserve the ordered sequence independently of the preview filmstrip. Draft changes export from the current payload, not a stale revision. Render to preview the complete edited sequence.
- Undo/redo stores the timeline, ratio, crop/reframe, caption settings, audio settings, transitions and selected overlay configuration.
- Keep existing animated captions and transcript correction, portrait/landscape/square reframe, branding, B-roll, and transition controls.
- Tests: source range validation and minimum duration, timeline indexing, payload fingerprint regression, actual reordered FFmpeg export from synthetic footage, isolated UI fixture verifying split/move/explicit trim/render payload.

## Additional release-candidate capabilities (not published)

1. Independent original-audio gain, trim window and fades, preserving video length and captions. Tested single clips and fractional reordered sequences with synthetic calibration audio. Source gain/window/fades cannot yet be combined with automatic silence/filler removal; explicit validation prevents an unsafe render.
2. Non-destructive timed text blocks with start/end, position, color and font size, including source-clock remapping and burned-in output. Further caption-timing editing and SRT/VTT import/export of the edited sequence remain to implement.
3. Shared versioned project model and real multitrack timelines: independent video/audio/text/image layers, snapping, drag handles, tracks with mute/lock/visibility, ripple delete, safe undo, frame-accurate playback, autosave and restore. Use the same render graph for preview and export.
4. Transform/animation: position, scale, rotation, opacity, keyframes/easing, masks, overlays, crop transitions, speed and color controls. Each must affect actual export and have matching preview.
5. Media library and original assets, recording and optional creator-provided audio, waveform editing, transitions, fades, background removal, cleanup, quality controls. No unauthorized stock media, copyrighted music retrieval, or undisclosed cloud services.

## Release gate

Confirm generated-short → editor → trim/reorder/crop/caption/audio → render/export with synthetic fixtures locally; test installed Windows app including old project compatibility, saved revisions and local/hosted API interactions; ensure no OAuth credentials or private clips enter source/package; test in-app updater with signed feed where available. Release only tested capabilities, mark remaining features honestly. Public Google OAuth verification is separate from editorial functionality.
