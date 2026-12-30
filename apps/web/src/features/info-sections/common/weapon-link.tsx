"use client";
import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useSortListbox, useDismiss } from "@tof-hub/ui";
import type { Locale } from "@tof-hub/i18n";
import { localeText } from "@/lib/i18n/text";
import styles from "./weapon-skill-choices.module.css";

export type LinkPlayer = { name: string; number: number; icon?: string; role: string };
export type WeaponLinkOptions = { recipient: string; options: string[] };
export function WeaponLink({
  link,
  person,
  owner,
  onChange,
  disabled,
  locale,
}: {
  link: WeaponLinkOptions;
  person: (id: string) => LinkPlayer;
  owner: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  locale: Locale;
}) {
  const title = localeText(locale)("Link", "Связь");
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const options = link.options.map((value) => {
    const player = person(value);
    return { value, label: player.name, player };
  });
  const selected = options.find((o) => o.value === link.recipient)?.player;
  const { isOpen, focusedIndex, setOpen, handleTriggerKeyDown, handleMenuKeyDown, commitOption } =
    useSortListbox({
      options,
      value: link.recipient,
      disabled,
      onChange,
    });
  useDismiss({ refs: [button, menu], enabled: isOpen, onDismiss: () => setOpen(false) });
  useLayoutEffect(() => {
    const panel = menu.current;
    const trigger = button.current;
    if (!isOpen || !panel || !trigger) return;
    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const above = rect.top - 72;
      const below = window.innerHeight - rect.bottom - 16;
      const flip = below < panel.scrollHeight && above > below;
      panel.style.maxHeight = Math.max(80, flip ? above : below) + "px";
      panel.style.top = (flip ? rect.top - panel.offsetHeight - 5 : rect.bottom + 5) + "px";
      panel.style.left =
        Math.max(
          8,
          Math.min(rect.left, document.documentElement.clientWidth - panel.offsetWidth - 8),
        ) + "px";
    };
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [isOpen, options.length]);
  useLayoutEffect(() => {
    if (isOpen)
      menu.current
        ?.querySelector<HTMLElement>('[data-focus="true"]')
        ?.scrollIntoView?.({ block: "nearest" });
  }, [isOpen, focusedIndex]);
  const label = title + " · " + owner;
  return (
    <>
      <button
        type="button"
        ref={button}
        className={styles.link}
        disabled={disabled}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        aria-activedescendant={isOpen && focusedIndex >= 0 ? id + "-" + focusedIndex : undefined}
        onClick={() => setOpen(!isOpen, "selected")}
        onKeyDown={isOpen ? handleMenuKeyDown : handleTriggerKeyDown}
        onBlur={(e) => {
          if (!menu.current?.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19" />
        </svg>
        {selected?.icon && <img width="14" height="14" src={selected.icon} alt="" />}
        <span>{selected?.name || title}</span>
      </button>
      {isOpen &&
        createPortal(
          <div
            id={id}
            role="listbox"
            ref={menu}
            className={styles.linkMenu}
            aria-label={label}
            onMouseDown={(event) => event.preventDefault()}
          >
            <div className={styles.linkTitle} aria-hidden="true">
              {title}
              <span>{owner}</span>
            </div>
            {options.map((option, i) => {
              const { value, player } = option;
              const checked = value === link.recipient;
              return (
                <div
                  key={value}
                  id={id + "-" + i}
                  role="option"
                  aria-selected={checked}
                  className={styles.linkOption}
                  data-focus={focusedIndex === i}
                  onClick={() => commitOption(option)}
                >
                  <span className={styles.linkIndex}>{String(player.number).padStart(2, "0")}</span>
                  {player.icon ? <img width="20" height="20" src={player.icon} alt="" /> : <span />}
                  <span className={styles.linkName}>
                    {player.name}
                    <small>{player.role}</small>
                  </span>
                  {checked && (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m3 8 3.25 3.25L13 4.5" />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
