const fs = require('node:fs');
const path = require('node:path');

/**
 * Build a deterministic resolver for circular character portraits from the
 * raw export or converted media manifest. Returns a WebP path relative to the game-assets root.
 */
function createMatrixTraitIconResolver(assets, rawRoot) {
  const exported = new Map();

  // Normalization precedes conversion. Resolve from this patch so the media
  // exporter sees the references even when there is no previous manifest.
  const folder = 'Hotta/Content/Resources/Icon/Matrix';
  const dir = rawRoot && path.join(rawRoot, folder);
  const paths = dir && fs.existsSync(dir)
    ? fs.readdirSync(dir, {withFileTypes: true})
        .filter(file => file.isFile() && /\.png$/i.test(file.name))
        .map(file => folder + '/' + file.name)
    : (Array.isArray(assets) ? assets : [])
        .filter(asset => asset?.status === 'converted' && typeof asset.relativePath === 'string')
        .map(asset => asset.relativePath.replace(/\\/g, '/'));

  for (const relativePath of paths) {
    if (!/^Hotta\/Content\/Resources\/Icon\/Matrix\/[^/]+\.(png|webp)$/i.test(relativePath)) continue;

    const stem = path.posix.basename(relativePath).replace(/\.(?:png|webp)$/i, '').toLowerCase();
    if (!stem) continue;

    const webpPath = relativePath.replace(/\.(?:png|webp)$/i, '.webp');
    // Prefer the canonical-size image over its optional _2x variant.
    if (!exported.has(stem) || !/_2x$/i.test(stem)) exported.set(stem, webpPath);
  }

  return (character) => {
    const candidates = [
      character?.avatar_id,
      typeof character?.weapon_id === 'string' ? character.weapon_id.split('_')[0] : null,
      typeof character?.id === 'string' ? character.id.replace(/-mmo$/i, '') : null,
    ]
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => value.trim().toLowerCase());

    for (const candidate of candidates) {
      const exact = exported.get(candidate);
      if (exact) return exact;
      const highResolution = exported.get(`${candidate}_2x`);
      if (highResolution) return highResolution;
    }

    return null;
  };
}

module.exports = { createMatrixTraitIconResolver };
