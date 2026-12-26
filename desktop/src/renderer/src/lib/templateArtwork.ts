import {templateDesign,type DesignDocument,type DesignAsset} from './creativeDesign';
import {KINETIC_ARTWORK,type KineticArtworkKey} from './kineticArtwork';
// These are original photoreal editorial and story illustrations, not third-party media.
export const creativeArtwork=KINETIC_ARTWORK;
const choices:Record<string,KineticArtworkKey[]>={product:['perfume'],event:['fashion'],carousel:['coast','fashion','cafe'],before:['interior','interior'],quote:[],mosaic:['fashion','cafe','coast'],cover:['coast'],story:['fox_opening','fox_adventure','fox_ending'],velvet:['velvet_hero','velvet_macro','velvet_finale']};
export function illustratedTemplate(id:string):DesignDocument {
 const doc=templateDesign(id);const assets:DesignAsset[]=[];let n=0;
 const pages=doc.pages.map(page=>({...page,layers:page.layers.map(layer=>{
  if(layer.kind!=='image')return layer;const index=n++,key=choices[id]?.[index];if(!key)return layer;
  const sample=KINETIC_ARTWORK[key]; const asset:DesignAsset={...sample,id:'original-'+id+'-'+index};
  assets.push(asset);return{...layer,assetId:asset.id,...(id==='before'&&index===0?{saturation:25,brightness:91,contrast:85}:id==='event'?{cropX:100,cropY:25}:{})};
 })}));
 return {...doc,pages,assets};
}
