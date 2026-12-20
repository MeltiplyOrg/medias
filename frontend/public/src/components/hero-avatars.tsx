import { AvatarGenerated } from "@medias/ui/avatar";

const seeds = [
  "alpha@medias.local",
  "studio-north@medias.local",
  "marta@medias.local",
  "jules@medias.local",
];

const fills = ["bcd6f7", "f7c8bc", "f5e3a8", "e3e3e3"];

type HeroAvatarItem =
  | { kind: "brand"; id: string; src: string }
  | {
      kind: "dicebear";
      seed: string;
      avatarStyle: "lorelei";
      backgroundColor: string;
    };

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  const random = mulberry32(42);
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function HeroAvatars({ brandIcons }: { brandIcons: { id: string; url: string }[] }) {
  const dicebearItems: HeroAvatarItem[] = seeds.map((seed, index) => ({
    kind: "dicebear",
    seed,
    avatarStyle: "lorelei",
    backgroundColor: fills[index],
  }));
  const brandItems: HeroAvatarItem[] = brandIcons.map(({ id, url }) => ({
    kind: "brand",
    id,
    src: url,
  }));
  const items = seededShuffle([...dicebearItems, ...brandItems]);

  return (
    <span className="hero-avatars" aria-hidden="true">
      {items.map((item) =>
        item.kind === "brand" ? (
          <span className={`hero-brand-avatar hero-brand-avatar--${item.id}`} key={item.id}>
            <img src={item.src} alt="" draggable={false} />
          </span>
        ) : (
          <AvatarGenerated
            key={item.seed}
            seed={item.seed}
            avatarStyle={item.avatarStyle}
            backgroundColor={item.backgroundColor}
          />
        ),
      )}
    </span>
  );
}
