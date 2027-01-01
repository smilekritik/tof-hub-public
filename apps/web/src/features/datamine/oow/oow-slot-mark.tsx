import styles from "./oow-slot-mark.module.css";

export function OowSlotMark({slot, label}: {slot: string | number; label?: string}) {
  return (
    <span
      className={`${styles.slotMark} ${styles[`slotMarkType${slot}`] || ""}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <span key={index} className={`${styles.slotMarkDot} ${styles[`slotMarkDot${index + 1}`] || ""}`} />
      ))}
    </span>
  );
}
