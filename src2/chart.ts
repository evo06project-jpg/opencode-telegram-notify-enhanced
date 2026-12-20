/**
 * Dependency-free bar chart → PNG.
 *
 * Telegram accepts photos, not SVG, and the plugin ships without image
 * libraries. A minimal encoder (RGB, 8 bit, filter 0) plus `node:zlib` is
 * enough for a clean 7-day spend chart. Labels are unnecessary: the caption
 * carries the numbers, the bars carry the shape.
 */

import { deflateSync } from "node:zlib";

export interface ChartBar {
  label: string;
  cost: number;
}

export interface ChartOptions {
  width?: number;
  height?: number;
  /** Background, draw order: card → grid → bars → baseline. */
  background?: [number, number, number];
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** Encode a raw RGB canvas (row-major, 3 bytes per pixel) as a PNG file. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour RGB
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  // Each scanline is prefixed with filter type 0.
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1
    );
  }

  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function mix(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Bar chart of per-day spend. Empty input renders an axis-only card. */
export function renderBarChart(bars: ChartBar[], options: ChartOptions = {}): Buffer {
  const width = Math.max(120, Math.round(options.width ?? 720));
  const height = Math.max(80, Math.round(options.height ?? 360));
  const bg = options.background ?? [248, 250, 252];
  const pixels = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    pixels[i * 3] = bg[0];
    pixels[i * 3 + 1] = bg[1];
    pixels[i * 3 + 2] = bg[2];
  }

  const set = (x: number, y: number, r: number, g: number, b: number): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const offset = (y * width + x) * 3;
    pixels[offset] = r;
    pixels[offset + 1] = g;
    pixels[offset + 2] = b;
  };
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number
  ): void => {
    for (let yy = y; yy < y + h; yy += 1) {
      for (let xx = x; xx < x + w; xx += 1) set(xx, yy, r, g, b);
    }
  };

  const pad = Math.round(width * 0.04);
  const plotTop = pad;
  const plotBottom = height - pad;
  const plotLeft = pad;
  const plotRight = width - pad;
  const plotHeight = Math.max(1, plotBottom - plotTop);
  const plotWidth = Math.max(1, plotRight - plotLeft);

  // Horizontal grid at 25 / 50 / 75 / 100%.
  for (let step = 1; step <= 4; step += 1) {
    const y = plotBottom - Math.round((plotHeight * step) / 4);
    rect(plotLeft, y, plotWidth, 1, 226, 232, 240);
  }
  // Baseline.
  rect(plotLeft, plotBottom, plotWidth, 2, 148, 163, 184);

  const max = Math.max(...bars.map((bar) => Math.max(0, bar.cost)), 0);
  const gap = Math.max(3, Math.round(plotWidth * 0.015));
  const slot = bars.length > 0 ? plotWidth / bars.length : plotWidth;
  const barWidth = Math.max(2, Math.floor(slot - gap));

  bars.forEach((bar, index) => {
    const value = Math.max(0, bar.cost);
    if (value <= 0 || max <= 0) return;
    const barHeight = Math.max(3, Math.round((value / max) * (plotHeight - 2)));
    const x = Math.round(plotLeft + index * slot + gap / 2);
    const y = plotBottom - barHeight;
    const t = Math.min(1, value / max);
    // Green → blue gradient by value; the peak bar is amber.
    const peak = value === max;
    const r = peak ? 245 : mix(34, 14, t);
    const g = peak ? 158 : mix(197, 165, t);
    const b = peak ? 11 : mix(94, 233, t);
    rect(x, y, Math.min(barWidth, plotRight - x), barHeight, r, g, b);
    // Two-pixel cap makes the top edge crisp on dark clients.
    rect(x, y, Math.min(barWidth, plotRight - x), Math.min(2, barHeight), 255, 255, 255);
  });

  return encodePng(width, height, pixels);
}
