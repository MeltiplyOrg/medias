import { useNavigate } from "@tanstack/react-router";
import { Button } from "@medias/ui/button";
import { useI18n } from "@/lib/i18n";

export function OpenPostButton({ postId }: { postId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 text-(length:--font-size-control)"
      onClick={() => void navigate({ href: `/posts?editPostId=${postId}` })}
    >
      {t("Open Post")}
    </Button>
  );
}
