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

const key = 'tof-hub:section-showcase:motion-opt-in:v1';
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
  localStorage.clear();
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

  it('remembers explicit reduced-motion Resume across new tabs and clears it on Pause', () => {
    reduced = true;
    const tools = render(<HubShowcase title="Tools" kind="tools" panels={panels} />);
    expect(state()).toBe('off');
    toggle();
    expect(state()).toBe('running');
    expect(localStorage.getItem(key)).toBe('1');
    expect(sessionStorage.getItem(key)).toBeNull();
    tools.unmount();
    sessionStorage.clear(); // a new tab does not carry the preceding tab's session storage

    const info = render(<HubShowcase title="Info" kind="info" panels={panels} />);
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    setReducedMotion(false);
    setReducedMotion(true);
    expect(state()).toBe('running');
    toggle();
    expect(state()).toBe('off');
    expect(localStorage.getItem(key)).toBe('0');
    info.unmount();
    sessionStorage.clear();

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

  it('keeps explicit playback usable when the browser blocks both storage mechanisms', () => {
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

  it('migrates only the old explicit tab opt-in and never resurrects it after a browser-wide revoke', () => {
    reduced = true;
    sessionStorage.setItem(key, '1');
    const first = render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('running');
    expect(localStorage.getItem(key)).toBe('1');
    expect(sessionStorage.getItem(key)).toBeNull();
    toggle();
    expect(localStorage.getItem(key)).toBe('0');
    first.unmount();
    // An older tab still carrying its former session preference may mount later.
    sessionStorage.setItem(key, '1');
    render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('off');
    expect(localStorage.getItem(key)).toBe('0');
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('syncs real local storage events from other tabs without overriding a deliberate local Pause', () => {
    reduced = true;
    render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('off');
    const fromOtherTab = (value: string | null, area: Storage = localStorage, name: string | null = key) => act(() => {
      if (name === null) area.clear();
      else if (value === null) area.removeItem(name);
      else area.setItem(name, value);
      window.dispatchEvent(new StorageEvent('storage', {key: name, newValue: value, storageArea: area}));
    });
    fromOtherTab('1', sessionStorage); // iframe/tab-local storage is not the shared choice
    fromOtherTab('1', localStorage, 'unrelated');
    expect(state()).toBe('off');
    fromOtherTab('1');
    expect(state()).toBe('running');
    advance(3050);
    expect(active()).toContain('second');
    fromOtherTab('0');
    expect(state()).toBe('off');
    advance(10000);
    expect(active()).toContain('second');
    fromOtherTab('1');
    expect(state()).toBe('running');
    fromOtherTab(null, localStorage, null);
    expect(state()).toBe('off');
    fromOtherTab('1');
    toggle();
    expect(state()).toBe('off');
    // A separate tab cannot silently undo this hub's deliberate Pause.
    fromOtherTab('1');
    expect(state()).toBe('off');
    toggle();
    expect(state()).toBe('running');
  });

  it('defaults to reduced-motion off without writing a preference, and uses normal-mode defaults elsewhere', () => {
    reduced = true;
    const first = render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('off');
    expect(localStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
    first.unmount();
    reduced = false;
    render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('running');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('falls back to a tab-local explicit preference only when persistent storage is denied', () => {
    reduced = true;
    const persistent = localStorage;
    const originalGet = Storage.prototype.getItem;
    const originalSet = Storage.prototype.setItem;
    const originalRemove = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function(this: Storage, name) {
      if (this === persistent) throw new DOMException('Storage blocked', 'SecurityError');
      return originalGet.call(this, name);
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function(this: Storage, name, value) {
      if (this === persistent) throw new DOMException('Storage blocked', 'SecurityError');
      originalSet.call(this, name, value);
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function(this: Storage, name) {
      if (this === persistent) throw new DOMException('Storage blocked', 'SecurityError');
      originalRemove.call(this, name);
    });
    const first = render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('off');
    toggle();
    expect(state()).toBe('running');
    expect(sessionStorage.getItem(key)).toBe('1');
    first.unmount();
    render(<HubShowcase title="Hub" panels={panels} />);
    expect(state()).toBe('running');
    toggle();
    expect(state()).toBe('off');
    expect(sessionStorage.getItem(key)).toBeNull();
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
