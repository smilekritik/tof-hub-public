import type { Locale } from "@tof-hub/i18n";
import type { GameRichTextOptions } from "@tof-hub/ui";
import { useBuffHints } from "../../simulacra/utils/buff-hints";
import { formatRichTextHtml } from "./format-rich-text";
import styles from "./buff-description.module.css";

type Props = GameRichTextOptions & {
  locale: Locale;
  source?: string;
  text: string;
  className?: string;
};

export function BuffDescription({ locale, source, text, className = "", ...options }: Props) {
  const annotate = useBuffHints(locale, Boolean(source));
  const html = formatRichTextHtml(text, options);
  if (!html) return null;
  return <div className={`game-rich-text ${styles.description} ${className}`}
    dangerouslySetInnerHTML={{ __html: source ? annotate(html, source) : html }} />;
}
