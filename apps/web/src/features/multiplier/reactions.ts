import type { BuffRule } from "@tof-hub/game-domain";

export function matchesReaction(rule: BuffRule, elements?: readonly string[]) {
  return !!rule.elements?.length && rule.elements.every(element => elements?.includes(element));
}

export function reactionProvider(rule: BuffRule, weapon: {
  elements: string[];
  selectableElements?: { elements: string[] }[];
}) {
  return matchesReaction(rule, weapon.elements) ||
    weapon.selectableElements?.some(form => matchesReaction(rule, form.elements)) === true;
}

export function reactionPercent(rule: BuffRule, grouped: boolean) {
  return rule.pct + (grouped ? rule.reaction?.teamBonus ?? 0 : 0);
}
