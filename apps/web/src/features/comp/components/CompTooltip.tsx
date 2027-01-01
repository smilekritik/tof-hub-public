'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {GameRichText} from '@tof-hub/ui';
import { isSynthesisLabel } from '../format';
import styles from '../comp.module.css';
import tipStyles from './slot-tip.module.css';

export type TipEffect = {
  effect: string;
  elements?: { name: string; icon?: string }[];
};

function EffectText({ effect, elements }: TipEffect) {
  return (
    <>
      {effect}
      {elements?.map(({ name, icon }, index) => (
        <React.Fragment key={name}>
          {index ? " / " : " · "}
          <span className={tipStyles.element}>{icon && <img src={icon} alt="" />}{name}</span>
        </React.Fragment>
      ))}
    </>
  );
}

interface CompTipPayload extends Partial<TipEffect> {
  title?: string;
  subtitle?: string;
  advancement?: string;
  synthesis?: number;
  icon?: string;
  trait?: boolean;
  monochrome?: boolean;
  category?: string;
  attribute?: string;
  gain?: { value: string; label: string };
  contributions?: (TipEffect & { name: string; value: string })[];
  value?: string;
  desc?: string;
  rank?: number;
  sections?: CompTipPayload[];
  relic?: boolean;
}

export function slotTooltip(data: CompTipPayload) {
  return JSON.stringify(data);
}

export function relicTooltip(title:string, rank:number, quality:string | undefined, desc:string,
  effects:{level:number;desc:string}[], header: Pick<CompTipPayload, 'icon' | 'category' | 'value' | 'effect' | 'gain' | 'contributions'>) {
  return slotTooltip({
    ...header, title, relic:true,
    attribute:["R"+rank,quality].filter(Boolean).join(" · "),
    desc,
    sections:effects.filter(effect => effect.level <= rank).map(effect => ({
      subtitle:"R"+effect.level,desc:effect.desc
    })),
  });
}

function TipHeader({ data }: { data: CompTipPayload }) {
  return (
    <div className={tipStyles.source} data-encounter={data.monochrome || undefined} data-trait={data.trait || undefined}>
      {data.icon && <img src={data.icon} alt="" />}
      <div>
        <strong>{data.title}</strong>
        {data.subtitle}
        {data.advancement && <>{data.subtitle && " · "}<b className={tipStyles.advancement}>{data.advancement}</b></>}
        {data.synthesis && <> · <b className={styles.synthesisText}>S{data.synthesis}</b></>}
      </div>
      {(data.category || data.attribute) && (
        <div className={tipStyles.category}>
          {data.category && <b>{data.category}</b>}
          {data.attribute && <b className={isSynthesisLabel(data.attribute) ? styles.synthesisText : undefined}>{data.attribute}</b>}
        </div>
      )}
    </div>
  );
}

