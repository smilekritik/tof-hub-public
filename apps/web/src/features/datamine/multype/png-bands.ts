import { crc32 } from '@/lib/crc32';

function chunk(type: 'IHDR' | 'IDAT' | 'IEND', data: Uint8Array) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  view.setUint32(bytes.length - 4, crc32(bytes.subarray(4, -4)));
  return bytes;
}

// PNG uses a single zlib stream across all IDAT chunks. Only one strip of
// opaque pixels needs to be rasterized at a time, even for the full scan.
export async function encodeBands(
  width: number, height: number,
  paint: (y: number, rows: number) => Uint8ClampedArray,
) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2], 8); // 8 bits per channel, RGB
  const parts: BlobPart[] = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
  ];
  let y = 0, lastPaint = performance.now();
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      // The compressor can drain synchronously. Give the browser time to
      // repaint progress and handle input even on a long, mostly blank grid.
      if (performance.now() - lastPaint > 50) {
        await new Promise(resolve => setTimeout(resolve, 0));
        lastPaint = performance.now();
      }
      const rows = Math.min(height - y, Math.max(1, Math.floor(2_000_000 / width)));
      const pixels = paint(y, rows);
      if (pixels.length !== rows * width * 4) throw new Error('Invalid PNG band');
      const rgb = new Uint8Array((1 + width * 3) * rows);
      let src = 0, dest = 0;
      for (let row = 0; row < rows; row++) {
        dest++; // filter byte 0 (unfiltered)
        const end = src + width * 4;
        while (src < end) {
          rgb[dest++] = pixels[src++];
          rgb[dest++] = pixels[src++];
          rgb[dest++] = pixels[src++];
          src++;
        }
      }
      controller.enqueue(rgb);
      y += rows;
      if (y === height) controller.close();
    },
  });
  const compressed = stream.pipeThrough(new CompressionStream('deflate')).getReader();
  for (;;) {
    const {value, done} = await compressed.read();
    if (done) break;
    parts.push(chunk('IDAT', value));
  }
  parts.push(chunk('IEND', new Uint8Array()));
  return new Blob(parts, {type: 'image/png'});
}
