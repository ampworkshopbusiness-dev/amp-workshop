/**
 * Writing on the ride's display. The site's style rules look at what sits inside what, so taking a
 * number out and putting a new one in makes the browser restyle the whole page: at every frame that
 * costs more than drawing the 3D. These change the words in place, and only when they are different.
 */
export function say(el: Element, text: string): void {
  const node = el.firstChild;
  if (node?.nodeType !== 3 || node !== el.lastChild) el.textContent = text;
  else if (node.nodeValue !== text) node.nodeValue = text;
}

/** A data attribute, left alone when it already says this. */
export function flag(el: HTMLElement, key: string, value: string): void {
  if (el.dataset[key] !== value) el.dataset[key] = value;
}

/** Shows or hides, and leaves the page alone when nothing changes. */
export const showIf = (el: HTMLElement, on: boolean) => void (el.hidden === on && (el.hidden = !on));
