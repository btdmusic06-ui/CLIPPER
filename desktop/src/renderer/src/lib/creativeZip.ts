/** Store-only ZIP, bounded and standards-compatible; avoids a third-party dependency. */
const enc=new TextEncoder();
const CRC_TABLE=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes:Uint8Array):number{let c=0xffffffff;for(const b of bytes)c=CRC_TABLE[(c^b)&255]!^(c>>>8);return(c^0xffffffff)>>>0;}
export async function zipImages(entries:{name:string;blob:Blob}[]):Promise<Blob>{
 if(!entries.length||entries.length>10||entries.reduce((n,e)=>n+e.blob.size,0)>100_000_000)throw new Error('Design ZIP exceeds the export limit.');
 const local:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralBytes=0;
 for(const e of entries){
  if(!/^page-[0-9]{2}\.(?:png|jpg)$/.test(e.name))throw new Error('Invalid export filename.');
  const bytes=new Uint8Array(await e.blob.arrayBuffer()),name=enc.encode(e.name),crc=crc32(bytes);
  const a=new Uint8Array(30+name.length),av=new DataView(a.buffer);
  av.setUint32(0,0x04034b50,true);av.setUint16(4,20,true);av.setUint32(14,crc,true);av.setUint32(18,bytes.length,true);av.setUint32(22,bytes.length,true);av.setUint16(26,name.length,true);a.set(name,30);
  const b=new Uint8Array(46+name.length),bv=new DataView(b.buffer);
  bv.setUint32(0,0x02014b50,true);bv.setUint16(4,20,true);bv.setUint16(6,20,true);bv.setUint32(16,crc,true);bv.setUint32(20,bytes.length,true);bv.setUint32(24,bytes.length,true);bv.setUint16(28,name.length,true);bv.setUint32(42,offset,true);b.set(name,46);
  local.push(a,bytes);central.push(b);offset+=a.length+bytes.length;centralBytes+=b.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralBytes,true);v.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:'application/zip'});
}
