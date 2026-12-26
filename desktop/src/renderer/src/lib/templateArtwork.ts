import {templateDesign,type DesignDocument,type DesignAsset} from './creativeDesign';
// Hand-authored original illustrations; no stock photos or remote requests.
const samples = new Map<string,DesignAsset>();
function artwork(key:string):DesignAsset|undefined {
 const old=samples.get(key);if(old)return old;
 if(typeof document==='undefined')return;
 const c=document.createElement('canvas');c.width=800;c.height=880;const g=c.getContext('2d');if(!g)return;
 const W=800,H=880;
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
 const ellipse=(x:number,y:number,rx:number,ry:number,color:string)=>{g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill()};
 const rounded=(x:number,y:number,w:number,h:number,r:number,color:string)=>{g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()};
 const path=(points:number[][],color:string)=>{g.fillStyle=color;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x!,y!):g.moveTo(x!,y!));g.closePath();g.fill()};
 const grad=(x:number,y:number,x2:number,y2:number,a:string,b:string)=>{const t=g.createLinearGradient(x,y,x2,y2);t.addColorStop(0,a);t.addColorStop(1,b);return t};
 if(key.startsWith('product')){
  g.fillStyle=grad(10,0,W,H,'#f5d9ad','#bc8c5a');g.fillRect(0,0,W,H);
  ellipse(625,240,240,240,'#f4cb83');rect(0,650,W,230,'#b38963');ellipse(420,698,230,54,'#987456');
  g.shadowColor='#7d5c3c77';g.shadowBlur=32;g.shadowOffsetX=18;g.shadowOffsetY=16;rounded(283,230,246,445,62,'#feefcb');g.shadowBlur=0;g.shadowOffsetX=0;g.shadowOffsetY=0;
  rounded(329,162,154,100,15,'#2e4237');g.fillStyle=grad(283,230,529,675,'#f6deb1','#e9c18b');g.beginPath();g.roundRect(283,230,246,445,62);g.fill();rect(300,392,212,182,'#263d32');g.fillStyle='#efe6c9';g.font='700 36px Georgia';g.textAlign='center';g.fillText('VERDANT',406,475);g.font='19px Arial';g.fillText('DAILY RITUAL',406,518);
  for(let i=0;i<4;i++){ellipse(120+i*36,690-i*17,78,40,'#b65b35');ellipse(120+i*36,683-i*17,69,34,'#f0aa61');}
 }else if(key.startsWith('before')){
  const after=key.endsWith('1');g.fillStyle=grad(0,0,W,H,after?'#ead9b9':'#b8b8b0',after?'#76977d':'#777e78');g.fillRect(0,0,W,H);
  rect(0,660,W,220,after?'#b98a5c':'#8c8982');ellipse(400,693,215,56,after?'#826345':'#747470');
  rounded(280,416,240,280,86,after?'#e1a987':'#afaaa5');ellipse(400,422,105,24,after?'#8f5a46':'#888580');
  g.strokeStyle=after?'#455b36':'#6d7568';g.lineWidth=11;for(let i=0;i<5;i++){g.beginPath();g.moveTo(400,440);g.quadraticCurveTo(400+i*9,260,175+i*114,155+Math.abs(i-2)*32);g.stroke();ellipse(175+i*114,155+Math.abs(i-2)*32,46,74,after?'#78935e':'#8e9286');}
 }else if(key.startsWith('mosaic')||key.startsWith('cover')){
  const n=Number(key.at(-1));if(n===1){g.fillStyle=grad(0,0,W,H,'#ead9c1','#b79b7f');g.fillRect(0,0,W,H);g.save();g.translate(396,440);g.rotate(-.16);rounded(-250,-290,465,560,12,'#fcf5e1');rect(-210,-235,385,400,'#d7cbb2');g.fillStyle='#72664c';g.font='46px Georgia';g.textAlign='center';g.fillText('WEEKEND',0,-93);g.font='30px Georgia';g.fillText('notes',0,-43);g.restore();ellipse(620,632,120,120,'#e1c4a4');ellipse(620,632,100,100,'#f8eadd');ellipse(620,632,70,70,'#926240');ellipse(620,632,53,53,'#bf936b');}
  else{g.fillStyle=grad(0,0,0,H,'#d8c6b8','#f4e3bf');g.fillRect(0,0,W,H);ellipse(n===2?590:260,250,116,116,'#e59b65');path([[0,560],[200,325],[360,500],[490,278],[800,570],[800,880],[0,880]],'#77918b');path([[0,610],[180,470],[350,580],[630,455],[800,650],[800,880],[0,880]],'#537870');path([[0,720],[290,600],[480,705],[800,555],[800,880],[0,880]],'#376c60');path([[0,810],[330,700],[440,810],[800,680],[800,880],[0,880]],'#264e47');}
 }else{
  g.fillStyle=grad(0,0,0,H,'#a5c4b8','#f2d89d');g.fillRect(0,0,W,H);ellipse(630,196,93,93,'#fff0b0');path([[0,520],[170,340],[420,520],[660,320],[800,430],[800,880],[0,880]],'#69957a');path([[0,640],[180,490],[440,635],[800,485],[800,880],[0,880]],'#3e7967');
  for(let i=0;i<8;i++){const x=i*120-20,y=90+(i%3)*50;rect(x+58,y+310,24,400,'#294c42');path([[x-25,y+330],[x+65,y],[x+150,y+330]],'#3c6754');path([[x-45,y+445],[x+65,y+110],[x+165,y+445]],'#37664f');}
  ellipse(410,710,160,40,'#234f40');ellipse(405,585,109,99,'#d58d60');ellipse(340,500,40,97,'#df9f70');ellipse(469,500,40,97,'#df9f70');ellipse(405,608,74,61,'#f4d0a8');ellipse(365,578,10,12,'#263a32');ellipse(445,578,10,12,'#263a32');ellipse(405,606,14,9,'#744331');
 }
 const asset={id:'built-in-'+key,name:'Original replaceable sample artwork',data:c.toDataURL('image/jpeg',.9),width:W,height:H};samples.set(key,asset);return asset;
}
export function illustratedTemplate(id:string):DesignDocument {
 const doc=templateDesign(id);const assets:DesignAsset[]=[];let n=0;
 const pages=doc.pages.map(page=>({...page,layers:page.layers.map(layer=>{
  if(layer.kind!=='image')return layer;const sample=artwork(id+'-'+n++);if(!sample)return layer;
  assets.push(sample);return{...layer,assetId:sample.id};
 })}));
 return {...doc,pages,assets};
}
