# Review a CLIPEX project with an assistant
In the Windows desktop app, open **API Keys & Webhooks → Connect an AI assistant**. Start a 15-minute review of one project. Copy the generated client setup for that session; CLIPEX never modifies assistant preferences. Keep the setup panel open. Ask the assistant to run `review_status`, compare its six-digit code to the panel, and pair only a matching connection that you initiated.

The packaged adapter is `resources/engine/clipper/assistant_review_stdio.py`, launched by the existing desktop engine's managed Python using isolated mode. The MCP client uses stdio. The adapter talks exclusively to an ephemeral IPv4 loopback listener. There is no public OAuth endpoint, browser-accessible media API, reusable credential, disk grant or public tunnel involved. No model is downloaded and no service is installed. Commands/configuration from a previous review cannot approve a new one.

**What an assistant can see:** one anonymous timeline, up to 60 clip numbers, source timing and existing scores. It can return a JSON cut list or request a ZIP of specific existing MP4 clips. **What it cannot do:** read other projects, frames, titles, audio, transcript, files or provider keys; render edits, import links, delete, or publish. Downloads run only after separate approval inside CLIPEX through the normal authenticated export path. The assistant does not receive the ZIP. A cloud-backed assistant may send the numerical summary to its provider. Revocation cannot retract information already read.

**Close or expire:** close the panel, choose End access, quit CLIPEX, or wait 15 minutes. A socket disconnect requires pairing again. Changing local authentication cookies also ends the review. Remove the expired entry from your assistant settings. Keep using the modern editor to render new footage.

**Local stdio client references** (setup formats; not a claim that every branded client was tested):
- [Claude Code](https://code.claude.com/docs/en/mcp), [Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers)
- [Codex CLI](https://developers.openai.com/codex/mcp), [Cursor](https://cursor.com/docs/context/mcp)
- [OpenCode](https://opencode.ai/docs/mcp-servers), [Freebuff](https://docs.freebuff.page/mcp-servers/)

The older CLIPEX MCP server and its OAuth or API keys are separate. Do **not** substitute that account-wide integration for the scoped local review. Online-only clients cannot launch the desktop stdio adapter.
