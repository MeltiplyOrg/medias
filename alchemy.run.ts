import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";

import { verifyDatabaseRoles } from "./infra/alchemy/hyperdrive";
import { mediasStackConfigFromEnv } from "./infra/alchemy/release-config";
import { mediasProviders, mediasResources } from "./infra/alchemy/stack";

export default Alchemy.Stack(
  "medias",
  {
    providers: mediasProviders,
    state: Cloudflare.state(),
  },
  mediasResources(mediasStackConfigFromEnv(), verifyDatabaseRoles),
);
