import { useCallback, useEffect, useEffectEvent, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMediasAuth } from "@/components/auth/auth-provider";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useSearchParams } from "@/lib/navigation";
import { useQueue } from "@/lib/queries";
import { queueParams } from "@/lib/queues-search";
import { useViewPreference } from "@/lib/use-view-preference";
import { useQueueList } from "./use-queue-list";

function useLinkedProfile(queueId: string | undefined, brandProfileId: string | undefined) {
  const { brandProfiles, selectedBrandProfileId, setSelectedBrandProfileId } = useWorkspace();
  const urlProfileId = brandProfiles.find((profile) => profile.id === brandProfileId)?.id;
  const shouldResolve =
    queueId !== undefined && urlProfileId === undefined && selectedBrandProfileId !== null;
  const linked = useQueue(useSessionScope(), queueId ?? null, shouldResolve);
  const resolvedId = shouldResolve
    ? brandProfiles.find((profile) => profile.id === linked.data?.brand_profile_id)?.id
    : undefined;
  const linkedProfileId = urlProfileId ?? resolvedId;
  const adopt = useEffectEvent((profileId: string) => {
    if (profileId !== selectedBrandProfileId) setSelectedBrandProfileId(profileId);
  });
  useEffect(() => {
    if (linkedProfileId) adopt(linkedProfileId);
  }, [linkedProfileId]);
  const soleId = brandProfiles.length === 1 ? brandProfiles[0]?.id : undefined;
  const activeProfileId =
    linkedProfileId ??
    brandProfiles.find((profile) => profile.id === selectedBrandProfileId)?.id ??
    soleId ??
    null;
  return { activeProfileId, resolving: shouldResolve && linked.isPending };
}

function useProfileSwitch(searchParams: URLSearchParams) {
  const { brandProfileSelectionVersion } = useMediasAuth();
  const { brandProfiles, selectedBrandProfileId } = useWorkspace();
  const navigate = useNavigate();
  const handledVersion = useRef(brandProfileSelectionVersion);
  useEffect(() => {
    if (handledVersion.current === brandProfileSelectionVersion) return;
    if (
      selectedBrandProfileId !== null &&
      !brandProfiles.some((profile) => profile.id === selectedBrandProfileId)
    )
      return;
    handledVersion.current = brandProfileSelectionVersion;
    if (searchParams.get("brand_profile_id") === selectedBrandProfileId) return;
    const params = new URLSearchParams(searchParams);
    params.delete("queue_id");
    if (selectedBrandProfileId === null) params.delete("brand_profile_id");
    else params.set("brand_profile_id", selectedBrandProfileId);
    const query = params.toString();
    void navigate({ href: `/queues${query ? `?${query}` : ""}`, replace: true });
  }, [brandProfileSelectionVersion, brandProfiles, navigate, searchParams, selectedBrandProfileId]);
}

export function useQueueSelection() {
  const navigate = useNavigate();
  const searchParams = useSearchParams();
  const { queueId, brandProfileId } = useMemo(() => queueParams(searchParams), [searchParams]);
  const { activeProfileId, resolving } = useLinkedProfile(queueId, brandProfileId);
  const list = useQueueList({ activeProfileId, linkedQueueId: queueId, resolving });
  useProfileSwitch(searchParams);
  const [lastQueueId, setLastQueueId] = useViewPreference("queue");
  const wanted = queueId ?? lastQueueId;
  const selected = list.queues.find((queue) => queue.id === wanted) ?? list.queues[0] ?? null;
  const select = useCallback(
    (next: string | null, replace = false) => {
      setLastQueueId(next);
      const params = new URLSearchParams(searchParams);
      if (next === null) params.delete("queue_id");
      else params.set("queue_id", next);
      if (activeProfileId === null) params.delete("brand_profile_id");
      else params.set("brand_profile_id", activeProfileId);
      const query = params.toString();
      void navigate({ href: `/queues${query ? `?${query}` : ""}`, replace });
    },
    [activeProfileId, navigate, searchParams, setLastQueueId],
  );
  return { ...list, activeProfileId, selected, select };
}
