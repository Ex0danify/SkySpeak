// The tab remembers which build reloaded, so a cache that keeps serving that build shows an error instead of reloading forever.
const RELOADED_BUILD_KEY = "skyspeak.reloadedBuild";

/** Reloads the page, once per build and tab. False when this build already reloaded or the tab cannot remember it. */
export function reloadOncePerBuild(build: string): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_BUILD_KEY) === build) return false;
    sessionStorage.setItem(RELOADED_BUILD_KEY, build);
  } catch {
    return false;
  }
  location.reload();
  return true;
}
