import React from 'react';
import {describe, expect, it, vi} from 'vitest';
import {fireEvent, render, renderHook, screen} from '@testing-library/react';
import type {CosmeticAnimation, CosmeticsDataset} from '@tof-hub/contracts';
import {CosmeticCardItem} from './cosmetic-card-item';
import {CosmeticDetailModal} from './cosmetic-detail-modal';
import {useCosmeticsCatalog} from './use-cosmetics-catalog';
import {getCosmeticsStrings} from './copy';
import {SUPPORTED_LOCALES} from '@tof-hub/i18n';
import {gameAssetSources} from '@tof-hub/game-assets';
import {ProfileCosmeticPreview} from '../../build/profile-cosmetic-preview';

const animation: CosmeticAnimation = {status: 'ready', posterPng: '/fixture/poster.png', posterWebp: '/fixture/poster.webp',
  gif: '/fixture/play.gif', webp: '/fixture/play.animated.webp', frameCount: 2, durationMs: 200, timing: 'inferred'};
const item = {id: 'fixture', category: 'chatStickers', name_en: 'Fixture sticker', icon: '/Game/Fixture/Poster.Poster', animation};

describe('cosmetic media consumers', () => {
  it('keeps a static card with an honest format caption and passes animation to keyboard full-view opening', () => {
    const strings = getCosmeticsStrings('en');
    const card = render(<CosmeticCardItem item={item} isRu={false} strings={strings} onClick={() => {}}/>);
    expect(screen.getByText('GIF')).toBeTruthy();
    expect(screen.getByAltText('Fixture sticker').getAttribute('src')).not.toContain('animated');
    expect(screen.queryByText('SSR')).toBeNull();
    card.unmount();
    const open = vi.fn();
    render(<CosmeticDetailModal isOpen item={item} isRu={false} strings={strings} onClose={() => {}} onOpenLightbox={open}/>);
    fireEvent.keyDown(screen.getByRole('button', {name: 'Fixture sticker'}), {key: 'Enter'});
    expect(open).toHaveBeenCalledWith(animation.posterPng, 'Fixture sticker', animation.posterWebp, animation);
  });
  it('uses a descriptive localized preview hint instead of a native asset-name tooltip', () => {
    const avatar = {id: 'Avatar_275', category: 'avatars', name_en: 'Avatar_275_name', icon: '/Game/Resources/Icon/Avatar/Avartar_265'};
    const open = vi.fn();
    render(<CosmeticDetailModal isOpen item={avatar} isRu={false} strings={getCosmeticsStrings('en')} onClose={() => {}} onOpenLightbox={open}/>);
    const preview = screen.getByRole('button', {name: 'Avatar_275_name'});
    expect(preview.hasAttribute('title')).toBe(false);
    const hint = document.getElementById(preview.getAttribute('aria-describedby')!);
    expect(hint?.getAttribute('role')).toBe('tooltip');
    expect(hint?.textContent).toBe('View full size · Download PNG');
    const sources = gameAssetSources(avatar.icon);
    fireEvent.click(preview);
    fireEvent.keyDown(preview, {key: 'Enter'});
    fireEvent.keyDown(preview, {key: ' '});
    expect(open).toHaveBeenCalledTimes(3);
    expect(open).toHaveBeenNthCalledWith(1, sources.png, 'Avatar_275_name', sources.webp, undefined);
    expect(open).toHaveBeenNthCalledWith(2, sources.png, 'Avatar_275_name', sources.webp, undefined);
    expect(open).toHaveBeenNthCalledWith(3, sources.png, 'Avatar_275_name', sources.webp, undefined);
  });
  it('localizes the hint in every supported culture', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const copy = getCosmeticsStrings(locale);
      expect(copy.viewFullSize).toBeTruthy();
      if (locale !== 'en') expect(copy.viewFullSize).not.toBe('View full size');
    }
    expect(getCosmeticsStrings('ru').viewFullSize).toBe('Полный размер');
  });
  it('does not advertise or focus the preview of a missing image', () => {
    const open = vi.fn();
    render(<CosmeticDetailModal isOpen item={{id: 'missing', category: 'avatars', name_en: 'Missing avatar'}} isRu={false} strings={getCosmeticsStrings('en')} onClose={() => {}} onOpenLightbox={open}/>);
    const preview = screen.getByRole('button', {name: 'Missing avatar'});
    expect(preview.getAttribute('aria-disabled')).toBe('true');
    expect(preview.getAttribute('tabindex')).toBe('-1');
    expect(preview.hasAttribute('aria-describedby')).toBe(false);
    expect(screen.queryByRole('tooltip', {hidden: true})).toBeNull();
    fireEvent.click(preview);
    fireEvent.keyDown(preview, {key: 'Enter'});
    expect(open).not.toHaveBeenCalled();
  });
  it('plays a ready animation when the details open and offers the GIF download', () => {
    const strings = getCosmeticsStrings('en');
    render(<CosmeticDetailModal isOpen item={item} isRu={false} strings={strings} onClose={() => {}} onOpenLightbox={() => {}}/>);
    expect(screen.getByAltText('Fixture sticker').getAttribute('src')).toBe(animation.webp);
    expect(screen.getByRole('button', {name: /Download GIF/})).toBeTruthy();
    fireEvent.error(screen.getByAltText('Fixture sticker'));
    expect(screen.getByAltText('Fixture sticker').getAttribute('src')).not.toBe(animation.webp);
  });
  it('retains known stickers/badges with missing pixels and shows an unavailable image without inventing rarity', () => {
    const badge = {id: 'missing', category: 'badges', name_en: 'Missing badge'};
    const {result} = renderHook(() => useCosmeticsCatalog({locale: 'en', initialData: {items: [badge]} as unknown as CosmeticsDataset}));
    expect(result.current.visibleItems).toHaveLength(1);
    render(<CosmeticCardItem item={badge} isRu strings={getCosmeticsStrings('ru')} onClick={() => {}}/>);
    expect(screen.getByRole('img', {name: 'Изображение недоступно'})).toBeTruthy();
    expect(screen.queryByText('SSR')).toBeNull();
  });
  it('Build account details play the avatar when opened and keep the GIF full view', () => {
    render(<ProfileCosmeticPreview animation={animation} name="Fixture avatar" locale="en"/>);
    expect(screen.getByAltText('Fixture avatar').getAttribute('src')).toBe(animation.webp);
    fireEvent.click(screen.getByRole('button', {name: 'Avatar · GIF'}));
    expect(screen.getByRole('button', {name: 'Download GIF'})).toBeTruthy();
  });
});
