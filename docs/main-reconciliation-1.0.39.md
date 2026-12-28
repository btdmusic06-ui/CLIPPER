# CLIPEX 1.0.39 release candidate

The Windows desktop release lineage and website main lineage were reconciled without replacing the current public website. The existing website SEO, privacy headers, PC-only Studio entry, hosted sign-in components and Wave 1/2 Studio preset data are preserved.

New native functionality: optional Windows-protected API credentials for Gemini, Claude, OpenAI, Grok and Groq; explicit opt-in cloud storyboard text requests; optional loopback browser editor for manual local files; a caption and narration-caption toggle; bounded offline LTX prompt encoding. Local rendering and local AI are the default. Cloud provider credentials are not bundled, and live provider inference and real GPU LTX motion generation are not certified by synthetic tests.

The native loopback browser does not expose API key management or cloud requests, social publishing, remote downloads or the Electron bridge. The public website does not render users' videos or require the website owner's PC.

The separate social OAuth relay is not part of this release. Real TikTok/YouTube connection availability remains dependent on approved provider configuration and relay verification. Optional Remotion/HyperFrames workers require verified pinned local dependencies and offline assets; no automatic npm installation, remote script assets or unverified worker bundle are included. Import-only music and authorized direct-video-file upload policy remain unchanged.
