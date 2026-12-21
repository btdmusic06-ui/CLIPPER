# Third-Party Notice — OpenMotion & Hyperframes

CLIPPER (Clippa) includes a native Python/FFmpeg motion-graphics engine and
Motion Package v0.2 exporter inspired by and compatible with the open-source
**OpenMotion** project and its **Motion Package v0.2** specification.

## Upstream Attribution

- **OpenMotion** — `https://github.com/nexu-io/openmotion`
  - Copyright 2026 HeyGen, Inc.
  - License: **Apache License, Version 2.0** (`https://www.apache.org/licenses/LICENSE-2.0`)
- **Hyperframes** — `https://github.com/heygen-com/hyperframes`
  - Copyright 2026 HeyGen, Inc.
  - License: **Apache License, Version 2.0** (`https://www.apache.org/licenses/LICENSE-2.0`)

## Implementation Scope & License Boundary

1. **No proprietary or Webflow-licensed JS binaries are bundled.** CLIPPER does
   not copy or redistribute GSAP (`gsap`), Chromium binaries, or upstream
   Hyperframes npm packages.
2. **Native local compositor.** Animated title slates, branded intros/outros,
   lower-thirds, brand bugs, progress bars, waveforms, transitions, and captions
   are rendered locally with Pillow, OpenCV, NumPy, and FFmpeg using standard
   mathematical easing curves (`ease_out_cubic`, `ease_out_back`,
   `ease_in_out_cubic`).
3. **Portable Motion Package v0.2 output.** Every render exports a portable
   `.zip` containing `MOTION.md`, `DESIGN.md`, `motion-package.json` (with
   SHA-256 inventory), and a pure CSS-keyframe `index.html` preview so teams can
   inspect, version, or hand off creative specifications to upstream OpenMotion
   Studio / Hyperframes workflows.
4. **No trademark endorsement.** "OpenMotion" and "Hyperframes" are referenced
   strictly to describe attribution and specification compatibility.
