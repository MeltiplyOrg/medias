import type React from "react";
import { useCallback, useRef, useState } from "react";
import { DraftDirtyContext } from "@/components/composer/draft-dirty-context";
import { DrawerSectionActiveContext } from "@/components/layout/island-context";
import { IslandConfirm } from "@/components/layout/island-confirm";
import { useI18n } from "@/lib/i18n";
import { SideDialog } from "@medias/ui/side-dialog";
import { useLatchedValue } from "@medias/ui/use-latched-value";

export interface PostDrawerSurface {
  open: boolean;
  contentKey: string;
  title: string;
  description?: string;
  breadcrumb?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  onClose: () => void;
  body: React.ReactNode;
}

export interface PostsDrawerProps {
  detail: PostDrawerSurface | null;
  composer?: PostDrawerSurface | null;
  headerAction?: React.ReactNode;
}

export function PostsDrawer({
  detail,
  composer,
  headerAction,
}: PostsDrawerProps): React.ReactElement | null {
  const { t } = useI18n();
  const requested = detail?.open ? "detail" : composer?.open ? "composer" : null;
  const shown = useLatchedValue(requested);
  const surface = shown === "composer" ? (composer ?? null) : shown === "detail" ? detail : null;
  const draftDirty = useRef(false);
  const reportDirty = useCallback((dirty: boolean) => {
    draftDirty.current = dirty;
  }, []);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  if (!surface) return null;

  const requestClose = () => {
    if (shown === "composer" && draftDirty.current) setConfirmingDiscard(true);
    else surface.onClose();
  };

  return (
    <SideDialog
      open={requested !== null}
      onOpenChange={(open) => !open && requestClose()}
      title={surface.title}
      description={surface.description}
      breadcrumb={surface.breadcrumb}
      actions={
        <>
          {headerAction}
          {surface.actions}
        </>
      }
      closeLabel={t("Close")}
      dismissOnEmptyPress
      className={surface.wide ? "sm:max-w-260" : undefined}
      bodyClassName={surface.wide ? "flex flex-col pb-0 sm:pb-0" : undefined}
    >
      {composer && (composer.open || shown === "composer") && (
        <div
          key={composer.contentKey}
          data-side-dialog-section=""
          className={shown === "composer" ? "contents" : "hidden"}
          inert={shown !== "composer"}
        >
          <DrawerSectionActiveContext.Provider value={requested === "composer"}>
            <DraftDirtyContext.Provider value={reportDirty}>
              {composer.body}
            </DraftDirtyContext.Provider>
          </DrawerSectionActiveContext.Provider>
        </div>
      )}
      {shown === "detail" && detail && (
        <div key={detail.contentKey} data-side-dialog-section="" className="contents">
          {detail.body}
        </div>
      )}
      <IslandConfirm
        open={confirmingDiscard}
        title={t("Discard this post?")}
        description={t("What you wrote will be lost.")}
        cancelLabel={t("Keep editing")}
        confirmLabel={t("Discard")}
        onCancel={() => setConfirmingDiscard(false)}
        onConfirm={() => {
          setConfirmingDiscard(false);
          surface.onClose();
        }}
      />
    </SideDialog>
  );
}
