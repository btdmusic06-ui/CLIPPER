/** Original, device-local design documents. No external assets or model calls. */
export type DesignFormat = 'story' | 'portrait' | 'square' | 'landscape';
export const DESIGN_FORMATS: Record<DesignFormat, {label:string;width:number;height:number}> = {
  story: {label:'Story / Reel  |  9:16',width:1080,height:1920},
  portrait: {label:'Feed / Carousel  |  4:5',width:1080,height:1350},
  square: {label:'Square  |  1:1',width:1080,height:1080},
  landscape: {label:'Cover / Video  |  16:9',width:1920,height:1080},
};
export const FONTS=['Arial','Georgia','Verdana','Trebuchet MS','Courier New'] as const;
export type DesignLayer = {
  id:string; name:string; kind:'text'|'shape'|'image';
  x:number;y:number;width:number;height:number;rotation:number;opacity:number;
  color:string; text?:string;font?:string;fontSize?:number;
  bold?:boolean;align?:'left'|'center'|'right'; shape?:'rectangle'|'ellipse';
  assetId?:string; fit?:'cover'|'contain'; cropX?:number;cropY?:number; zoom?:number;
  brightness?:number; contrast?:number; saturation?:number;
};
export type DesignAsset={id:string;name:string;data:string;width:number;height:number};
export type DesignPage={id:string;name:string;background:string;layers:DesignLayer[]};
export type DesignDocument={version:1;id:string;title:string;format:DesignFormat;pages:DesignPage[];assets:DesignAsset[];updatedAt:number};
export const MAX_PAGES=10, MAX_LAYERS=32, MAX_ASSET_CHARS=18_000_000;
const id=()=>crypto.randomUUID();
export function makeLayer(kind:DesignLayer['kind'],patch:Partial<DesignLayer>={}):DesignLayer {
  return {id:id(),name:kind==='image'?'Photo':kind==='text'?'Text':'Shape',kind,x:140,y:150,width:800,height:kind==='text'?200:460,rotation:0,opacity:1,color:kind==='text'?'#ffffff':'#c7ff43',
    ...(kind==='text'?{text:'Your text',font:'Arial',fontSize:76,bold:true,align:'left' as const}:kind==='image'?{fit:'cover' as const,cropX:50,cropY:50,zoom:1}: {shape:'rectangle' as const}),...patch};
}
export function blankPage(name='Page 1',background='#101318'):DesignPage {return{id:id(),name,background,layers:[]};}
export function blankDesign(format:DesignFormat,title='Untitled design'):DesignDocument {return{version:1,id:id(),title,format,pages:[blankPage()],assets:[],updatedAt:Date.now()};}
const text=(name:string,words:string,x:number,y:number,w:number,h:number,size:number,color='#ffffff',bold=true,font='Arial',align:'left'|'center'|'right'='left')=>makeLayer('text',{name,text:words,x,y,width:w,height:h,fontSize:size,color,bold,font,align});
const shape=(name:string,x:number,y:number,w:number,h:number,color:string,kind:'rectangle'|'ellipse'='rectangle')=>makeLayer('shape',{name,x,y,width:w,height:h,color,shape:kind});
const image=(name:string,x:number,y:number,w:number,h:number)=>makeLayer('image',{name,x,y,width:w,height:h});
const page=(name:string,background:string,layers:DesignLayer[]):DesignPage=>({...blankPage(name,background),layers});
export const CREATIVE_TEMPLATES = [
 {id:'product',name:'Product spotlight',format:'portrait',category:'Product',note:'Bold packshot and launch message'},
 {id:'event',name:'After hours',format:'story',category:'Event',note:'Electric editorial event poster'},
 {id:'carousel',name:'Three small steps',format:'portrait',category:'Carousel',note:'Three coordinated teaching slides'},
 {id:'before',name:'Before + after',format:'square',category:'Photo',note:'Side-by-side visual comparison'},
 {id:'quote',name:'Quiet confidence',format:'square',category:'Typography',note:'Minimal warm editorial quote'},
 {id:'mosaic',name:'Weekend moments',format:'story',category:'Photo',note:'Three-frame photo journal'},
 {id:'cover',name:'Channel cover',format:'landscape',category:'Thumbnail',note:'Wide cover with a hero photo'},
 {id:'story',name:'Little woodland tale',format:'landscape',category:'Story',note:'Three illustrated storytelling pages'},
 {id:'velvet',name:'Velvet Dusk campaign',format:'story',category:'Product',note:'Three luxurious fragrance campaign scenes'},
] as const;
export function templateDesign(templateId:string):DesignDocument {
 const template=CREATIVE_TEMPLATES.find(t=>t.id===templateId);
 if(!template)throw new Error('Unknown template.');
 const doc=blankDesign(template.format,template.name);
 if(templateId==='product')doc.pages=[page('Launch','#e4d7f0',[
   image('Product photo',0,0,1080,1100),shape('Footer',0,1050,1080,300,'#e5d7ed'),
   text('Label','VIOLET / EAU DE PARFUM',65,60,950,78,42,'#ffffff',true,'Arial'),
   text('Product heading','A scent in motion.',65,1095,950,155,94,'#352346',false,'Georgia'),text('Action','THE NEW COLLECTION   /   DISCOVER',70,1273,950,56,37,'#5d426e')
 ])];
 else if(templateId==='event')doc.pages=[page('Event','#f07f24',[
   image('Campaign photo',0,0,1080,1600),shape('Footer',0,1600,1080,320,'#e66c19'),
   text('Kicker','THE NEW SEASON',70,75,850,105,50,'#ffffff',true,'Arial'),
   text('Headline','AFTER\nHOURS',62,1080,950,480,166,'#fff8e9',false,'Georgia'),
   text('Details','Friday  /  9 PM',70,1645,940,116,76,'#ffffff',true,'Arial'),
   text('Location','YOUR VENUE  /  YOUR CITY',75,1820,930,75,42,'#fff4e6',true,'Arial')
 ])];
 else if(templateId==='carousel')doc.pages=[1,2,3].map((n)=>page('Step '+n,n%2?'#f5eafa':'#e7e1fb',[
   image('Editorial photo',64,64,952,625),
   shape('Index',82,710,112,112,'#6948ee','ellipse'),text('Number',String(n),103,734,70,80,62,'#ffffff',true,'Arial','center'),
   text('Heading',['Start small','Make it clear','Keep going'][n-1]!,75,850,930,130,96,'#221b40',true,'Arial'),
   text('Description',['Begin with one useful idea.','Show one clear example.','Finish with a simple next step.'][n-1]!,80,1010,920,190,57,'#54456d',false,'Georgia'),
   text('Footer','Swipe for more  /  '+n+'/3',80,1253,920,57,38,'#5b43c9')
 ]));
 else if(templateId==='before')doc.pages=[page('Compare','#f2e7dc',[text('Heading','THE DIFFERENCE',65,55,950,115,74,'#2d2936'),image('Before photo',65,220,460,660),image('After photo',555,220,460,660),text('Before','BEFORE',75,908,440,92,55,'#252830'),text('After','AFTER',565,908,440,92,55,'#252830')])];
 else if(templateId==='quote')doc.pages=[page('Quote','#f4e3ed',[shape('Sun',785,-120,410,410,'#d39bff','ellipse'),shape('Accent',-150,850,360,360,'#fecb9d','ellipse'),text('Mark','“',80,90,400,210,210,'#6a47eb',true,'Georgia'),text('Quote','Do one thing\nwith care.',100,395,880,375,112,'#2d2448',false,'Georgia'),text('Author','YOUR NAME',105,890,880,92,48,'#6a47eb',true,'Arial')])];
 else if(templateId==='mosaic')doc.pages=[page('Photo diary','#eee5f5',[text('Heading','Weekend\nmoments',75,65,950,240,110,'#2e2345',false,'Georgia'),image('Large photo',72,350,936,730),image('Photo 2',72,1105,455,545),image('Photo 3',553,1105,455,545),text('Footer','A FEW THINGS WORTH KEEPING',75,1750,930,90,45,'#4e3197')])];
 else if(templateId==='cover')doc.pages=[page('Video cover','#173d78',[image('Cover photo',790,0,1130,1080),shape('Left panel',0,0,890,1080,'#173d78'),shape('Marker',80,115,170,16,'#f8cb8f'),text('Topic','COASTAL\nJOURNEY',75,235,780,560,130,'#ffffff',false,'Georgia'),text('Series','THE WEEKLY EDIT',85,915,720,85,54,'#f8cb8f')])];
 else if(templateId==='velvet')doc.pages=[
 page('Hero','#24151b',[image('Fragrance photo',0,0,1080,1920),makeLayer('shape',{name:'Text contrast',x:0,y:0,width:1080,height:420,color:'#24151b',opacity:.43}),text('Brand','VELVET DUSK',65,72,950,108,76,'#fff2dc',false,'Georgia'),text('Subtitle','EAU DE PARFUM',70,184,950,90,42,'#fff0d6')]),
 page('Detail','#291c18',[image('Fragrance detail',0,0,1080,1920),makeLayer('shape',{name:'Text contrast',x:0,y:1540,width:1080,height:380,color:'#25160d',opacity:.58}),text('Heading','Depth in every note.',70,1600,940,200,101,'#fff3df',false,'Georgia')]),
 page('Finale','#271a17',[image('Fragrance finale',0,0,1080,1920),makeLayer('shape',{name:'Text contrast',x:0,y:1510,width:1080,height:410,color:'#271a17',opacity:.52}),text('Headline','Leave an impression.',65,1580,950,210,98,'#fff4de',false,'Georgia'),text('Signature','VELVET DUSK',70,1820,950,71,44,'#e6c19a')])
 ];
 else doc.pages=[page('Opening','#112f36',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,800,1920,280,'#112f36'),text('Title','A little woodland tale',100,860,1720,150,112,'#fff2be',true,'Georgia','center')]),page('Adventure','#173b39',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,830,1920,250,'#173b39'),text('Narration','A small friend finds a big surprise.',100,880,1720,140,80,'#ffffff',false,'Georgia','center')]),page('Ending','#21395b',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,830,1920,250,'#21395b'),text('Ending','Kindness makes the world shine.',100,880,1720,140,80,'#fff2be',false,'Georgia','center')])];
 return doc;
}

