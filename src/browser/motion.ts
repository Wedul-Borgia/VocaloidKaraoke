// Shared by Web Animations. CSS uses the same two media features.
// Keyboard navigation skips interface motion but leaves playback timing alone.
export function motionPreference() {
  return matchMedia(
    "(prefers-reduced-motion: reduce), (forced-colors: active)",
  );
}
export function allowsInterfaceMotion() {
  return (
    !document.documentElement.hasAttribute("data-keyboard") &&
    !motionPreference().matches
  );
}
