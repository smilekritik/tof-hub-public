export function stripJsonExtension(valueKey: string): string {
  return String(valueKey || "").replace(/\.json$/i, "");
}

export function canonicalizeValueBaseKey(valueBaseKey: string): string {
  return String(valueBaseKey || "")
    .replace(/_(Level|Lvl|Lv)0*\d+(?=_|$)/gi, "")
    .replace(/__+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function composeSubRenameKey(mainKey: string, subKey: string): string {
  return `${mainKey}::${subKey}`;
}

export function composeValueRenameKey(mainKey: string, subKey: string, valueKey: string): string {
  return `${mainKey}::${subKey}::${valueKey}`;
}

export function composeGroupRenameKey(
  mainKey: string,
  subKey: string,
  canonicalValueBaseKey: string,
): string {
  return `${mainKey}::${subKey}::${canonicalValueBaseKey}`;
}

export interface RenamesDict {
  mainRenames?: Record<string, string>;
  subRenames?: Record<string, string>;
  valueRenames?: Record<string, string>;
  groupRenames?: Record<string, string>;
}

export function resolveValueRename(
  renames: RenamesDict,
  mainKey: string,
  subKey: string,
  valueKey: string,
): { rename: string; renameSource: "exact" | "group" | "" } {
  const cleanValueKey = valueKey.trim();
  const valueRenameKey = composeValueRenameKey(mainKey, subKey, cleanValueKey);
  const valueBaseKey = stripJsonExtension(cleanValueKey);
  const canonicalBaseKey = canonicalizeValueBaseKey(valueBaseKey);
  const groupRenameKey = composeGroupRenameKey(mainKey, subKey, canonicalBaseKey);

  const contextualExact = renames.valueRenames?.[valueRenameKey] || "";
  const globalExact = renames.valueRenames?.[cleanValueKey] || "";
  const exact = contextualExact || globalExact;

  if (exact) {
    return { rename: exact, renameSource: "exact" };
  }

  const group = renames.groupRenames?.[groupRenameKey] || "";
  if (group) {
    return { rename: group, renameSource: "group" };
  }

  return { rename: "", renameSource: "" };
}