/** Reorder by identity so selection, asset references and existing undo snapshots survive. */
export function reorderDesignPage(doc:DesignDocument,pageId:string,step:-1|1):DesignDocument {
 const from=doc.pages.findIndex(p=>p.id===pageId),to=from+step;
 if(from<0||to<0||to>=doc.pages.length)return doc;
 const pages=[...doc.pages];
 [pages[from],pages[to]]=[pages[to]!,pages[from]!];
 return {...doc,pages};
}
export function clonePage(p:DesignPage):DesignPage {return {...p,id:id(),name:p.name+' copy',layers:p.layers.map(layer=>({...layer,id:id()}))};}
export function changeFormat(doc:DesignDocument,format:DesignFormat):DesignDocument {
 const old=DESIGN_FORMATS[doc.format],next=DESIGN_FORMATS[format];
 const sx=next.width/old.width,sy=next.height/old.height;
 return {...doc,format,pages:doc.pages.map(page=>({...page,layers:page.layers.map(l=>({...l,x:l.x*sx,y:l.y*sy,width:l.width*sx,height:l.height*sy,...(l.fontSize?{fontSize:l.fontSize*Math.min(sx,sy)}:{})}))}))};
}
export function missingImages(doc:DesignDocument):boolean {
 const available=new Set(doc.assets.map(a=>a.id));
 return doc.pages.some(p=>p.layers.some(l=>l.kind==='image'&&(!l.assetId||!available.has(l.assetId))));
}
export function imageAssetChars(doc:DesignDocument):number{return doc.assets.reduce((n,a)=>n+a.data.length,0);}
export function canAddAsset(doc:DesignDocument,asset:DesignAsset):boolean{return imageAssetChars(doc)+asset.data.length<=MAX_ASSET_CHARS;}
export function pruneUnusedAssetData(doc:DesignDocument):DesignDocument {
 const used=new Set(doc.pages.flatMap(p=>p.layers.map(l=>l.assetId).filter(Boolean)));
 return {...doc,assets:doc.assets.filter(a=>used.has(a.id))};
}
export function rotatedHit(layer:DesignLayer,x:number,y:number) {
 const cx=layer.x+layer.width/2,cy=layer.y+layer.height/2,ang=-layer.rotation*Math.PI/180;
 const dx=x-cx,dy=y-cy,rx=dx*Math.cos(ang)-dy*Math.sin(ang),ry=dx*Math.sin(ang)+dy*Math.cos(ang);
 return Math.abs(rx)<=layer.width/2&&Math.abs(ry)<=layer.height/2;
}
export function fitRect(sw:number,sh:number,w:number,h:number,fit:'cover'|'contain',zoom=1,cropX=50,cropY=50) {
 const scale=(fit==='cover'?Math.max(w/sw,h/sh):Math.min(w/sw,h/sh))*Math.max(1,zoom);
 const dw=sw*scale,dh=sh*scale;
 return{x:(w-dw)*(cropX/100),y:(h-dh)*(cropY/100),width:dw,height:dh};
}

