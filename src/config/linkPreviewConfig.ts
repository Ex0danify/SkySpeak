import { SETTING_LIMITS } from "../protocol/http/index.js";

const KIB = 1024;

/** Size limits of the link preview fetcher in bytes, what the fetcher works with. */
export interface LinkPreviewLimits {
  /** An image up to this size is sent along with the preview. */
  imageBytes: number;
  /** A larger image up to this size is sent only when the user asks for it. */
  clickImageBytes: number;
  svgBytes: number;
  /** Everything the in-memory cache may hold. */
  cacheBytes: number;
}

/** The same limits in KiB, how the admin sets them and how they are stored. */
export interface LinkPreviewKib {
  imageKib: number;
  clickImageKib: number;
  svgKib: number;
  cacheKib: number;
}

export const DEFAULT_LINK_PREVIEW_KIB: LinkPreviewKib = {
  imageKib: SETTING_LIMITS.linkPreviewImageKib.default,
  clickImageKib: SETTING_LIMITS.linkPreviewClickImageKib.default,
  svgKib: SETTING_LIMITS.linkPreviewSvgKib.default,
  cacheKib: SETTING_LIMITS.linkPreviewCacheKib.default,
};

export const toLinkPreviewLimits = (kib: LinkPreviewKib): LinkPreviewLimits => ({
  imageBytes: kib.imageKib * KIB,
  clickImageBytes: kib.clickImageKib * KIB,
  svgBytes: kib.svgKib * KIB,
  cacheBytes: kib.cacheKib * KIB,
});
