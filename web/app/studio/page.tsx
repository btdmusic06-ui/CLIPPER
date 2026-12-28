import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { DesktopStudioAccess } from './DesktopStudioAccess';
import { BrowserStudioEntry } from './BrowserStudioEntry';

export default function StudioPage() {
  // Never mount the public browser editor, its health probe, or its auth boot
  // when the public Studio is desktop-only. This is not an authorization layer.
  return WEB_STUDIO_ENABLED ? <BrowserStudioEntry /> : <DesktopStudioAccess />;
}
