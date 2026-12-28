export const REVIEW_CLIENTS = ['Claude Code','Claude Desktop','Cursor','Codex CLI','OpenCode','Freebuff','Other stdio client'] as const;
export type ReviewClient = typeof REVIEW_CLIENTS[number];
export function assistantConfig(client: ReviewClient, launch: {command: string; args: string[]}) {
  const name='clipex-review-'+(launch.args.at(-1)||'').slice(0,8);
  const arg=(s:string)=>"'"+s.replaceAll("'","''")+"'";
  const args=[launch.command,...launch.args].map(arg).join(' ');
  if(client==='Claude Code') return {snippet:'claude mcp add --transport stdio --scope local '+name+' -- '+args, hint:'Run in PowerShell in your assistant project. Remove this session later with claude mcp remove '+name+'.'};
  if(client==='Codex CLI') return {snippet:'codex mcp add '+name+' -- '+args,hint:'Run in Windows PowerShell, not a remote Linux shell. Later remove it with codex mcp remove '+name+'.'};
  if(client==='OpenCode') return {snippet:'opencode mcp add '+name+' -- '+args,hint:'Run in a local PowerShell project with OpenCode v2. Remove the session from MCP settings when finished.'};
  return {snippet:JSON.stringify({mcpServers:{[name]:launch}},null,2),
    hint:client==='Claude Desktop'?'Merge this entry into Claude Desktop’s local MCP config. Restart Claude Desktop to load it.':
      client==='Freebuff'?'Merge this stdio entry into your Freebuff MCP settings (.agents/mcp.json), then approve it in the local client.':client==='Cursor'?'Merge this entry into your local Cursor MCP settings and enable it for this session.':
        'For a local MCP client that can launch a Windows stdio process. Remote web connectors do not work here.'};
}
