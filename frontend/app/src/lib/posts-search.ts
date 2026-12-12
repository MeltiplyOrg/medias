import type { PostStatusFilter } from "@/components/posts/types";

export function resolvePostsStatusFilter(statusParam: string | null): PostStatusFilter {
  return statusParam === "scheduled" ||
    statusParam === "draft" ||
    statusParam === "published" ||
    statusParam === "failed"
    ? statusParam
    : "all";
}

export function postsDraftParam(search: object): "draft" | undefined {
  return "status" in search && search.status === "draft" ? search.status : undefined;
}