function position(box: HTMLDivElement, x: number, y: number) {
  const gap = 14;
  const rect = box.getBoundingClientRect();
  let left = x + gap;
  let top = y + gap;
  if (left + rect.width > window.innerWidth - 12) {
    left = x - rect.width - gap;
  }
  if (top + rect.height > window.innerHeight - 12) {
    top = y - rect.height - gap;
  }
  if (left < 10) left = 10;
  if (top < 10) top = Math.max(10, Math.min(y+gap,window.innerHeight-rect.height-10));
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

interface CompTooltipProps {
  /** Hide and suppress the tooltip while a modal or quick popover is open. */
  suppressed: boolean;
}

/**
 * Floating slot tooltip (parity with legacy #comp-tooltip).
 * Follows the mouse over any [data-comp-tip] element carrying a JSON payload
 * from slotTooltip. Suppressed on touch devices and while
 * the picker modal or a quick popover is open. The text is rendered by React (no HTML strings).
 */
export const CompTooltip: React.FC<CompTooltipProps> = ({ suppressed }) => {
  const ref = useRef<HTMLDivElement>(null);
  const suppressedRef = useRef(suppressed);
  suppressedRef.current = suppressed;
  const [tip, setTip] = useState<CompTipPayload | null>(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof document === 'undefined') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      (window.matchMedia('(hover: none)').matches || window.matchMedia('(pointer: coarse)').matches)
    ) {
      return;
    }

    const hide = () => setTip(null);

    let isTouchActive = false;
    const onTouchStart = () => {
      isTouchActive = true;
      hide();
    };
    const onTouchEnd = () => {
      window.setTimeout(() => {
        isTouchActive = false;
      }, 500);
    };
    const onPointerDown = (e: PointerEvent) => {
      hide();
      if (e.pointerType === 'touch') {
        isTouchActive = true;
        hide();
      }
    };
    const onMouseOver = (e: MouseEvent) => {
      if (isTouchActive) return;
      if ((e as PointerEvent).pointerType === 'touch') return;
      if (suppressedRef.current) return;
      const target = (e.target as Element | null)?.closest?.('[data-comp-tip]');
      if (target) {
        show(target, e.clientX, e.clientY);
      }
    };
    const onMouseOut = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest?.('[data-comp-tip]');
      if (target) hide();
    };
    const onMouseMove = (e: MouseEvent) => {
      const box = ref.current;
      pointer.current = { x: e.clientX, y: e.clientY };
      if (box && box.classList.contains(styles.tipVisible)) {
        position(box, e.clientX, e.clientY);
      }
    };

    function show(element: Element, x: number, y: number) {
      if (suppressedRef.current) return;
      const json = element.getAttribute('data-comp-tip');
      if (!json) return;
      try {
        const data = JSON.parse(json) as CompTipPayload;
        if (!data.title && !data.sections?.length) return;
        pointer.current = { x, y };
        setTip(data);
      } catch {
        /* A malformed payload shows no tooltip. */
      }
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    document.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    const focusTip = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.matches('[data-comp-tip]:focus-visible')) return;
      const { right, top } = target.getBoundingClientRect();
      show(target,right,top);
    };
    const escapeTip = (event: KeyboardEvent) => {
      if(event.key === 'Escape') hide();
    };
    document.addEventListener('focusin',focusTip);
    document.addEventListener('focusout',hide);
    document.addEventListener('keydown',escapeTip);
    document.addEventListener('scroll',hide,true);
    document.addEventListener('mouseover', onMouseOver);
    document.addEventListener('mouseout', onMouseOut);
    document.addEventListener('mousemove', onMouseMove);
    return () => {
      document.removeEventListener('touchstart', onTouchStart, { capture: true } as EventListenerOptions);
      document.removeEventListener('touchend', onTouchEnd, { capture: true } as EventListenerOptions);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin',focusTip);
      document.removeEventListener('focusout',hide);
      document.removeEventListener('keydown',escapeTip);
      document.removeEventListener('scroll',hide,true);
      document.removeEventListener('mouseover', onMouseOver);
      document.removeEventListener('mouseout', onMouseOut);
      document.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  // A modal or quick popover opening over the slot hides the tooltip.
  useEffect(() => {
    if (suppressed) setTip(null);
  }, [suppressed]);

  // Place the box once its new text is laid out.
  useLayoutEffect(() => {
    if (tip && ref.current) position(ref.current, pointer.current.x, pointer.current.y);
  }, [tip]);

  return (
    <div ref={ref} data-relic={tip?.relic} className={`${styles.compTooltip} ${tip ? styles.tipVisible : ''}`.trim()} role={tip ? 'tooltip' : undefined} aria-hidden={!tip}>
      {tip?.title && <TipHeader data={tip} />}
      {tip?.contributions && (
        <div className={tipStyles.contributions}>
          {tip.contributions.map(({ name, effect, elements, value }, i) => (
            <div key={i}>
              <span>{name && name + " · "}<span><EffectText effect={effect} elements={elements} /></span></span>
              <span aria-hidden="true">→</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}
      {tip?.gain && <div className={tipStyles.value} data-gain><b>{tip.gain.value}</b>{" "}{tip.gain.label}</div>}
      {tip?.value && <div className={tipStyles.value}><b className={isSynthesisLabel(tip.value) ? styles.synthesisText : undefined}>{tip.value}</b>{" "}{tip.effect && <EffectText effect={tip.effect} elements={tip.elements} />}</div>}
      {tip?.desc && <GameRichText className={styles.tipDesc} text={tip.desc} rank={tip.rank}/>}
      {tip?.sections?.map((section,index) => (
        <div key={index} className={tip.relic ? styles.tipRank : styles.tipSection}>
          {section.title ? <TipHeader data={section} /> : <b className={styles.tipSubtitle}>{section.subtitle}</b>}
          {section.desc && <GameRichText className={styles.tipDesc} text={section.desc} rank={section.rank}/>}
        </div>
      ))}
    </div>
  );
};
