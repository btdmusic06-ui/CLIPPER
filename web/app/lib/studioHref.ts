export function studioHref(options: { url?: string; autoEdit?: boolean; auth?: 'signin' | 'signup'; tool?: string; mode?: string } = {}): string {
  const params = new URLSearchParams();
  const url = options.url?.trim();
  if (url) params.set('url', url);
  if (options.tool) params.set('tool', options.tool);
  if (options.mode) params.set('mode', options.mode);
  else if (options.autoEdit) params.set('mode', 'auto-edit');
  if (options.auth) params.set('auth', options.auth);
  const query = params.toString();
  return query ? `/studio?${query}` : '/studio';
}
