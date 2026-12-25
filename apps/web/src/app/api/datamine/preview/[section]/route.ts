import { normalizeLocale } from "@tof-hub/i18n";
import { loadReferencePreview } from "@/features/datamine/cards/reference-preview-server";
import type { ReferenceSection } from "@/features/datamine/cards/reference-preview-contract";

const sections = new Set<ReferenceSection>([
  "gear",
  "suppressor",
  "enhancement",
  "brainfield",
  "multype",
]);
export async function GET(request: Request, { params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!sections.has(section as ReferenceSection))
    return Response.json({ error: "Unknown preview" }, { status: 404 });
  const query = new URL(request.url).searchParams;
  const locale = normalizeLocale(query.get("locale"), "en"),
    mode = query.get("server") === "mmo" ? "mmo" : "gacha";
  try {
    const data = await loadReferencePreview(section as ReferenceSection, locale, mode);
    return data
      ? Response.json(data, { headers: { "Cache-Control": "public, max-age=60" } })
      : Response.json(
          { error: "Preview data unavailable" },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        );
  } catch {
    return Response.json(
      { error: "Preview data unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
