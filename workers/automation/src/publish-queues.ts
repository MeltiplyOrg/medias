import { isPlatform, type Platform } from "@medias/domain";

import { publishWorkloadFor, type PublishWorkloadName } from "./queue-workloads";

export function publishingQueueFor(platform: Platform): PublishWorkloadName {
  if (!isPlatform(platform)) {
    throw new Error(`${String(platform)} publish Queue binding is unavailable`);
  }
  return publishWorkloadFor(platform);
}
