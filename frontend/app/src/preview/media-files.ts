export const photos = Object.values(
  import.meta.glob<string>("./media/*.webp", { eager: true, query: "?url", import: "default" }),
);

export const clips = Object.values(
  import.meta.glob<string>("./media/*.webm", { eager: true, query: "?url", import: "default" }),
);
