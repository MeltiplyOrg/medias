import { copyText } from "@medias/ui/copy-text";
import { toast } from "@medias/ui/toast";

let frame = 0;

function mark() {
  frame = 0;
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".docs-toc .docs-reading-link")];
  const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 4;
  let active = 0;
  links.forEach((link, index) => {
    const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (heading && (atEnd || heading.getBoundingClientRect().top < 160)) active = index;
  });
  links.forEach((link, index) => {
    link.toggleAttribute("data-passed", index < active);
    if (index === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
  const current = links[active];
  const list = current?.closest("ul");
  if (!current || !list) return;
  list.style.setProperty("--marker-top", `${current.offsetTop}px`);
  list.style.setProperty("--marker-height", `${current.offsetHeight}px`);
}

const schedule = () => {
  frame ||= requestAnimationFrame(mark);
};

async function copyAnchor(event: MouseEvent) {
  const anchor =
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>(".docs-anchor")
      : null;
  if (!anchor) return;
  try {
    await copyText(anchor.href);
    toast("Link copied", { variant: "success" });
  } catch {
    toast("Couldn’t copy. The link is in the address bar.", { variant: "error" });
  }
}

window.addEventListener("scroll", schedule, { passive: true });
window.addEventListener("resize", schedule);
document.addEventListener("click", (event) => void copyAnchor(event));
document.addEventListener("astro:page-load", schedule);
schedule();
