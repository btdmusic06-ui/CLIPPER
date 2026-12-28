import { createServer, type Server, type Socket } from 'node:net';
import { randomInt, randomUUID } from 'node:crypto';
import type { ReviewClip, ReviewStatus } from '../shared/assistantReview';

const MAX = 60;
export function publicClips(raw: unknown): ReviewClip[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX) throw Error('Share between 1 and 60 clips.');
  return raw.map((c, i) => {
    if (!c || c.clip !== i + 1 || !Number.isFinite(c.start) || !Number.isFinite(c.end) ||
      c.start < 0 || c.end <= c.start || c.end > 86400 || !(c.score === null || Number.isFinite(c.score))) {
      throw Error('This project has unsupported clip timing.');
    }
    return { clip: i + 1, start: c.start, end: c.end, score: c.score };
  });
}

// No HTTP or CORS endpoint, engine cookie, filesystem, provider key or API proxy.
// The visible connection id identifies a session; only a human matching the PIN
// can authorize one already-open socket. PINs never appear in launcher config.
export class AssistantSession {
  private server?: Server;
  private peer?: Socket;
  private clips: ReviewClip[] = [];
  private granted = false;
  private code = '';
  private session = '';
  private expiry = 0;
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private handshake?: ReturnType<typeof setTimeout>;
  private requested?: { id: string; clips: number[] };
  constructor(private readonly now = Date.now) {}
  status(): ReviewStatus {
    if (this.expiry && this.now() >= this.expiry) this.stop();
    if (!this.server?.listening) return { active: false };
    return {active: true, expiresAt: this.expiry, pairCode: this.code || undefined,
      connected: this.granted, request: this.requested ? {id: this.requested.id, clips: [...this.requested.clips]} : undefined};
  }
  async start(input: unknown) {
    const clips = publicClips(input);
    this.stop();
    const epoch = this.generation;
    this.clips = clips; this.session = randomUUID();
    const srv = createServer(s => this.attach(s)); this.server = srv;
    try {
      await new Promise<void>((ok, fail) => {
        srv.once('error', fail);
        srv.listen({host: '127.0.0.1', port: 0, exclusive: true}, () => {srv.off('error', fail); ok();});
      });
      if(epoch !== this.generation) throw Error('Session closed.');
      const address = srv.address();
      if (!address || typeof address === 'string' || address.address !== '127.0.0.1') throw Error('Loopback unavailable.');
      srv.on('error', () => { if(this.server === srv) this.stop(); });
      this.expiry = this.now() + 15 * 60_000;
      this.timer = setTimeout(() => this.stop(), 15 * 60_000).unref();
      return {port: address.port, session: this.session};
    } catch (e) {if (this.server === srv) this.stop(); throw e;}
  }
  private attach(s: Socket) {
    if (s.remoteAddress !== '127.0.0.1' || this.peer || !this.status().active) {s.destroy(); return;}
    this.peer = s; this.handshake = setTimeout(() => s.destroy(), 10000).unref();
    s.on('error', () => s.destroy());
    s.on('close', () => { if(this.peer === s) {this.peer=undefined; this.code=''; this.granted=false; this.requested=undefined; clearTimeout(this.handshake);} });
    let buffer=''; let hello=false; let start=0, count=0;
    s.setEncoding('utf8');
    s.on('data', chunk => {
      if (s !== this.peer || !this.status().active) {s.destroy(); return;}
      buffer += String(chunk);
      if (buffer.length > 8192) {s.destroy(); return;}
      while (buffer.includes('\n')) {
        const at=buffer.indexOf('\n'); const line=buffer.slice(0,at); buffer=buffer.slice(at+1);
        if(this.now()-start>=1000){start=this.now();count=0;}
        if(++count>40){s.destroy();return;}
        try {
          const q=JSON.parse(line);
          if(!q || typeof q !== 'object' || Array.isArray(q)) throw Error();
          if (!hello) {
            if (q.op !== 'hello' || q.session !== this.session) throw Error();
            hello=true; this.code=String(randomInt(100000,1000000)); clearTimeout(this.handshake);
            this.handshake=setTimeout(() => s.destroy(), 90_000).unref();
            s.write(JSON.stringify({ok:true})+'\n'); continue;
          }
          let result: unknown;
          if(q.op==='status') result=this.granted ? {state:'connected'} : {state:'awaiting_approval',code:this.code};
          else if(!this.granted) result={error:'Approve the matching code in CLIPEX first.'};
          else if(q.op==='project') result={name:'Shared timeline',clips:this.clips.length};
          else if(q.op==='clips') result=this.clips;
          else if(q.op==='export' && Array.isArray(q.clips) && q.clips.length>=1 && q.clips.length<=MAX &&
            q.clips.every((n: unknown) => typeof n === 'number' && Number.isInteger(n) && n>=1 && n<=this.clips.length) &&
            new Set(q.clips).size===q.clips.length) {
            if(this.requested) result={error:'An export request is already awaiting review.'};
            else {this.requested={id:randomUUID(),clips:[...q.clips]};result={state:'awaiting_export_approval'};}
          } else result={error:'Unsupported action or invalid clip selection.'};
          s.write(JSON.stringify(result)+'\n');
        } catch {s.destroy(); return;}
      }
    });
  }
  pair(code: string, approved: boolean) {
    if (!this.status().active || !this.peer || !this.code || code!==this.code) throw Error('Pairing request expired.');
    if (approved) {this.code=''; this.granted=true; clearTimeout(this.handshake);}
    else {this.peer.destroy(); this.code='';}
    return this.status();
  }
  decide(id: string, approved: boolean) {
    if(!this.status().active || !this.granted || !this.requested || this.requested.id!==id) return null;
    const clips=[...this.requested.clips]; this.requested=undefined;
    return approved ? {clips} : null;
  }
  stop() {
    this.generation++; this.expiry=0; this.session=''; this.code=''; this.granted=false; this.clips=[];
    this.requested=undefined; clearTimeout(this.timer);clearTimeout(this.handshake);
    this.peer?.destroy(); this.peer=undefined; this.server?.close(); this.server=undefined;
  }
}
