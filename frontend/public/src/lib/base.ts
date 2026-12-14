// The production site sits under a path (meltiply.com/medias), so root-relative links need it.
export const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export const withBase = (path: string) => `${basePath}${path}`;
