function isMacPlatform() {
  if (typeof navigator === "undefined") {
    return false;
  }
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function primaryModLabel() {
  return isMacPlatform() ? "⌘" : "Ctrl";
}
