const trailingSlashesPattern = /\/+$/;

export function getMarkdownPath(pathname: string): string {
  const path = pathname.replace(trailingSlashesPattern, "");
  return `${path.endsWith("/docs") ? `${path}/index` : path}.md`;
}
