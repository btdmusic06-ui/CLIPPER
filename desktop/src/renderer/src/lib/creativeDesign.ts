/** Original, device-local design documents. No external assets or model calls. */
export type DesignFormat = 'story' | 'portrait' | 'square' | 'landscape';
export const DESIGN_FORMATS: Record<DesignFormat, {label:string;width:number;height:number}> = {
  story: {label:'Story / Reel Â· 9:16',width:1080,height:1920},
  portrait: {label:'Feed / Carousel Â· 4:5',width:1080,height:1350},
  square: {label:'Square Â· 1:1',width:1080,height:1080},
  landscape: {label:'Cover / Video Â· 16:9',width:1920,height:1080},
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
] as const;
export function templateDesign(templateId:string):DesignDocument {
 const template=CREATIVE_TEMPLATES.find(t=>t.id===templateId);
 if(!template)throw new Error('Unknown template.');
 const doc=blankDesign(template.format,template.name);
 if(templateId==='product')doc.pages=[page('Launch','#0b1713',[
   shape('Accent',70,70,940,280,'#c7ff43'),text('Label','NEW COLLECTION',105,105,850,82,52,'#172315'),
   image('Product photo',70,200,940,720),text('Product heading','Made for the moment.',75,970,940,185,90),text('Action','Discover the details  â†’',75,1195,940,85,42,'#c7ff43',false)
 ])];
 else if(templateId==='event')doc.pages=[page('Event','#151121',[
   shape('Glow',630,190,360,360,'#a890ff','ellipse'),shape('Accent',90,110,110,12,'#c7ff43'),
   text('Kicker','SAVE THE DATE',85,145,850,90,54,'#c7ff43'),text('Headline','AFTER\nHOURS',76,420,950,500,174,'#ffffff',true,'Arial'),
   text('Details','Friday  /  9 PM\nMusic â€¢ Friends â€¢ Good energy',90,1250,900,225,60,'#dcd5fa',false),
   shape('Rule',90,1645,900,5,'#c7ff43'),text('Location','YOUR VENUE  /  YOUR CITY',90,1690,900,120,52)
 ])];
 else if(templateId==='carousel')doc.pages=[1,2,3].map((n)=>page('Step '+n,n%2?'#f7f2e7':'#162b26',[
   shape('Index',80,70,150,150,n%2?'#184c3c':'#c7ff43','ellipse'),
   text('Number',String(n),106,100,98,94,77,n%2?'#ffffff':'#182b20',true,'Arial','center'),
   text('Heading',['Start small','Make it clear','Keep going'][n-1]!,80,290,920,240,115,n%2?'#18382f':'#ffffff'),
   text('Description',['Begin with one useful idea.','Show one clear example.','Finish with a simple next step.'][n-1]!,88,655,880,360,75,n%2?'#415851':'#d0e3db',false,'Georgia'),
   text('Footer','Swipe for more  â€¢  '+n+'/3',88,1190,880,85,44,n%2?'#184c3c':'#c7ff43')
 ]));
 else if(templateId==='before')doc.pages=[page('Compare','#f0ece4',[text('Heading','THE DIFFERENCE',65,55,950,115,74,'#171c20'),image('Before photo',65,220,460,660),image('After photo',555,220,460,660),text('Before','BEFORE',75,908,440,92,55,'#252830'),text('After','AFTER',565,908,440,92,55,'#252830')])];
 else if(templateId==='quote')doc.pages=[page('Quote','#e7ddc9',[shape('Sun',785,-120,410,410,'#bd794f','ellipse'),text('Mark','â€œ',80,90,400,210,210,'#bd794f',true,'Georgia'),text('Quote','Do one thing\nwith care.',100,395,880,375,112,'#34302b',false,'Georgia'),text('Author','â€” YOUR NAME',105,890,880,92,48,'#715c50',true,'Arial')])];
 else if(templateId==='mosaic')doc.pages=[page('Photo diary','#eee8de',[text('Heading','Weekend\nmoments',75,65,950,240,110,'#232a29',false,'Georgia'),image('Large photo',72,350,936,730),image('Photo 2',72,1105,455,545),image('Photo 3',553,1105,455,545),text('Footer','A FEW THINGS WORTH KEEPING',75,1750,930,90,45,'#232a29')])];
 else if(templateId==='cover')doc.pages=[page('Video cover','#171c29',[image('Cover photo',790,0,1130,1080),shape('Left panel',0,0,890,1080,'#171c29'),shape('Marker',80,115,170,16,'#c7ff43'),text('Topic','THINGS YOU\nNEED TO KNOW',75,235,780,560,130,'#ffffff'),text('Series','THE WEEKLY EDIT',85,915,720,85,54,'#c7ff43')])];
 else doc.pages=[page('Opening','#112f36',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,800,1920,280,'#112f36'),text('Title','A little woodland tale',100,860,1720,150,112,'#fff2be',true,'Georgia','center')]),page('Adventure','#173b39',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,830,1920,250,'#173b39'),text('Narration','A small friend finds a big surprise.',100,880,1720,140,80,'#ffffff',false,'Georgia','center')]),page('Ending','#21395b',[image('Story illustration',0,0,1920,1080),shape('Story strip',0,830,1920,250,'#21395b'),text('Ending','Kindness makes the world shine.',100,880,1720,140,80,'#fff2be',false,'Georgia','center')])];
 return doc;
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
