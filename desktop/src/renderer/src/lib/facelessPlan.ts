import type { ScriptDraftScene } from './types';

export const STEPS = ['Topic','Voice','Music','Look','Captions','Motion','Finish'] as const;
export type DeskStep = (typeof STEPS)[number];
export type Shape = '9:16' | '1:1' | '16:9';
export const SHAPES: {id:Shape; name:string; width:number; height:number}[] = [
  {id:'9:16',name:'Tall',width:576,height:1024},{id:'1:1',name:'Square',width:768,height:768},{id:'16:9',name:'Wide',width:1024,height:576},
];
export const TOPICS: Record<string, string[]> = {
  'Everyday': ['A stick figure tries to silence one notification during dinner','The last chair at a crowded bus stop tells its side of the story'],
  'Science': ['Why does a wet pavement mirror the streetlights?','Follow a single raindrop from cloud to kitchen tap'],
  'Mystery': ['A lighthouse keeper finds a second set of footprints in fresh snow','Three identical postcards arrive forty years apart'],
  'How it works':['What happens inside a film projector between frames?','Follow a loaf of bread from the bakery to the corner shop'],
};
export const PICTURE_IDEAS = ['A paper astronaut beneath a desk-lamp moon','Hands repairing a watch beside a rain-speckled window','A teal stick figure sheltering under a red leaf','A bike leaning against an empty cinema at dawn'];
/** Preserve every word, in order. Separate copy to be edited into visual directions. */
export function splitStoryboard(text:string, count:number):ScriptDraftScene[] {
  const words=text.trim().split(/\s+/).filter(Boolean);
  if (!Number.isInteger(count) || count<3 || count>6 || words.length<count) return [];
  return Array.from({length:count},(_,i)=>{
    const narration=words.slice(Math.round(i*words.length/count),Math.round((i+1)*words.length/count)).join(' ');
    return { role:i===0?'Opening':i===count-1?'Payoff':'Beat '+(i+1),narration,visual:narration.slice(0,280) };
  });
}
