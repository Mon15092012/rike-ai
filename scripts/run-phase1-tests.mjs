import { spawnSync } from "node:child_process";

const commands = [
  ["npm", ["run", "test:auth"]],
  ["npm", ["run", "test:conversation-contract"]],
  ["npm", ["run", "test:context"]],
  ["npm", ["run", "test:memory"]],
  ["npm", ["run", "test:prefs"]],
  ["npm", ["run", "test:summary"]],
  ["npm", ["run", "test:attachments"]],
  ["npm", ["run", "test:telemetry"]],
  ["npm", ["run", "test:chat-shell"]],
  ["npm", ["run", "test:conversation-persistence"]],
  ["npm", ["run", "test:conversation-management"]],
  ["npm", ["run", "test:streaming-transport"]],
  ["npm", ["run", "test:phase1-integration"]],
  ["npm", ["run", "test:phase1-api-security"]],
  ["npm", ["run", "test:phase1-ui-a11y"]],
  ["npm", ["run", "test:phase1-acceptance"]],
  ["npm", ["run", "test:backend"]],
  ["npm", ["run", "test:adapter"]],
  ["npm", ["run", "test:model-feasibility"]],
  ["npm", ["run", "test:model-strategy"]],
  ["npm", ["run", "test:ux-a11y"]],
  ["npm", ["run", "test:tokenizer"]],
  ["npm", ["run", "test:tokenizer-research"]],
  ["npm", ["run", "test:training-pipeline"]],
  ["npm", ["run", "test:pretrain-prototype"]],
  ["npm", ["run", "test:distributed-training"]],
  ["npm", ["run", "test:sft-implementation"]],
  ["npm", ["run", "test:preference-data"]],
];

for (const [command, args] of commands) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log("Phase 1 tests passed.");
