/**
 * When the keyboard opens the field being typed into must stay in view: never jump the page and
 * never sit under the keys. The window resizes with the keyboard (adjustResize), so once that has
 * settled the focused field is scrolled to the middle of what is left.
 */
export function watchKeyboard(
  doc: Pick<Document, "addEventListener" | "removeEventListener" | "activeElement">,
  viewport: Pick<VisualViewport, "addEventListener" | "removeEventListener"> | null,
  schedule: (run: () => void, ms: number) => unknown = (run, ms) => setTimeout(run, ms),
): () => void {
  const isField = (el: Element | null): el is HTMLElement => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  const reveal = (): void => {
    const el = doc.activeElement;
    if (isField(el)) el.scrollIntoView({ block: "center", behavior: "auto" });
  };
  const onFocus = (event: Event): void => {
    if (isField(event.target as Element | null)) schedule(reveal, 300);
  };
  doc.addEventListener("focusin", onFocus);
  // The keyboard changing height while a field is focused (switching layouts) needs the same.
  viewport?.addEventListener("resize", reveal);
  return () => {
    doc.removeEventListener("focusin", onFocus);
    viewport?.removeEventListener("resize", reveal);
  };
}
