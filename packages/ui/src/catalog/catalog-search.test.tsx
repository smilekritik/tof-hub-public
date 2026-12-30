import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {CatalogSearch} from './catalog-search';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('CatalogSearch embedded controls',()=>{
  it('keeps new letters when the previous debounced query arrives late and still accepts resets',()=>{
    vi.useFakeTimers();
    try {
      const onChange=vi.fn();
      const view=render(<CatalogSearch value="" onChange={onChange} debounceMs={80}/>);
      const input=screen.getByRole<HTMLInputElement>('textbox');
      fireEvent.change(input,{target:{value:'s'}});
      act(()=>{vi.advanceTimersByTime(80);});
      expect(onChange).toHaveBeenLastCalledWith('s');
      fireEvent.change(input,{target:{value:'sh'}});
      view.rerender(<CatalogSearch value="s" onChange={onChange} debounceMs={80}/>);
      expect(input.value).toBe('sh');
      act(()=>{vi.advanceTimersByTime(80);});
      expect(onChange).toHaveBeenLastCalledWith('sh');
      view.rerender(<CatalogSearch value="" onChange={onChange} debounceMs={80}/>);
      expect(input.value).toBe('');
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
  it('reserves measured control width, updates on resize, clears and disconnects on unmount',()=>{
    let width=320,resize:()=>void=()=>{};
    const disconnect=vi.fn();
    vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(()=>({width} as DOMRect));
    vi.stubGlobal('ResizeObserver',class {
      constructor(callback:()=>void){resize=callback;}
      observe=vi.fn();disconnect=disconnect;
    });
    const onChange=vi.fn();
    const view=render(<CatalogSearch value="Alex" onChange={onChange} serverModeSlot={<span>Modes</span>} serverModeSizing="content"/>);
    const input=screen.getByRole('textbox'),clear=screen.getByRole('button',{name:'Clear search'});
    expect(input.style.paddingRight).toContain('320px + 2.25rem');expect(input.style.paddingRight).toContain('100% - 2.5rem');expect(clear.style.right).toBe('calc(320px + 0.75rem)');
    act(()=>{width=120;resize();});
    expect(input.style.paddingRight).toContain('120px + 2.25rem');expect(clear.style.right).toBe('calc(120px + 0.75rem)');
    fireEvent.click(clear);expect(onChange).toHaveBeenCalledWith('');expect(document.activeElement).toBe(input);
    view.unmount();expect(disconnect).toHaveBeenCalledTimes(1);
  });
  it('preserves the standard fixed mode layout by default',()=>{
    render(<CatalogSearch value="Alex" onChange={()=>{}} serverModeSlot={<span>Modes</span>}/>);
    expect(screen.getByRole('textbox').style.paddingRight).toBe('');
    expect(screen.getByRole('button',{name:'Clear search'}).style.right).toBe('');
  });
});
