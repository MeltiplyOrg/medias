const glyphs = "#%&*+=-:/<>[]01";
const stagger = 26;
const scramble = 340;

function split(heading: Element) {
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    if (walker.currentNode instanceof Text) texts.push(walker.currentNode);
  }
  const cells: HTMLSpanElement[] = [];
  const restore: (() => void)[] = [];
  for (const text of texts) {
    const wrapper = document.createElement("span");
    wrapper.className = "decode";
    for (const character of text.data) {
      if (!character.trim()) {
        wrapper.append(character);
        continue;
      }
      const cell = document.createElement("span");
      cell.className = "decode-cell";
      cell.textContent = character;
      cell.dataset["glyph"] = "";
      wrapper.append(cell);
      cells.push(cell);
    }
    text.replaceWith(wrapper);
    restore.push(() => wrapper.replaceWith(text));
  }
  return { cells, restore: () => restore.forEach((undo) => undo()) };
}

export function decodeOnScroll(headings: Iterable<Element>): void {
  const pending = new Map<Element, ReturnType<typeof split>>();
  const play = ({ cells, restore }: ReturnType<typeof split>) => {
    const began = performance.now();
    const tick = (time: number) => {
      let running = false;
      cells.forEach((cell, index) => {
        const elapsed = time - began - index * stagger;
        if (elapsed >= scramble) return delete cell.dataset["glyph"];
        running = true;
        if (elapsed >= 0) {
          const step = Math.floor(elapsed / 55) + index * 7;
          cell.dataset["glyph"] = glyphs.charAt(step % glyphs.length);
        }
        return false;
      });
      if (running) requestAnimationFrame(tick);
      else restore();
    };
    requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const heading = pending.get(target);
        if (!isIntersecting || !heading) continue;
        observer.unobserve(target);
        pending.delete(target);
        play(heading);
      }
    },
    { threshold: 0.2 },
  );
  for (const heading of headings) {
    if (heading.getBoundingClientRect().top <= window.innerHeight) continue;
    pending.set(heading, split(heading));
    observer.observe(heading);
  }
}
