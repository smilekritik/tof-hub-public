// Canvas and exported SVGs need literal colours, independent of page CSS.
export function chartPalette(dark: boolean) {
  const plotBg = dark ? '#151922' : '#e9edf3';
  const text = dark ? '#edf1f7' : '#202939';
  return {
    // Preserve the line colour while giving its small labels enough contrast.
    label: (color: string) => dark ? color : `color-mix(in srgb, ${color} 50%, #101625)`,
    plotBg, text, title: text, halo: plotBg, pointStroke: plotBg,
    axis: dark ? '#acb6c8' : '#48556a',
    grid: dark ? '#292f3a' : '#d3dae4',
    gridMajor: dark ? '#353d4b' : '#c5cdd9',
    baseline: dark ? '#505a6c' : '#a5b0c0',
  };
}
