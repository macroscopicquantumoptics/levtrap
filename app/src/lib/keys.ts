/**
 * The key a shortcut is held with: ⌘ on a Mac (and an iPad with a
 * keyboard), Ctrl elsewhere (#119). Screen.tsx takes either, so this only
 * changes what the help and the tooltips say.
 */

/** Whether the platform (navigator.userAgentData.platform or navigator.platform) and user agent are Apple's. */
export function isApple(platform: string, userAgent: string): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(`${platform} ${userAgent}`);
}

/** "⌘" on a Mac, "Ctrl" elsewhere. */
export function modifierKey(apple: boolean): string {
  return apple ? "⌘" : "Ctrl";
}

/** This browser's answer; false where there is no navigator (the static build). */
export function browserIsApple(): boolean {
  if (typeof navigator === "undefined") return false;
  const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return isApple(data?.platform || navigator.platform || "", navigator.userAgent || "");
}