export async function decodeOwnedImage(file:File):Promise<DesignAsset> {
 if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size===0 || file.size>20*1024*1024)throw new Error('Choose a PNG, JPG or WebP photo under 20 MB.');
 const url=URL.createObjectURL(file);
 try {
   const im=new Image();im.src=url;await im.decode();
   if(!im.naturalWidth||!im.naturalHeight||im.naturalWidth*im.naturalHeight>60_000_000)throw new Error('This image is too large to edit safely.');
   const scale=Math.min(1,1920/Math.max(im.naturalWidth,im.naturalHeight));
   const width=Math.max(1,Math.round(im.naturalWidth*scale)),height=Math.max(1,Math.round(im.naturalHeight*scale));
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable.');
   ctx.drawImage(im,0,0,width,height);
   const data=canvas.toDataURL(file.type==='image/jpeg'?'image/jpeg':'image/png',0.9);
   if(data.length>MAX_ASSET_CHARS)throw new Error('Image exceeds the local design space. Choose a smaller file.');
   return {id:id(),name:file.name.slice(0,100),data,width,height};
 } finally {URL.revokeObjectURL(url);}
}

let decodedImages=new WeakMap<DesignAsset,HTMLImageElement>();
export async function preloadPage(page:DesignPage,assets:DesignAsset[]):Promise<Map<string,HTMLImageElement>> {
 const result=new Map<string,HTMLImageElement>();
 for(const layer of page.layers) {
  if(layer.kind!=='image'||!layer.assetId)continue;
  const asset=assets.find(a=>a.id===layer.assetId);
  if(!asset||!/^data:image\/(png|jpeg);base64,/.test(asset.data))continue;
  let img=decodedImages.get(asset);
  if(!img){img=new Image();img.src=asset.data;await img.decode();decodedImages.set(asset,img);}
  result.set(asset.id,img);
 }
 return result;
}
export function clearDecodedImages(){decodedImages=new WeakMap<DesignAsset,HTMLImageElement>();}
function linesFor(ctx:CanvasRenderingContext2D,value:string,width:number):string[]{
 const lines:string[]=[];
 for(const raw of value.replace(/\r/g,'').split('\n')){
  if(!raw){lines.push('');continue;}
  let line='';
  for(const word of raw.split(/\s+/)){
   const combined=line?line+' '+word:word;
   if(ctx.measureText(combined).width>width&&line){lines.push(line);line='';}
   if(ctx.measureText(word).width>width){
    let part='';
    for(const c of Array.from(word)){const next=part+c;if(part&&ctx.measureText(next).width>width){lines.push(part);part=c;}else part=next;}
    line=part;
   }else line=line?line+' '+word:word;
  }
  lines.push(line);
 }
 return lines;
}
export function drawDesignPage(canvas:HTMLCanvasElement,doc:DesignDocument,page:DesignPage,images:Map<string,HTMLImageElement>,selectedId?:string,maxSide?:number) {
 const dim=DESIGN_FORMATS[doc.format];const scale=maxSide?Math.min(1,maxSide/Math.max(dim.width,dim.height)):1; const bw=Math.round(dim.width*scale),bh=Math.round(dim.height*scale);if(canvas.width!==bw)canvas.width=bw;if(canvas.height!==bh)canvas.height=bh;
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable.');
 ctx.setTransform(scale,0,0,scale,0,0);ctx.clearRect(0,0,dim.width,dim.height);ctx.fillStyle=page.background;ctx.fillRect(0,0,dim.width,dim.height);
 for(const l of page.layers){
  const w=Math.max(1,l.width),h=Math.max(1,l.height);
  ctx.save();ctx.translate(l.x+w/2,l.y+h/2);ctx.rotate(l.rotation*Math.PI/180);ctx.translate(-w/2,-h/2);ctx.globalAlpha=l.opacity;
  if(l.kind==='shape'){
   ctx.fillStyle=l.color;if(l.shape==='ellipse'){ctx.beginPath();ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);ctx.fill();}else ctx.fillRect(0,0,w,h);
  }else if(l.kind==='image'){
   ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
   const img=images.get(l.assetId||'');
   if(img){const fit=fitRect(img.naturalWidth,img.naturalHeight,w,h,l.fit||'cover',l.zoom??1,l.cropX??50,l.cropY??50);ctx.filter='brightness('+(l.brightness??100)+'%) contrast('+(l.contrast??100)+'%) saturate('+(l.saturation??100)+'%)';ctx.drawImage(img,fit.x,fit.y,fit.width,fit.height);}
   else{ctx.fillStyle='#283638';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#c7ff43';ctx.setLineDash([14,12]);ctx.lineWidth=4;ctx.strokeRect(10,10,w-20,h-20);ctx.setLineDash([]);ctx.font='bold 34px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#d5e0dc';ctx.fillText('Add your photo',w/2,h/2,Math.max(10,w-25));}
  }else{
   ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
   const size=Math.max(8,l.fontSize||64),font=FONTS.includes(l.font as typeof FONTS[number])?l.font:'Arial';
   ctx.font=(l.bold?'bold ':'')+size+'px "'+font+'"';
   ctx.textAlign=l.align||'left';ctx.textBaseline='top';ctx.fillStyle=l.color;
   const tx=l.align==='center'?w/2:l.align==='right'?w:0;
   linesFor(ctx,l.text||'',w).forEach((line,i)=>{if(i*size*1.16<h)ctx.fillText(line,tx,i*size*1.16,w);});
  }
  ctx.restore();
 }
 if(selectedId){const l=page.layers.find(l=>l.id===selectedId);if(l){ctx.save();ctx.translate(l.x+l.width/2,l.y+l.height/2);ctx.rotate(l.rotation*Math.PI/180);ctx.strokeStyle='#c7ff43';ctx.lineWidth=5;ctx.strokeRect(-l.width/2,-l.height/2,l.width,l.height);ctx.fillStyle='#c7ff43';const sz=24;ctx.fillRect(l.width/2-sz/2,l.height/2-sz/2,sz,sz);ctx.restore();}}
}
export async function exportDesignPage(doc:DesignDocument,page:DesignPage,mime:'image/png'|'image/jpeg'='image/png'):Promise<Blob>{
 const canvas=document.createElement('canvas');drawDesignPage(canvas,doc,page,await preloadPage(page,doc.assets));
 return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Could not export design.')),mime,0.94));
}
