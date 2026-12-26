import type { Segment } from './types';

/** Sample the center of each equal source-clock bucket (never seek the duration endpoint). */
export function frameSampleTimes(duration:number,count:number):number[]{
  if(!Number.isFinite(duration)||duration<=0||!Number.isInteger(count)||count<=0)return [];
  return Array.from({length:count},(_,i)=>duration*(i+.5)/count);
}

/** Map source seconds to the nearest captured real thumbnail, independent of output order. */
export function sourceFrameIndex(time:number,lower:number,upper:number,count:number):number{
  if(!Number.isFinite(time)||!Number.isFinite(lower)||!Number.isFinite(upper)||upper<=lower||!Number.isInteger(count)||count<=0)return -1;
  return Math.max(0,Math.min(count-1,Math.floor((time-lower)/(upper-lower)*count)));
}

/** The strip is the actual sequenced cuts, not a second editable timebase. */
export function outputFrameIndices(part:Segment,lower:number,upper:number,count:number):number[]{
  if(!Number.isFinite(part.start)||!Number.isFinite(part.end)||part.start>=part.end||part.start<lower||part.end>upper||count<=0||upper<=lower)return [];
  const n=Math.max(1,Math.min(8,Math.ceil((part.end-part.start)/(upper-lower)*count)));
  return frameSampleTimes(part.end-part.start,n).map(t=>sourceFrameIndex(part.start+t,lower,upper,count)).filter(i=>i>=0);
}
