import {describe,expect,it} from 'vitest';
import {isFreeMode} from './freeMode';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {UpgradeResolutionModal} from '../components/UpgradeResolutionModal';
describe('free Studio',()=>{
  it('fails closed until server explicitly reports paid mode',()=>{
    expect(isFreeMode(undefined)).toBe(true);
    expect(isFreeMode({})).toBe(true);
    expect(isFreeMode({free_mode:false})).toBe(false);
    expect(isFreeMode({free_mode:true,entitlements:{free_mode:false}})).toBe(true);
    expect(isFreeMode({entitlements:{free_mode:true}})).toBe(true);
  });
  it('renders no forced upgrade or payment modal when free',()=>{
    const props={open:true,onClose:()=>undefined};
    expect(renderToStaticMarkup(createElement(UpgradeResolutionModal,props))).toBe('');
    expect(renderToStaticMarkup(createElement(UpgradeResolutionModal,{...props,freeMode:true}))).toBe('');
    expect(renderToStaticMarkup(createElement(UpgradeResolutionModal,{...props,freeMode:false}))).toContain('Upgrade your plan');
  });
});
