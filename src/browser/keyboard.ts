// Chromium can resize the layout viewport via interactive-widget. On
// browsers that only resize the visual viewport, lift the active overlay
// above the keyboard. Never compensate for pinch zoom or browser chrome.
export function trackKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  let frame = 0;
  let lastField: Element | null = null;
  let lastHeight = 0;
  function reset() {
    if (!root.hasAttribute("data-keyboard-inset")) return;
    lastField = null;
    delete root.dataset.keyboardInset;
    root.style.removeProperty("--visible-top");
    root.style.removeProperty("--visible-height");
    root.style.removeProperty("--hidden-bottom");
  }
  function measure() {
    const target = document.activeElement;
    if (
      !viewport ||
      innerWidth > 940 ||
      viewport.scale !== 1 ||
      innerHeight - viewport.height < 100 ||
      !target?.matches(
        "input:not([type=range],[type=checkbox],[type=file],[type=button]),textarea,[contenteditable=true]",
      )
    ) {
      reset();
      return;
    }
    const bottom = Math.max(
      0,
      innerHeight - viewport.height - viewport.offsetTop,
    );
    root.dataset.keyboardInset = "true";
    root.style.setProperty("--visible-top", viewport.offsetTop + "px");
    root.style.setProperty("--visible-height", viewport.height + "px");
    root.style.setProperty("--hidden-bottom", bottom + "px");
    // A field lower in the form may now be behind the sticky action bar.
    // Leave manual scrolling alone while focus and keyboard height are stable.
    if (
      (lastField !== target || lastHeight !== viewport.height) &&
      target.closest("dialog,.wordCard")
    ) {
      target.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "instant",
      });
    }
    lastField = target;
    lastHeight = viewport.height;
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  }
  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", schedule);
  return () => {
    cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    document.removeEventListener("focusin", schedule);
    document.removeEventListener("focusout", schedule);
    reset();
  };
}
