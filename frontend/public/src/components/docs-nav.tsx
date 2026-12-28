import { useRef } from "react";
import { SidebarGlideHighlight } from "@medias/ui/sidebar-glide-highlight";
import type { GuideSection } from "../lib/source";

export function DocsNav({ sections, current }: { sections: GuideSection[]; current: string }) {
  const container = useRef<HTMLElement>(null);

  return (
    <nav ref={container} className="docs-nav" aria-label="Guides">
      <SidebarGlideHighlight
        containerRef={container}
        itemSelector="a.docs-nav-item"
        className="docs-nav-glide"
      />
      {sections.map((section) => (
        <div key={section.name} className="docs-nav-group">
          <h2 className="docs-label">{section.name}</h2>
          {section.guides.map((guide) => (
            <a
              key={guide.url}
              href={guide.url}
              className="docs-nav-item"
              aria-current={guide.slug === current ? "page" : undefined}
            >
              {guide.title}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}
