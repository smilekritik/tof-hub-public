import React from 'react';
import { renderToString } from 'react-dom/server';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubShowcase, type HubShowcasePanel } from './showcase';

vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }));

const panels: HubShowcasePanel[] = ['first', 'second', 'third'].map(id => ({
  id,
  title: id,
  content: <h2>{id} content</h2>,
}));

let reduced = false;
let hidden = false;
let motion: EventTarget;
const state = () => document.querySelector('[data-autoplay]')?.getAttribute('data-autoplay');
const active = () => screen.getByRole('tab', { selected: true }).textContent;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const toggle = () => fireEvent.click(screen.getByRole('button', { name: state() === 'off' ? 'Play slideshow' : 'Turn autoplay off' }));
const setReducedMotion = (value: boolean) => act(() => {
  reduced = value;
  motion.dispatchEvent(new Event('change'));
});
const setHidden = (value: boolean) => act(() => {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
});

beforeEach(() => {
  sessionStorage.clear();
  reduced = false;
  hidden = false;
  motion = new EventTarget();
  Object.defineProperty(motion, 'matches', { get: () => reduced });
  vi.stubGlobal('matchMedia', vi.fn(() => motion));
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('HubShowcase autoplay', () => {
  for (const kind of ['tools', 'info', 'datamine'] as const) {
    it(`renders the usual default before hydration and starts autoplay in ${kind}`, () => {
      const element = <HubShowcase title="Hub" kind={kind} panels={panels} />;
      const html = renderToString(element);
      expect(html).toContain('data-autoplay="running"');
      expect(html).toContain('Autoplay');
      expect(html).not.toContain('Resume');
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.append(container);
      render(element, { container, hydrate: true });
      expect(state()).toBe('running');
      expect(active()).toContain('first');
      advance(2900);
      expect(active()).toContain('first');
      advance(150);
      expect(active()).toContain('second');
    });
  }

  it('honors reduced motion on mount until the user explicitly plays', () => {
    reduced = true;
    render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('first');
    toggle();
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    toggle();
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('second');
  });

  it('remembers a deliberate reduced-motion Resume across hubs for the tab and clears it on Pause', () => {
    reduced = true;
    const tools = render(<HubShowcase title="Tools" kind="tools" panels={panels} />);
    expect(state()).toBe('off');
    toggle();
    expect(state()).toBe('running');
    tools.unmount();

    const info = render(<HubShowcase title="Info" kind="info" panels={panels} />);
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    setReducedMotion(false);
    setReducedMotion(true);
    expect(state()).toBe('running');
    toggle();
    expect(state()).toBe('off');
    info.unmount();

    render(<HubShowcase title="Datamine" kind="datamine" panels={panels} />);
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('first');
  });

  it('does not silently opt into reduced-motion autoplay through a normal-mode restart', () => {
    const first = render(<HubShowcase title="Tools" kind="tools" panels={panels} />);
    toggle();
    toggle();
    expect(state()).toBe('running');
    setReducedMotion(true);
    expect(state()).toBe('off');
    first.unmount();
    render(<HubShowcase title="Info" kind="info" panels={panels} />);
    expect(state()).toBe('off');
  });

  it('keeps explicit playback usable when the browser blocks session storage', () => {
    reduced = true;
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('Storage is disabled', 'SecurityError');
      });
    }
    const first = render(<HubShowcase title="Tools" kind="tools" panels={panels} />);
    expect(state()).toBe('off');
    toggle();
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    toggle();
    expect(state()).toBe('off');
    first.unmount();
    render(<HubShowcase title="Info" kind="info" panels={panels} />);
    expect(state()).toBe('off');
  });

  it('follows a changed motion preference without undoing a deliberate pause', () => {
    const { rerender } = render(<HubShowcase title="Hub" panels={panels} />);
    setReducedMotion(true);
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('first');
    setReducedMotion(false);
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    toggle();
    expect(state()).toBe('off');
    setReducedMotion(true);
    setReducedMotion(false);
    rerender(<HubShowcase title="Hub" panels={[...panels, { id: 'fourth', title: 'fourth', content: <h2>fourth content</h2> }]} />);
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('second');
  });

  it('keeps the 30-second manual-selection hold and ignores mere hover on entry', () => {
    render(<HubShowcase title="Hub" panels={panels} />);
    fireEvent.pointerEnter(screen.getByRole('tab', { name: /second/ }));
    expect(state()).toBe('running');
    fireEvent.click(screen.getByRole('tab', { name: /second/ }));
    expect(state()).toBe('waiting');
    expect(active()).toContain('second');
    advance(29900);
    expect(active()).toContain('second');
    expect(state()).toBe('waiting');
    advance(150);
    expect(active()).toContain('third');
    expect(state()).toBe('running');
  });

  it('pauses the clock while hidden and resumes the remaining slide time', () => {
    render(<HubShowcase title="Hub" panels={panels} />);
    advance(1000);
    setHidden(true);
    advance(10000);
    expect(active()).toContain('first');
    setHidden(false);
    advance(1900);
    expect(active()).toContain('first');
    advance(150);
    expect(active()).toContain('second');
  });

  it('keeps keyboard navigation and the interaction hold', () => {
    render(<HubShowcase title="Hub" panels={panels} />);
    const first = screen.getByRole('tab', { selected: true });
    fireEvent.keyDown(first, { key: 'End' });
    expect(active()).toContain('third');
    expect(state()).toBe('waiting');
    expect(screen.getByRole('tab', { selected: true })).toBe(document.activeElement);
  });
});
