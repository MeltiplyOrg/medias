const platforms = [
  { slug: "threads", label: "Threads", themed: true },
  { slug: "facebook", label: "Facebook", themed: false },
  { slug: "instagram", label: "Instagram", themed: false },
  { slug: "tiktok", label: "TikTok", themed: true },
  { slug: "youtube", label: "YouTube", themed: false },
];

export interface PlatformIconSpec {
  slug: string;
  label: string;
  lightSrc: string;
  darkSrc: string | null;
}

export const platformIconSpecs: PlatformIconSpec[] = platforms.map(({ slug, label, themed }) => ({
  slug,
  label,
  lightSrc: `/icons/platforms/${slug}${themed ? "-light" : ""}.svg`,
  darkSrc: themed ? `/icons/platforms/${slug}-dark.svg` : null,
}));

export function resolvePlatformIconSpec(provider: string): PlatformIconSpec | null {
  const normalized = provider.toLowerCase();
  return platformIconSpecs.find((spec) => normalized.includes(spec.slug)) ?? null;
}
