import {Film, ChevronLeft, ChevronRight} from 'lucide-react';
import type {Segment} from '../lib/types';
import {outputFrameIndices} from '../lib/timelineVisuals';
type Props={parts:Segment[];lower:number;upper:number;frames:string[];selected:number;disabled:boolean;onSelect:(i:number)=>void;onMove:(delta:-1|1)=>void;};
export function OutputSequenceStrip(p:Props){
 const total=p.parts.reduce((n,r)=>n+r.end-r.start,0);
 return <div className="pro-output-row" aria-label="Output video sequence">
   <div className="pro-output-heading">
     <Film size={14}/><div><strong>Output</strong><small>{total.toFixed(2)}s</small></div>
   </div>
   <div className="pro-output-strip" data-testid="output-sequence" aria-label="Output order; select a cut to edit in the source timeline">
     {p.parts.map((part,index)=>{
       const selected=p.selected===index,ids=outputFrameIndices(part,p.lower,p.upper,p.frames.length);
       return <button key={index} data-testid={'output-cut-'+index} type="button" aria-label={'Output segment '+(index+1)} aria-pressed={selected} disabled={p.disabled} onClick={()=>p.onSelect(index)}
         className={'pro-output-segment'+(selected?' selected':'')} style={{flexGrow:Math.max(.5,part.end-part.start)}} title={'Output segment '+(index+1)+' · '+(part.end-part.start).toFixed(2)+'s'}>
          <div className="pro-output-frames" aria-hidden="true">{ids.length?ids.map((i,n)=><img src={p.frames[i]} alt="" key={n}/>):<span><Film size={16}/> Source frames</span>}</div>
          <div className="pro-output-meta"><span>V{index+1}</span><span>{(part.end-part.start).toFixed(2)}s</span></div>
       </button>;
     })}
   </div>
   <div className="pro-output-actions">
    <button type="button" disabled={p.disabled||p.selected<=0} onClick={()=>p.onMove(-1)} aria-label="Move earlier" title="Move earlier"><ChevronLeft size={16}/></button>
    <button type="button" disabled={p.disabled||p.selected<0||p.selected>=p.parts.length-1} onClick={()=>p.onMove(1)} aria-label="Move later" title="Move later"><ChevronRight size={16}/></button>
   </div>
 </div>;
}
