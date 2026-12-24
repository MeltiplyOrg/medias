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
  soleProfileId: string | undefined,
) {
  return initialPostId !== undefined ? postOwnerId : (collectionProfileId ?? soleProfileId);
}

interface OwnerAdoption {
  from: string;
  to: string;
  fromRecovery: string;
  toRecovery: string;
}

interface OwnerAdoptionOptions {
  brandProfiles: readonly { id: string }[];
  composerIdentity: string;
  initialPostId: string | undefined;
  ownerProfileId: string | null;
  postId: string | null;
  recoveryNamespace: string;
  setOwnerProfileId: (profileId: string | null) => void;
  workspaceId: string | null;
}

function useOwnerAdoption({
  brandProfiles,
  composerIdentity,
  initialPostId,
  ownerProfileId,
  postId,
  recoveryNamespace,
  setOwnerProfileId,
  workspaceId,
}: OwnerAdoptionOptions) {
  const [ownerAdoption, setOwnerAdoption] = useState<OwnerAdoption | null>(null);
  const adoptOwnerProfileId = useCallback(
    (profileId: string) => {
      if (initialPostId !== undefined || ownerProfileId !== null) return;
      if (!brandProfiles.some((profile) => profile.id === profileId)) return;
      setOwnerAdoption({
        from: composerIdentity,
        to: scopedIdentity(workspaceId, profileId, "new"),
        fromRecovery: recoveryNamespace,
        toRecovery: scopedIdentity(workspaceId, profileId, postId ?? "new"),
      });
      setOwnerProfileId(profileId);
    },
    [
      brandProfiles,
      composerIdentity,
      initialPostId,
      ownerProfileId,
      postId,
      recoveryNamespace,
      setOwnerProfileId,
      workspaceId,
    ],
  );
  const clearOwnerAdoption = useCallback(() => setOwnerAdoption(null), []);
  return { adoptOwnerProfileId, clearOwnerAdoption, ownerAdoption };
}

function useSavedRevision(postRevision: number | undefined) {
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const revisionRef = useRef<number | null>(null);
  const setRevision = useCallback((next: number | null) => {
    revisionRef.current = next;
    setSavedRevision(next);
  }, []);
  if (savedRevision === null && postRevision !== undefined) {
    setSavedRevision(postRevision);
  }
  const revision = savedRevision ?? postRevision ?? null;
  useEffect(() => {
    revisionRef.current = revision;
  }, [revision]);
  return { revision, revisionRef, setRevision };
}

export function useComposerIdentity(initialPostId: string | undefined, seededProfileId?: string) {
  const { brandProfiles, selectedBrandProfileId } = useWorkspace();
  const collectionProfileId = seededProfileId ?? selectedBrandProfileId;
  const scope = useSessionScope();
  const profileNames = useMemo(
    () => new Map(brandProfiles.map((profile) => [profile.id, profile.name])),
    [brandProfiles],
  );
  const [createdPostId, setCreatedPostId] = useState<string | null>(null);
  const postId = initialPostId ?? createdPostId;
  const [hydratedPostId, setHydratedPostId] = useState<string | null>(null);
  const collectionProfileIsValid = brandProfiles.some(
    (profile) => profile.id === collectionProfileId,
  );
  const [ownerProfileId, setOwnerProfileId] = useState<string | null>(() =>
    initialPostId === undefined && collectionProfileIsValid ? collectionProfileId : null,
  );
  const [ownerWorkspaceId, setOwnerWorkspaceId] = useState(scope.workspaceId);
  const composerIdentity = scopedIdentity(
    scope.workspaceId,
    ownerProfileId,
    initialPostId ?? "new",
  );
  const recoveryNamespace = scopedIdentity(scope.workspaceId, ownerProfileId, postId ?? "new");
  const { adoptOwnerProfileId, clearOwnerAdoption, ownerAdoption } = useOwnerAdoption({
    brandProfiles,
    composerIdentity,
    initialPostId,
    ownerProfileId,
    postId,
    recoveryNamespace,
    setOwnerProfileId,
    workspaceId: scope.workspaceId,
  });
  const recoveryNamespaceRef = useRef("");
  const composerIdentityRef = useRef("");
  const postIdRef = useRef<string | null>(null);
  useEffect(() => {
    recoveryNamespaceRef.current = recoveryNamespace;
    composerIdentityRef.current = composerIdentity;
    postIdRef.current = postId;
  }, [composerIdentity, postId, recoveryNamespace]);

  const postQuery = usePost(scope, postId ?? "", postId !== null);
  const { revision, revisionRef, setRevision } = useSavedRevision(postQuery.data?.revision);
  const validCollectionProfileId = collectionProfileIsValid ? collectionProfileId : null;
  const candidateOwnerId = ownerCandidate(
    initialPostId,
    postQuery.data?.brand_profile_id,
    validCollectionProfileId,
    brandProfiles.length === 1 ? brandProfiles[0]?.id : undefined,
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
    adoptOwnerProfileId,
    clearOwnerAdoption,
    ownerAdoption,
    composerIdentity,
    recoveryNamespace,
    recoveryNamespaceRef,
    composerIdentityRef,
    postIdRef,
    postQuery,
  };
}
