import { expect, it } from "vitest";
import type { SimulacraDatasetItemRaw } from "@tof-hub/contracts";
import { SUPPORTED_LOCALES } from "@tof-hub/i18n";
import index from "../../../../public/game-data/runtime/simulacra-buffs.json";
import snapshot from "../../datamine/multype/generated/snapshot.json";
import { attributeLabel, categoryLabel } from "../../datamine/multype/multype-labels";
import { buffColumnLabels, makeBuffHints } from "./buff-hints";
import { formatRichText } from "./format-rich-text";
import { formatGameRichText } from "@tof-hub/ui";
import { getCleanPassives } from "./skill-scaling";

it("adds linked A0 effects only to Gacha and keeps the existing Volt resonance", () => {
  const roster = Object.keys(index.passives);
  expect(roster).toEqual(expect.arrayContaining(["xinghuan", "ling", "kekelite"]));
  expect(roster).not.toContain("avatar06");
  const hero = {id: "xinghuan", weapon: {skills: {passives: []}}} as unknown as SimulacraDatasetItemRaw;
  const [aura] = getCleanPassives(hero, "en");
  expect(aura.description).toMatch(/Benediction.*team.*5% physical ATK/);
  expect(makeBuffHints(index.hints, "en")(formatRichText(aura.description), aura.buffKey)).toContain("data-hint=");
  expect(getCleanPassives({...hero, edition:"mmo"})).toEqual([]);
});

it("labels selected matrix ranks and relic increments without tagging unrelated percentages", () => {
  const annotate = makeBuffHints(index.hints, "en");
  for (const [rank, pct] of [28, 30, 32, 34].entries()) {
    const html = annotate(formatGameRichText("28%/30%/32%/34%", {rank}), "matrix/Suit_SSR73/2pc/" + rank);
    expect(html.match(/data-hint=/g)).toHaveLength(1);
    expect(html).toContain('class="sim-num-hl">' + pct + '%');
  }
  const relic = annotate(formatGameRichText("6% and 15%"), "relic/artifact_ssr_025/star/5");
  expect(relic).toMatch(/data-hint=[^>]*>6%/);
  expect(relic).not.toMatch(/data-hint=[^>]*>15%/);
});

it("distinguishes Icefrost damage taken from the equal slow percentage at every rank", () => {
  for (const locale of ["en", "ru"] as const) {
    const annotate = makeBuffHints(index.hints, locale);
    for (const rank of [0, 1, 2, 3]) {
      const html = annotate(formatGameRichText("5% / slow. Icefrost 5%"), "matrix/suit_SSR17/2pc/" + rank);
      const [slow, damage] = html.split("Icefrost");
      expect(slow).not.toContain("data-hint=");
      expect(damage).toContain("data-hint=");
    }
  }
});

it("reports Gacha weapons with no mapped advancement or skill when the snapshot changes", () => {
  const mapped = new Set(Object.keys(index.hints)
    .filter(key => /^weapon\/[^/]+\/(?:a[1-6]$|skill\/)/.test(key))
    .map(key => key.split("/")[1]));
  const missing = Object.keys(index.sources)
    .filter(owner => owner.startsWith("simulacra/gacha:"))
    .filter(owner => !mapped.has(owner.split(":")[1].toLowerCase()));
  expect(missing).toEqual([]);
});

it("keeps the displayed module and multiplier pair unique across the generated catalog", () => {
  const hints: Parameters<typeof makeBuffHints>[0] = index.hints;
  const sources: Record<string, Record<string, Record<string, string[]>>> = index.sources;
  for (const locale of SUPPORTED_LOCALES) {
    const labels = buffColumnLabels(locale);
    const seen = new Map<string, string>();
    function check(module: string, label: string, attributes: string[]) {
      const name = categoryLabel(module, locale) + " → " + label;
      const key = module + "::" + [...new Set(attributes)].sort().join(",");
      const previous = seen.get(name);
      if (previous && previous !== key) throw Error(`${locale} ${name} maps to both ${previous} and ${key}`);
      seen.set(name, key);
    }
    for (const [module, columns] of Object.entries(snapshot.mapping)) {
      for (const attribute of Object.keys(columns)) check(module, attributeLabel(module, attribute, locale), [attribute]);
    }
    for (const slots of Object.values(sources)) {
      for (const modules of Object.values(slots)) {
        for (const [module, attributes] of Object.entries(modules)) {
          for (const attribute of attributes) check(module, attributeLabel(module, attribute, locale), [attribute]);
        }
      }
    }
    for (const source of Object.values(hints)) {
      const effects = Object.keys(source).map(Number).filter(Number.isFinite).map(pct => source[pct]);
      for (const positions of Object.values(source.positions ?? {})) {
        for (const effect of Object.values(positions).flat()) if (effect) effects.push({ [effect.module]: effect.columns });
      }
      for (const effect of effects) {
        for (const [module, columns] of Object.entries(effect)) {
          check(module, labels(module, columns), Object.values(columns).flat());
        }
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  }
});

it("does not label the shield and ignore as a shared repeated bonus", () => {
  const annotate = makeBuffHints(index.hints, "en");
  const lana = annotate(formatRichText("30% ignore and 30% HP shield"), "weapon/lana/A5");
  expect(lana.match(/data-hint=/g)).toHaveLength(1);
  expect(lana).toContain('data-hint="No module → Personal ignore"');
  expect(lana).toContain('and <span class="sim-num-hl">30%</span> HP shield');
  expect(annotate(formatRichText("2% and 2%"), "weapon/nemesisbs/A3").match(/data-hint=/g)).toHaveLength(2);
});

it("separates the two incoming damage columns on Ene A6 and checks the visible count", () => {
  const annotate = makeBuffHints(index.hints, "en");
  const html = annotate(formatRichText("10% damage to targets and 10% frost damage"), "weapon/ene/A6");
  expect([...html.matchAll(/data-hint="([^"]+)"/g)].map(m => m[1])).toEqual([
    "No module → Final damage taken", "No module → Frost debuff",
  ]);
  expect(annotate(formatRichText("10%"), "weapon/ene/A6")).not.toContain("data-hint=");
});

it("shows the normal attack step and cap as trait damage without treating the HP threshold as a buff", () => {
  const annotate = makeBuffHints(index.hints, "en");
  const yan = annotate(formatRichText("18% final, below 80% HP deal 10% physical, normals 20% up to 40%"), "trait/yanmiao/trait/4000");
  expect(yan.match(/data-hint="Traits → Final damage"/g)).toHaveLength(3);
  expect(yan).toContain('<span class="sim-num-hl">80%</span>');
  expect(yan).toContain('data-hint="Traits → Elemental damage · Physical"');
  const zeke = annotate(formatRichText("12% final and 30% normal attack damage"), "trait/zeke/trait/1200");
  expect(zeke.match(/data-hint="Traits → Final damage"/g)).toHaveLength(2);
});

it.each([[1200, 13], [4000, 18]])("keeps Yu Lan's Fighting Spirit separate from the shared trait modifier at %i", (level, base) => {
  const hints = makeBuffHints(index.hints, "en")(
    formatRichText(`${base}% base, 7% Martial Artist, 9% Fighting Spirit, 8% frost`),
    "trait/yulan/trait/" + level,
  );
  expect(hints.match(/data-hint="Traits → Final damage"/g)).toHaveLength(2);
  expect(hints).toMatch(/data-hint="No module → Normal"[^>]*>9%/);
  expect(hints).toMatch(/data-hint="Traits → Elemental damage · Frost"[^>]*>8%/);
});
