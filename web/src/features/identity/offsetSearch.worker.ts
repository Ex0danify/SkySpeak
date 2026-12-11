import { findLevelOffset, type OffsetSearchRequest, type OffsetSearchResult } from "@/features/identity/offsetSearch.js";

// One chunk per message, so the page can hand out work, report progress and stop between chunks.
onmessage = (event: MessageEvent<OffsetSearchRequest>) => {
  const result: OffsetSearchResult = { offset: findLevelOffset(event.data) };
  postMessage(result);
};
