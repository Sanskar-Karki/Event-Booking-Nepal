/**
 * Safari draws the keyboard's ring around the button that a window gives the focus to, also after a tap or a click.
 * Call it after a window has been opened or closed by hand.
 */
export function noRing() {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || !at.matches("button:focus-visible")) return;
  at.blur();
  at.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}
