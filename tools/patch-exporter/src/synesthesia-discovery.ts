import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Known Global releases and two unused localization families. This list
// suppresses notifications only. It never grants stages to a weapon.
const known = new Set(["fan_superpower", "queen_superpower", "asuka_physic", "ayanamirei_thunder"]);
type Pending = { id: string; delivered: boolean };
export async function discoverSynesthesia(
  raw: string,
  reports: string,
  env: NodeJS.ProcessEnv = process.env,
  send: typeof fetch = fetch,
  stateDir = path.join(process.cwd(), "ignore", "multype"),
) {
  const found = new Map<string, Set<string>>();
  const languages: string[] = [];
  for (const locale of ["en", "ru"]) {
    const file = path.join(raw, "Hotta/Content/Localization/Game", locale, "Game.json");
    if (!fs.existsSync(file)) continue;
    const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    languages.push(locale);
    for (const namespace of ["WeaponSensualityDes_Overseas", "WeaponSensualityDes"]) {
      for (const [key, value] of Object.entries(data[namespace] ?? {})) {
        const id = /^([\w-]+)_Sensuality_Level\d+_Des$/i.exec(key)?.[1]?.toLowerCase();
        if (!id || known.has(id) || typeof value !== "string" || !value.trim()) continue;
        if (!found.has(id)) found.set(id, new Set());
        found.get(id)!.add(locale + "/" + namespace + "/" + key);
      }
    }
  }
  const stateFile = path.join(stateDir, "synesthesia-alerts.json");
  const state = new Map<string, Pending>(
    fs.existsSync(stateFile)
      ? Object.entries(JSON.parse(fs.readFileSync(stateFile, "utf8")) as Record<string, Pending>)
      : [],
  );
  const save = () => {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(Object.fromEntries(state), null, 2) + "\n");
  };
  const report = {
    languages,
    candidates: [...found].map(([weapon, keys]) => ({
      weapon,
      keys: [...keys].sort(),
      notification: "pending",
    })),
  };
  const secret = env.TELEGRAM_RELAY_SECRET;
  for (const row of report.candidates) {
    const event = state.get(row.weapon) ?? { id: randomUUID(), delivered: false };
    if (!state.has(row.weapon)) {
      state.set(row.weapon, event);
      save();
    }
    if (event.delivered) {
      row.notification = "already sent";
      continue;
    }
    if (!secret || secret.length < 32 || !env.TELEGRAM_MODE || env.TELEGRAM_MODE === "off")
      continue;
    const endpoint =
      env.TELEGRAM_MODE === "relay"
        ? env.TELEGRAM_RELAY_URL
        : (env.API_INTERNAL_URL ?? "http://127.0.0.1:3001/api/v1").replace(/\/$/, "") +
          "/notifications/relay";
    if (!endpoint) continue;
    try {
      const response = await send(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
        body: JSON.stringify({
          id: event.id,
          environment: env.NODE_ENV === "production" ? "normal" : "local",
          category: "errors",
          type: "error",
          at: new Date().toISOString(),
          source: "Multype scan",
          code: "NEW_SYNESTHESIA",
          message: (
            "Новый кандидат на синтез: " +
            row.weapon +
            ". Проверьте synesthesia-discovery.json. Доступность в игре не подтверждена."
          ).slice(0, 1000),
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        event.delivered = true;
        row.notification = "accepted";
        save();
      }
    } catch {
      /* Keep the same event ID for a retry on the next scan. */
    }
  }
  fs.mkdirSync(reports, { recursive: true });
  fs.writeFileSync(
    path.join(reports, "synesthesia-discovery.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}
