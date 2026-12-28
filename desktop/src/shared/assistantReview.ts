export interface ReviewClip { clip: number; start: number; end: number; score: number | null }
export interface ReviewStatus {
  active: boolean; expiresAt?: number; pairCode?: string; connected?: boolean;
  request?: { id: string; clips: number[] }; launcher?: { command: string; args: string[] };
}
export interface ReviewBridge {
  start: (clips: ReviewClip[]) => Promise<ReviewStatus>;
  status: () => Promise<ReviewStatus>;
  pair: (code: string, approve: boolean) => Promise<ReviewStatus>;
  decide: (id: string, approve: boolean) => Promise<{ clips: number[] } | null>;
  stop: () => Promise<void>;
}
