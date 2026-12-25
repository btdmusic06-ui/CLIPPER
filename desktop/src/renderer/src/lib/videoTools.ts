import type { VideoToolId } from './types';

export const VIDEO_TOOL_IDS: VideoToolId[] = ['stabilize', 'slow_motion', 'resize', 'remove_background'];

let pending: VideoToolId | null = null;

/** Remember which fix to show when the Video tools page opens next. */
export function setPendingVideoTool(tool: VideoToolId): void {
  pending = tool;
}

export function peekPendingVideoTool(): VideoToolId | null {
  return pending;
}

export function clearPendingVideoTool(): void {
  pending = null;
}

export function formatSeconds(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} seconds`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes}:${String(rest).padStart(2, '0')}` : `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
