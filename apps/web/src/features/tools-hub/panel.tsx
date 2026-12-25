import type { ReactNode } from 'react';
import Link from 'next/link';
import styles from './panel.module.css';

export function ToolFooter({ href, label, children }: { href: string; label: string; children?: ReactNode }) {
  return <div className={styles.footer}><Link href={href} prefetch={false} className={styles.action}>{label}<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></Link>{children}</div>;
}

export function ToolPanel({ id, title, description, footer, className = '', children }: {
  id: string; title: string; description?: string; footer?: ReactNode; className?: string; children: ReactNode;
}) {
  return <article data-hub-card={id} className={styles.panel + ' ' + className}>
    <header className={styles.intro}><h2>{title}</h2>{description && <p>{description}</p>}</header>
    {children}{footer}
  </article>;
}
