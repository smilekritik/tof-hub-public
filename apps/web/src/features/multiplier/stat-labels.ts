import type { BuffLine, BuffStat } from "@tof-hub/game-domain";
import { localeText } from "@/lib/i18n/text";
import { buffElementScope } from "../datamine/multype/multype-labels";

// Each calculated line appears once, even when several files or elements point to it.
export function multiplierColumn(row: BuffLine, element: string) {
  if (row.damageColumn) return row.damageColumn.split("::");
  const links = row.rule.links ?? [];
  const scope = (row.statElement ?? element).toLowerCase();
  const matching = links.filter(([, attr]) => buffElementScope([attr], "en")[0]?.id === scope);
  const candidates = matching.length ? matching : links;
  const first = candidates[0];
  if (first && candidates.every(([m, a]) => m === first[0] && a === first[1])) return first;
  return ["", row.rule.stat];
}

export function multiplierStatLabels(locale: string): Record<BuffStat, string> {
  const t = localeText(locale);
  return {
    ignore: t("Personal ignore", "Личный игнор"),
    shred: t("Enemy RES reduction", "Снижение RES цели"),
    atk: t("Element ATK", "Стихийная ATK"),
    common: t("Universal base ATK", "Общая белая ATK"),
    flatAtk: t("Flat base ATK", "Базовая ATK, ед."),
    postAtk: t("ATK after bonuses", "АТК после бонусов"),
    final: t("Final damage", "Финальный урон"),
    elemental: t("Elemental damage", "Стихийный урон"),
    taken: t("Damage taken by enemy", "Урон по цели"),
    unknown: t("Unverified", "Без расчёта"),
    hitIgnore: t("Ignore for this hit only", "Игнор только для этого удара"),
    shieldIgnore: t("Shield damage reduction ignored", "Игнор снижения урона щитом"),
    critRate: t("Crit rate", "Шанс крита"),
    critDamage: t("Crit damage", "Критический урон"),
    critShred: t("Enemy crit resistance reduction", "Снижение сопротивления критам цели"),
    critIgnore: t("Crit resistance ignored", "Игнор сопротивления критам"),
    enemyAtk: t("Enemy ATK reduction", "Снижение ATK цели"),
  };
}
