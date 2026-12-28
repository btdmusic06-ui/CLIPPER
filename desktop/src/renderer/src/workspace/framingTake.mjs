// Source coordinates are intentionally not applied to the already-cropped draft canvas.
function sourceRange(session, clip) {
  if (!session.aligned || clip?.asset !== 'source' || clip.kind !== 'video' || clip.loop)
    throw Error('Select an aligned original source clip for local framing.');
  const source = session.source, start = source.start + clip.in, end = Math.min(source.end, start + clip.span);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < source.start ||
      end - start < 0.5 || end - start > 120 || start + clip.span - source.end > 0.025)
    throw Error('Select a source segment between half a second and two minutes.');
  return {start,end};
}

export function validGamingLayout(layout) {
  const valid = r => r && ['x','y','w','h'].every(k => Number.isFinite(r[k])) &&
    r.x >= 0 && r.y >= 0 && r.x <= .97 && r.y <= .97 && r.w >= .03 && r.h >= .03 &&
    r.w <= 1 && r.h <= 1 && r.x+r.w <= 1.00000001 && r.y+r.h <= 1.00000001;
  if (!layout || !valid(layout.facecam) || !valid(layout.gameplay) ||
      !Number.isFinite(layout.facecam_share) || layout.facecam_share < .20 || layout.facecam_share > .65)
    return false;
  const a=layout.facecam,b=layout.gameplay;
  return !(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1e-8 &&
    Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1e-8);
}

export function gamingSelectionKey(session,clip) {
  return JSON.stringify([session.pid,session.index,session.account?.creative_owner_id,clip.id,clip.in,clip.span]);
}

export function framingRequest(session, clip, mode, gaming = null) {
  if (!['auto', 'split', 'gaming_split'].includes(mode)) throw Error('Unknown source framing mode.');
  if (mode === 'gaming_split' ? !session.features?.gaming_split_v1 : !session.features?.source_framing_revision_v1)
    throw Error('This engine does not support local framing revisions.');
  const {start,end} = sourceRange(session,clip);
  const base = {start,end,ratio:'9:16',resolution:'1080p',encoder:'libx264'};
  if (mode === 'gaming_split') {
    if (!validGamingLayout(gaming)) throw Error('Choose two separate regions and a valid facecam height.');
    const captionMode = ['source','generate','auto'].includes(session.source.caption_mode) ? session.source.caption_mode : 'auto';
    return {...base,caption_mode:captionMode,reframe:{mode,gaming}};
  }
  return {...base,caption_mode:'source',reframe:{mode,require_detected:true}};
}

export function gamingFramePath(session,clip,seconds,layout=null) {
  if (!session.features?.gaming_split_v1 || !/^[a-f0-9]{32}$/.test(session.pid) ||
      !Number.isInteger(session.index) || session.index < 1)
    throw Error('Gaming Split is not available for this source.');
  const {start,end}=sourceRange(session,clip);
  if (!Number.isFinite(seconds)||seconds<0||seconds>=end-start)
    throw Error('Select a time inside the chosen source trim.');
  const query = new URLSearchParams({offset:String(start-session.source.start+seconds)});
  if (layout !== null) {
    if (!validGamingLayout(layout)) throw Error('Choose two separate valid regions first.');
    query.set('layout',JSON.stringify(layout));
  }
  return '/projects/'+session.pid+'/clips/'+session.index+'/gaming-frame?'+query.toString();
}

export async function verifyFramingOwner(api,session,signal) {
  const current=await api.getSession(signal);
  if (!current.authenticated || !session.account?.creative_owner_id || current.account?.creative_owner_id !== session.account.creative_owner_id)
    throw Error('Your Studio account changed. Reopen this project.');
}

export async function makeFramingTake(api, session, clip, mode, gaming = null) {
  const request = framingRequest(session, clip, mode, gaming);
  await verifyFramingOwner(api,session);
  const result = await api.saveEdit(session.pid, session.index, request, false);
  await verifyFramingOwner(api,session);
  if (!/^[a-f0-9]{32}$/.test(result.revision) || result.download !== '/projects/' + session.pid + '/edits/' + result.revision + '/download')
    throw Error('Unexpected revision response. Reopen the project to check your saved revisions.');
  return {...result, duration:request.end-request.start};
}
