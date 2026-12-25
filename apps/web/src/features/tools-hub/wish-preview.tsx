'use client';
import { useState } from 'react';
import type { CompCatalogView } from '@tof-hub/game-domain';
import { gameAsset } from '@tof-hub/game-assets';
import { localized } from '@tof-hub/i18n';
import Link from 'next/link';
import { RailGlyph } from '@/components/tool-rail/tool-rail';
import type { HubSummary } from '@/lib/hub-summary';
import { hubText } from '@/lib/hub-summary';
import { useI18n } from '@/lib/i18n';
import { localeText } from '@/lib/i18n/text';
import type { ToolsHubCopy } from './copy';
import { ToolPanel } from './panel';
import styles from './wish-preview.module.css';

export interface WishOrder { weapon: boolean; pity: number; name: NonNullable<CompCatalogView['weapons']>[number]['name']; icon: string | null }
const shortcuts = [['history', 'history'], ['overview', 'equipment'], ['simulation', 'simulation']] as const;

function Arrow() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>;
}
export function WishPreview({ banner, orders, copy }: { banner: HubSummary['tools']['wish']; orders: WishOrder[]; copy: ToolsHubCopy }) {
  const { locale } = useI18n(), t = localeText(locale);
  const [selectedWeapon, choose] = useState(orders[0]?.weapon ?? true); const prize = orders.find(order => order.weapon === selectedWeapon) ?? orders[0];
  return <ToolPanel className={styles.hero} id="wish" title={hubText(banner?.name, locale) || copy.wish.title}
    description={t('See your pull stats by banner, track pity and plan ahead.', 'Статистика ваших круток по баннерам, отслеживание гаранта и планирование будущих круток.')}
    footer={<div className={styles.footer}><Link href="/tools/wish/" prefetch={false} className={styles.action}>{t('Open tracker', 'Открыть трекер')}<Arrow/></Link></div>}>
    <div className={styles.art} aria-hidden="true">{banner?.background && <img className={styles.back} src={banner.background} alt=""/>}{banner?.image && <img className={styles.char} src={banner.image} alt=""/>}</div>
    {prize && <div className={styles.orders}>
      <div className={styles.choices} role="group" aria-label={t('Order type', 'Тип заказа')}>
        {orders.map(order => <button type="button" key={String(order.weapon)} aria-pressed={order === prize} onClick={() => choose(order.weapon)}>{order.weapon ? t('Weapons', 'Оружие') : t('Matrices', 'Матрицы')}</button>)}
      </div>
      <div className={styles.prize}>{prize.icon && <img src={gameAsset(prize.icon)} alt=""/>}<div><b>{localized(prize.name, locale)}</b><span>{t('SSR pity every', 'Гарант SSR каждые')} <strong>{prize.pity}</strong> {t('pulls', 'круток')}</span></div></div>
    </div>}
    <nav aria-label={copy.wish.shortcutsLabel} className={styles.shortcuts}>{shortcuts.map(([id, icon]) => <Link key={id} href={'/tools/wish/?tab=' + id} prefetch={false}><RailGlyph name={icon}/><span><b>{copy.wish.shortcuts[id].title}</b><small>{copy.wish.shortcuts[id].description}</small></span><Arrow/></Link>)}</nav>
  </ToolPanel>;
}
