import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { revealEffect } from "@medias/ui/effects";
import { MorphingText } from "@medias/ui/morphing-text";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { Switch } from "@medias/ui/switch";
import {
  nextOpenSlot,
  queuedTitle,
  queueDays,
  queueSlots,
  sharedCaption,
  showcaseChannels,
  startingQueue,
  type ShowcaseChannel,
} from "../lib/feature-showcase";

interface FeatureShowcaseProps {
  channelIcons: Record<string, { label: string; src: string }>;
  guides: { compose: string; queues: string; keys: string };
}

function useReveal<T extends HTMLElement>(key: string | number | boolean | null) {
  const ref = useRef<T>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current && ref.current) revealEffect(ref.current);
    mounted.current = true;
  }, [key]);
  return ref;
}

function Panel({
  index,
  title,
  body,
  guide,
  guideLabel,
  tone,
  children,
}: {
  index: string;
  title: string;
  body: string;
  guide: string;
  guideLabel: string;
  tone?: "carbon";
  children: ReactNode;
}) {
  return (
    <article className="showcase-panel" data-tone={tone}>
      <div className="showcase-copy">
        <p className="showcase-index">{index}</p>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
      <div className="showcase-stage">{children}</div>
      <a className="showcase-guide" href={guide}>
        {guideLabel} <ArrowRight size={14} aria-hidden="true" />
      </a>
    </article>
  );
}

function CaptionPanel({
  channelIcons,
  guide,
}: { guide: string } & Pick<FeatureShowcaseProps, "channelIcons">) {
  const [selected, setSelected] = useState<ShowcaseChannel>("instagram");
  const channel = showcaseChannels.find(({ slug }) => slug === selected) ?? showcaseChannels[0];
  const caption = channel.caption ?? sharedCaption;
  const used = caption.length;
  const captionRef = useReveal<HTMLParagraphElement>(selected);

  return (
    <Panel
      index="01 / Compose"
      title="Written once, tuned per channel."
      body="Every channel follows your shared text until you give it a caption of its own."
      guide={guide}
      guideLabel="Composer guide"
    >
      <SegmentedControl
        label="Preview a channel caption"
        fill
        options={showcaseChannels.map(({ slug }) => slug)}
        value={selected}
        onChange={setSelected}
        renderOption={(slug) => (
          <img src={channelIcons[slug].src} alt={channelIcons[slug].label} width="18" height="18" />
        )}
      />
      <div className="showcase-card">
        <p className="showcase-card-title">{channelIcons[selected].label}</p>
        <p className="showcase-caption" ref={captionRef}>
          {caption}
        </p>
        <div className="showcase-meta">
          <span className="showcase-tag" data-custom={channel.caption !== null}>
            {channel.caption === null ? "Follows shared text" : "Custom caption"}
          </span>
          <span className="showcase-count">
            <MorphingText value={used} locale="en-US" />
            {channel.limit === null ? " characters" : ` / ${channel.limit.toLocaleString("en-US")}`}
          </span>
        </div>
      </div>
    </Panel>
  );
}

function QueuePanel({ guide }: { guide: string }) {
  const [queue, setQueue] = useState({ week: 0, filled: startingQueue, latest: -1 });
  const open = nextOpenSlot(queue.filled);
  const latestRef = useReveal<HTMLLIElement>(`${queue.week}:${queue.latest}`);
  const latest = queueSlots[queue.latest];

  const advance = () =>
    setQueue(({ week, filled }) => {
      const slot = nextOpenSlot(filled);
      return slot === null
        ? { week: week + 1, filled: new Map<number, string>(), latest: -1 }
        : { week, filled: new Map(filled).set(slot, queuedTitle), latest: slot };
    });

  return (
    <Panel
      index="02 / Queue"
      title="The next opening, already picked."
      body="Set weekly slots once. A queued post takes the earliest free one."
      guide={guide}
      guideLabel="Queue guide"
    >
      <p className="showcase-queue-name">
        <span>Morning notes</span>
        <span>{queue.week === 0 ? "This week" : `In ${queue.week} wk`}</span>
      </p>
      <div className="showcase-days" aria-hidden="true">
        {queueDays.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <ol className="showcase-slots">
        {queueSlots.map(({ day, time }, index) => (
          <li
            key={`${day}-${time}`}
            ref={index === queue.latest ? latestRef : null}
            data-filled={queue.filled.has(index)}
            data-latest={index === queue.latest}
          >
            <span className="showcase-time">
              <span className="showcase-hidden">{day} </span>
              {time}
            </span>
            <span className="showcase-slot-title">{queue.filled.get(index) ?? "Open"}</span>
          </li>
        ))}
      </ol>
      <div className="showcase-action">
        <Button variant="outline" onClick={advance}>
          {open === null ? "Show next week" : "Add to queue"}
        </Button>
        <span role="status">{latest ? `Assigned ${latest.day} ${latest.time}` : ""}</span>
      </div>
    </Panel>
  );
}

function AgentPanel({ guide }: { guide: string }) {
  const [canWrite, setCanWrite] = useState(true);
  const responseRef = useReveal<HTMLParagraphElement>(canWrite);

  return (
    <Panel
      index="03 / Agents"
      title="Agents get a key, not your login."
      body="Give a script or coding agent an API key with only the permissions you select."
      guide={guide}
      guideLabel="API key guide"
      tone="carbon"
    >
      <div className="showcase-scope">
        <span>content:read</span>
        <span>Selected by default</span>
      </div>
      <label className="showcase-scope">
        <span>content:write</span>
        <Switch checked={canWrite} onCheckedChange={setCanWrite} aria-label="content:write" />
      </label>
      <pre className="showcase-request">
        <code>{`POST /api/v1/posts
Authorization: Bearer $MEDIAS_API_KEY

{
  "brand_profile_id": "…",
  "default_text": "${queuedTitle}."
}`}</code>
      </pre>
      <p className="showcase-response" role="status" ref={responseRef} data-ok={canWrite}>
        <strong>{canWrite ? "201" : "403"}</strong>
        <span>{canWrite ? "Draft post created" : "insufficient_api_key_scope"}</span>
      </p>
    </Panel>
  );
}

export function FeatureShowcase({ channelIcons, guides }: FeatureShowcaseProps) {
  return (
    <div className="showcase">
      <CaptionPanel channelIcons={channelIcons} guide={guides.compose} />
      <QueuePanel guide={guides.queues} />
      <AgentPanel guide={guides.keys} />
    </div>
  );
}
