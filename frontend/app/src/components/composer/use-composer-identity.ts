import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { usePost } from "@/lib/queries";

function scopedIdentity(workspaceId: string | null, ownerProfileId: string | null, key: string) {
  return `${workspaceId ?? "personal"}::${ownerProfileId ?? "all"}::${key}`;
}

function ownerCandidate(
  initialPostId: string | undefined,
  postOwnerId: string | undefined,
  collectionProfileId: string | null,
  firstProfileId: string | undefined,
) {
  return initialPostId !== undefined ? postOwnerId : (collectionProfileId ?? firstProfileId);
}

export function useComposerIdentity(initialPostId: string | undefined) {
  const { brandProfiles, selectedBrandProfileId: collectionProfileId } = useWorkspace();
  const scope = useSessionScope();
  const profileNames = useMemo(
    () => new Map(brandProfiles.map((profile) => [profile.id, profile.name])),
    [brandProfiles],
  );
  const [createdPostId, setCreatedPostId] = useState<string | null>(null);
  const postId = initialPostId ?? createdPostId;
  const [hydratedPostId, setHydratedPostId] = useState<string | null>(null);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const revisionRef = useRef<number | null>(null);
  const setRevision = useCallback((next: number | null) => {
    revisionRef.current = next;
    setSavedRevision(next);
  }, []);
  const [ownerProfileId, setOwnerProfileId] = useState<string | null>(() =>
    initialPostId === undefined ? collectionProfileId : null,
  );
  const [ownerWorkspaceId, setOwnerWorkspaceId] = useState(scope.workspaceId);
  const recoveryNamespaceRef = useRef("");
  const composerIdentityRef = useRef("");
  const postIdRef = useRef<string | null>(null);
  const composerIdentity = scopedIdentity(
    scope.workspaceId,
    ownerProfileId,
    initialPostId ?? "new",
  );
  const recoveryNamespace = scopedIdentity(scope.workspaceId, ownerProfileId, postId ?? "new");
  useEffect(() => {
    recoveryNamespaceRef.current = recoveryNamespace;
    composerIdentityRef.current = composerIdentity;
    postIdRef.current = postId;
  }, [composerIdentity, postId, recoveryNamespace]);

  const postQuery = usePost(scope, postId ?? "", postId !== null);
  const postRevision = postQuery.data?.revision;
  if (savedRevision === null && postRevision !== undefined) {
    setSavedRevision(postRevision);
  }
  const revision = savedRevision ?? postRevision ?? null;
  useEffect(() => {
    revisionRef.current = revision;
  }, [revision]);
  const candidateOwnerId = ownerCandidate(
    initialPostId,
    postQuery.data?.brand_profile_id,
    collectionProfileId,
    brandProfiles[0]?.id,
  );
  // A brand profile belongs to one workspace; repick under the new workspace after a switch.
  if (ownerWorkspaceId !== scope.workspaceId) {
    setOwnerWorkspaceId(scope.workspaceId);
    setOwnerProfileId(null);
  }
  if (ownerProfileId === null && candidateOwnerId) setOwnerProfileId(candidateOwnerId);

  return {
    profileNames,
    postId,
    setCreatedPostId,
    hydratedPostId,
    setHydratedPostId,
    revision,
    revisionRef,
    setRevision,
    ownerProfileId,
    composerIdentity,
    recoveryNamespace,
    recoveryNamespaceRef,
    composerIdentityRef,
    postIdRef,
    postQuery,
  };
}
