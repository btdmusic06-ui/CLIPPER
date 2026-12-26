import {describe,it,expect} from 'vitest';
import {frameSampleTimes,sourceFrameIndex,outputFrameIndices} from './timelineVisuals';
describe('real timeline media mapping',()=>{
 it('samples away from zero and end, preserving the source clock',()=>{
  expect(frameSampleTimes(8,4)).toEqual([1,3,5,7]);
  expect(frameSampleTimes(0,4)).toEqual([]);
  expect(sourceFrameIndex(10,10,18,4)).toBe(0);
  expect(sourceFrameIndex(18,10,18,4)).toBe(3);
  expect(sourceFrameIndex(10,10,10,4)).toBe(-1);
 });
 it('maps reordered output cuts to actual source frames rather than output positions',()=>{
  const parts=[{start:16,end:18},{start:10,end:12}];
  expect(parts.map(p=>outputFrameIndices(p,10,18,8))).toEqual([[6,7],[0,1]]);
  expect(outputFrameIndices({start:9,end:11},10,18,8)).toEqual([]);
  expect(outputFrameIndices({start:10,end:12},10,18,0)).toEqual([]);
 });
});
