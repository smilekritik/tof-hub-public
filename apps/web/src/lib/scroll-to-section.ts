/** Align a tool section below the responsive site header. */
export function scrollToSection(section: HTMLElement | null, options: {
  durationMs?: number;
  onlyIfOutside?: boolean;
  block?: 'start' | 'center';
  extraInset?: number;
  onAnimationEnd?: () => void;
} = {}) {
  const noop=()=>{};
  if (!section) return noop;
  const header = document.querySelector<HTMLElement>('[data-site-header]');
  const inset = Math.max(0, header?.getBoundingClientRect().bottom ?? 0) + (options.extraInset ?? 0);
  const bounds=section.getBoundingClientRect();
  if(options.onlyIfOutside&&bounds.top>=inset&&bounds.bottom<=window.innerHeight)return noop;
  const target=()=>{
    const rect=section.getBoundingClientRect();
    const offset=options.block==='center'?inset+(window.innerHeight-inset-rect.height)/2:inset;
    return Math.min(Math.max(0,document.documentElement.scrollHeight-window.innerHeight),Math.max(0,window.scrollY+rect.top-offset));
  };
  const top=target();
  if(options.durationMs!==undefined) {
    const start=window.scrollY,distance=top-start;
    if(Math.abs(distance)<1) {
      options.onAnimationEnd?.();
      return noop;
    }
    const duration = Math.max(1, options.durationMs);
    let previous: number | undefined;
    let elapsed = 0;
    let frame=0;
    const cancel=()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('wheel',finish);
      window.removeEventListener('touchstart',finish);
      window.removeEventListener('keydown',finish);
    };
    const finish = () => {
      cancel();
      options.onAnimationEnd?.();
    };
    const step=(now: number)=>{
      // Rendering a new table can stall the first few frames. Don't skip the
      // animation while the browser is busy mounting or measuring those rows.
      elapsed += Math.min(34, now - (previous ?? now));
      previous = now;
      const progress = Math.min(1, elapsed / duration);
      const eased = progress * progress * (3 - 2 * progress);
      // content-visibility can refine preceding row heights while the viewport approaches the target.
      window.scrollTo({top:start+(target()-start)*eased,behavior:'instant'});
      if(progress<1)frame=requestAnimationFrame(step);else finish();
    };
    window.addEventListener('wheel',finish,{passive:true});
    window.addEventListener('touchstart',finish,{passive:true});
    window.addEventListener('keydown',finish);
    frame=requestAnimationFrame(step);
    return cancel;
  }
  window.scrollTo({
    top,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  return noop;
}
