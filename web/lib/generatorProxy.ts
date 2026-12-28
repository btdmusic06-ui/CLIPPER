import { retiredCreatorResponse } from './retiredCreator';

// Legacy website proxy must never reach the native engine.
export async function proxyGenerator(..._args: unknown[]) {
  return retiredCreatorResponse();
}
