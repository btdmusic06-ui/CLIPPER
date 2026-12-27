// Same original preset programs as the desktop Effects workspace. No remote assets.
import { EFFECTS, effectById, NEW_EFFECT_IDS } from '../effects/catalog';
import { loadLibrary, savedEffects, storeLibrary } from '../effects/library';
import { EffectRenderer } from '../effects/render';
import { makeSound, wavFile } from '../effects/sounds';
export { EFFECTS, NEW_EFFECT_IDS, loadLibrary, savedEffects, storeLibrary };

export const recipeKeys = { transitions: 'transitionRecipe', overlays: 'overlayRecipe', looks: 'lookRecipe', titles: 'titleRecipe' };
export function validateRecipe(recipe, kind) {
  const effect = effectById(recipe?.id);
  if (!effect || effect.kind !== kind || !recipe.params || typeof recipe.params !== 'object') throw new Error('Unknown editor effect recipe.');
  const params = {};
  for (const def of effect.params) {
    const v = recipe.params[def.key] ?? effect.defaults[def.key];
    if (def.type === 'range') {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('Invalid effect setting.');
      params[def.key] = Math.max(def.min, Math.min(def.max, v));
    } else if (def.type === 'color') {
      if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('Invalid effect color.');
      params[def.key] = v;
    } else if (def.type === 'choice') {
      if (!def.options.includes(v)) throw new Error('Unknown effect setting.');
      params[def.key] = v;
    } else {
      if (typeof v !== 'string' || v.length > 200) throw new Error('Invalid title text.');
      params[def.key] = v;
    }
  }
  return { effect, params };
}
export function recipeFor(item, library) {
  const id = effectById(item.id) ? item.id : library.saved.find(v => v.id === item.id)?.base;
  const { params } = validateRecipe({id, params:item.defaults}, item.kind);
  return {id, params};
}
let renderer, previewer, scratch;
function renderInstance() { return renderer ??= new EffectRenderer(); }
function previewInstance() { return previewer ??= new EffectRenderer(); }
export function frameRecipe(ctx, recipe, kind, progress) {
  const { effect, params } = validateRecipe(recipe, kind);
  const { width:w, height:h } = ctx.canvas;
  const t = Math.max(0, Math.min(1, progress));
  const frames = Math.max(2,Math.round((params.duration || 1)*30));
  const bytes = renderInstance().pixels({effect,params,t,frame:Math.round(t*(frames-1)),frames},w,h);
  scratch ??= document.createElement('canvas');
  if (scratch.width !== w || scratch.height !== h) { scratch.width=w; scratch.height=h; }
  scratch.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes),w,h),0,0);
  ctx.drawImage(scratch,0,0);
}
export function gradeRecipe(ctx, recipe) {
  const { params } = validateRecipe(recipe,'looks');
  const {width:w,height:h}=ctx.canvas;
  const bytes=renderInstance().gradeCanvasPixels(ctx.canvas,params);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),w,h),0,0);
}
export function recipePreview(canvas, recipe, kind) {
  const { effect,params }=validateRecipe(recipe,kind);
  const p=effect.poster;
  const f=Math.max(2,Math.round((params.duration||1)*30));
  const cv=previewInstance().preview({effect,params,t:p,frame:Math.round(p*(f-1)),frames:f},canvas.width,canvas.height);
  canvas.getContext('2d').drawImage(cv,0,0);
}
export function soundFile(recipe) {
  const {effect,params}=validateRecipe(recipe,'sounds');
  return new File([wavFile(makeSound(effect.engine,params))], effect.name+'.wav', {type:'audio/wav'});
}
