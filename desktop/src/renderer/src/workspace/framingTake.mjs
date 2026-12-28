// Source coordinates are intentionally not applied to the already-cropped draft canvas.
export function framingRequest(session, clip, mode) {
  if (!session.features?.source_framing_revision_v1) throw Error('This engine does not support local framing revisions.');
  if (!session.aligned || clip?.asset !== 'source' || clip.kind !== 'video' || clip.loop)
    throw Error('Select an aligned original source clip for local framing.');
  if (!['auto', 'split'].includes(mode)) throw Error('Unknown source framing mode.');
  const source = session.source, start = source.start + clip.in, end = Math.min(source.end, start + clip.span);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < source.start ||
      end - start < 0.5 || end - start > 120 || start + clip.span - source.end > 0.025)
    throw Error('Select a source segment between half a second and two minutes.');
  return {start, end, ratio:'9:16', resolution:'1080p', caption_mode:'source', encoder:'libx264', reframe:{mode, require_detected:true}};
}

export async function makeFramingTake(api, session, clip, mode) {
  const request = framingRequest(session, clip, mode);
  async function checkOwner() {
    const current = await api.getSession();
    if (!current.authenticated || !session.account?.creative_owner_id || current.account?.creative_owner_id !== session.account.creative_owner_id)
      throw Error('Your Studio account changed. Reopen this project.');
  }
  await checkOwner();
  const result = await api.saveEdit(session.pid, session.index, request, false);
  await checkOwner();
  if (!/^[a-f0-9]{32}$/.test(result.revision) || result.download !== '/projects/' + session.pid + '/edits/' + result.revision + '/download')
    throw Error('Unexpected revision response. Reopen the project to check your saved revisions.');
  return {...result, duration:request.end-request.start};
}
