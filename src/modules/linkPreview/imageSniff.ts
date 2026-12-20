import { sniffRaster, type RasterMime } from "../../shared/rasterImage.js";

export type ImageMime = RasterMime | "image/svg+xml";

// An SVG shown through <img> cannot run script or load anything, that is what keeps it safe. These checks are a
// second layer that turns obvious abuse into "not shown". Text is matched after lower-casing, so case tricks fail.
const SVG_FORBIDDEN: readonly RegExp[] = [
  /<!doctype/,
  /<!entity/,
  /<script/,
  /<foreignobject/,
  /<iframe/,
  /<embed/,
  /<object/,
  /<animate[^>]*attributename\s*=\s*["']?\s*(?:href|xlink:href)/,
  /\son[a-z]+\s*=/,
  /javascript:/,
  /@import/,
  /(?:xlink:)?href\s*=\s*["']?\s*(?!#)[^"'\s>]/,
  /url\(\s*["']?\s*(?!#)[^)"'\s]/,
];

const BYTE_ORDER_MARK = new RegExp("^\\ufeff");

// Walks past the XML declaration and leading comments with indexOf. A single regex for this backtracks badly on
// input like repeated "<!--" without a closing "-->".
function startsWithSvg(text: string): boolean {
  let rest = text;
  if (rest.startsWith("<?xml")) {
    const end = rest.indexOf("?>");
    if (end < 0) return false;
    rest = rest.slice(end + 2).trimStart();
  }
  while (rest.startsWith("<!--")) {
    const end = rest.indexOf("-->", 4);
    if (end < 0) return false;
    rest = rest.slice(end + 3).trimStart();
  }
  return /^<svg[\s>]/.test(rest);
}

/** True for an SVG that has nothing that could reach outside of itself. */
export function isPlainSvg(bytes: Uint8Array): boolean {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(BYTE_ORDER_MARK, "").trimStart().toLowerCase();
  if (!startsWithSvg(text)) return false;
  return !SVG_FORBIDDEN.some((pattern) => pattern.test(text));
}

/** The type of a downloaded image, or null when it is not one the gateway passes on. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  const raster = sniffRaster(bytes);
  if (raster) return raster;
  return isPlainSvg(bytes) ? "image/svg+xml" : null;
}
