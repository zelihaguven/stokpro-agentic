// Builds both agent networks with the contest's own script. Pass --check to only check.
// The contest repository is expected next to this one, or at AGENTIC_WEB.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const contest = process.env.AGENTIC_WEB ?? `${root}/../agentic-web`;
const script = `${contest}/skills/agentify-website/scripts/build_network.mjs`;
for (const site of ["labelmaker", "stokpro"]) {
  execFileSync(process.execPath, [script, `${site}/${site}.hocon`, "--manifest", `${site}/agent-manifest.json`, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
}
