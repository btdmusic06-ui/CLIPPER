import type { ClipperBridge } from '@shared/ipc';

declare global {
  interface Window {
    /** Only inside the Windows app. */
    clipper?: ClipperBridge;
  }
}
