import { navigate } from "astro:transitions/client";
import { useState } from "react";
import { useStaticSearch } from "fumadocs-core/search/client";
import { FileText, Hash, TextSearch } from "lucide-react";
import {
  CommandMenu,
  CommandMenuBody,
  CommandMenuField,
  CommandMenuGroup,
  CommandMenuItem,
} from "@medias/ui/command";
import {
  CenterDialog,
  CenterDialogClose,
  CenterDialogContent,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { withBase } from "../lib/base";
import type { GuideSection } from "../lib/source";

interface Entry {
  value: string;
  label: string;
  kind: "page" | "heading" | "text";
}

interface Group {
  name: string;
  slug: string;
  entries: Entry[];
}

const plain = (content: string) =>
  content
    .replace(/<\/?mark>/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\\(?=\W)/g, "");

const lastRow = (content: string) =>
  (content.trim().split("\n").at(-1) ?? "")
    .split("|")
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(" · ");

const slugOf = (url: string) =>
  url.split("#")[0]?.replace(/\/$/, "").split("/docs")[1]?.slice(1) || "index";

function Results({ sections }: { sections: GuideSection[] }) {
  const { search, onSearchChange, data, error } = useStaticSearch({
    from: withBase("/search.json"),
  });
  const found =
    search && data
      ? data.items.flatMap((item) =>
          item.type === "table"
            ? item.rows.map((row) => ({ ...row, content: lastRow(row.content) }))
            : [item],
        )
      : null;

  const groups: Group[] = [];
  if (found) {
    for (const result of found) {
      const entry = { value: result.url, label: plain(result.content), kind: result.type };
      const last = groups.at(-1);
      if (result.type === "page" || !last)
        groups.push({ name: entry.label, slug: slugOf(result.url), entries: [entry] });
      else if (!last.entries.some(({ value }) => value === entry.value)) last.entries.push(entry);
    }
  } else {
    for (const section of sections)
      groups.push({
        name: section.name,
        slug: "",
        entries: section.guides.map((guide) => ({
          value: guide.url,
          label: guide.title,
          kind: "page",
        })),
      });
  }

  const values = groups.flatMap((group) => group.entries.map((entry) => entry.value));
  const list = values.join(" ");
  const [highlight, setHighlight] = useState<{ list: string; value: string | null }>({
    list: "",
    value: null,
  });

  return (
    <CommandMenu
      value={highlight.list === list ? highlight.value : (values[0] ?? null)}
      onValueChange={(value) => setHighlight({ list, value })}
      query={search}
      onQueryChange={onSearchChange}
      filter={() => true}
      onAction={(url) => void navigate(url)}
    >
      <CommandMenuField label="Search" placeholder="Search the guides…">
        <CenterDialogClose label="Close" />
      </CommandMenuField>
      <CommandMenuBody
        label="Search results"
        empty={error ? "Unable to load documentation search right now." : "No matching guides."}
      >
        {groups.map((group) => (
          <CommandMenuGroup key={`${group.name}:${group.slug}`} label={group.name}>
            {group.entries.map((entry) => {
              const Icon =
                entry.kind === "page" ? FileText : entry.kind === "heading" ? Hash : TextSearch;
              return (
                <CommandMenuItem
                  key={entry.value}
                  value={entry.value}
                  label={entry.label}
                  icon={<Icon className="size-4" />}
                />
              );
            })}
          </CommandMenuGroup>
        ))}
      </CommandMenuBody>
    </CommandMenu>
  );
}

export function DocsSearch({
  sections,
  open,
  onOpenChange,
}: {
  sections: GuideSection[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <CenterDialog open={open} onOpenChange={onOpenChange}>
      <CenterDialogContent
        close={false}
        placement="top"
        className="flex max-w-xl flex-col overflow-hidden p-2 sm:p-2"
      >
        <CenterDialogTitle className="sr-only">Search</CenterDialogTitle>
        <Results sections={sections} />
      </CenterDialogContent>
    </CenterDialog>
  );
}
