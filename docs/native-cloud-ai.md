# Desktop bring-your-own AI text key

This feature is optional and available only in the Windows desktop app with its own local CLIPEX engine. It does not activate a public browser processing service. Local Ollama, built-in highlight scoring, local captions, picture engines, narration and publishing remain separate.

In AI settings, paste one provider API key, confirm its provider, and enter an actual text-generation model ID from that provider. A recognized prefix is only a local suggestion; it cannot select a provider or dispatch a request. Saving, status, removal and refresh do not contact providers or claim a key is valid. ChatGPT/Codex subscription/OAuth login tokens are not API keys.

The native engine encrypts each credential with Windows current-user DPAPI plus account/provider-specific additional entropy. The SQLite database stores ciphertext and non-secret model metadata only. The key input is transient and cleared after submission, never persisted to renderer storage or returned by status. A per-launch nonce added solely to this route family by Electron's app protocol, local session cookie, owner scope, loopback and origin checks protect every key/generation route. The engine consumes and removes the nonce from its inherited environment before importing runtime workers.

Choose the local default or a saved text provider inside Faceless Studio. Each cloud writing or rewriting request displays the selected provider/model, destination, typed text sharing, retention consideration and possible provider charge. Generation sends a single bounded request for the storyboard's text with a requested 4096-output-token ceiling. Provider pricing/limits and charges for incomplete/failed requests depend on its service and account. No automatic retries, fallback, model discovery or media uploads. Output includes script and scene descriptions for review, not actual generated images, audio or video. Removing/replacing a key stops queued requests using the old credential; already-sent requests cannot be recalled.

## REST interfaces

* Gemini Developer API: [generateContent](https://ai.google.dev/api/generate-content), `x-goog-api-key`, selected Gemini text model.
* Claude API: [Messages](https://platform.claude.com/docs/en/api/messages/create), `x-api-key`, [2026-10-21 version](https://platform.claude.com/docs/en/api/versioning).
* OpenAI API: [Responses](https://developers.openai.com/api/reference/resources/responses/methods/create), bearer API credential, `store: false`, selected text-capable model including supported coding/Codex model IDs.
* xAI Grok API: [Responses](https://docs.x.ai/developers/rest-api-reference/inference/responses), bearer API credential, `store: false`, selected Grok text model.
* Groq API: [Chat Completions](https://console.groq.com/docs/api-reference), bearer API credential; no compound search/tool model.

Only fixed HTTPS service hosts, strict model identifiers, TLS validation, bounded response size and deadlines are used. Proxy environment, custom URLs, external redirects, response-body errors and provider credential echo are not accepted. The owner chooses and confirms a real model that supports the provider text endpoint; model availability and pricing are not guaranteed.

## Verification

Run the native cloud AI, native settings and script writer tests with a local Windows Python environment and an isolated scratch database. Tests use synthetic keys and mock provider transport; Windows DPAPI encrypt/decrypt is exercised without contacting providers. Build and typecheck the desktop projects as usual. No live paid-provider inference, actual customer API credentials, public browser workflow or direct cloud media generation is claimed by this candidate.
