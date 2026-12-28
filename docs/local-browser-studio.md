# Optional Local Browser Studio (Windows)

This is a candidate for a future desktop build. It does not change installed CLIPEX automatically.

- Normal CLIPEX opens its existing desktop app.
- Close an already running CLIPEX app, then start the future packaged `CLIPEX.exe --local-browser` to open the optional browser editor. The existing native app also opens and keeps the single local engine alive. For convenient Windows access, duplicate the CLIPEX shortcut, rename the copy **CLIPEX Local Browser Studio**, and add a space followed by `--local-browser` after the closing quote in its **Target** property. Keep the original desktop shortcut unchanged.
- The engine chooses an available loopback port (prefer 17845), exclusively binds 127.0.0.1, and opens `http://127.0.0.1:<port>/local-studio/`. Do not expose it through a tunnel, router, LAN or public domain.
- Sign in with an existing on-device CLIPEX account or create a local-only account. The browser has its own HttpOnly/Strict cookie and local draft storage; sign-out revokes that account session. No device bearer or Electron bridge is shared with browser scripts.
- Upload an authorized local video to prepare its first 120 seconds for manual editing; the complete original is preserved. The browser supports saved local projects, modern editor, local previews, imported assets, revision exports and download. Captions already provided by a project can be edited. The browser does not download watch links, run automatic cloud analysis, generate AI dubbing, manage API keys, connect social accounts or publish.
- The PC must stay on with CLIPEX running; browser mode is not remote processing or a phone-accessible cloud Studio.
- The browser resource directory is included by the optional browser Vite build and packaged separately from Electron's ASAR. Runtime setup uses the existing local engine, FFmpeg and dependencies; no new model files ship.

## Local development and tests (isolated only)
Build `desktop/out/local-browser` with `npm run build:local-browser` after syncing workspace assets. Start the engine with a disposable data/models directory and `python -m clipper.desktop_serve --browser-studio <built-browser-directory>`. Do not use a production data path in development. Run `tests/test_local_browser.py` for hostile-host, origin, credential, upload, download, account and render checks. Browser mode is intentionally opt-in: existing native integrations retain their ordinary launch configuration.
