import { localStackConfig } from "./infra/alchemy/local-stack";
import { mediasLocalStack } from "./infra/alchemy/stack";

export default mediasLocalStack(localStackConfig(process.env));
