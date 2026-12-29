// Points the two sites at each other's address, everywhere it is written.
//   npm run addresses -- https://<stokpro address> https://<label maker address>
// Then run "npm run build". The current addresses are read from the files.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const [stokpro, labelmaker] = process.argv.slice(2).map((url) => {
  const { protocol, origin } = new URL(url);
  if (!/^https?:$/.test(protocol)) throw new Error(`Not a web address: ${url}`);
  return origin;
});
if (!stokpro || !labelmaker || stokpro === labelmaker) {
  throw new Error("Give two different addresses: StokPro first, then the label maker.");
}

const oldLabelmaker = JSON.parse(read("stokpro/agent-manifest.json")).allowed_peers[0];
const oldStokpro = read("labelmaker/bridge/bridge-actions.js").match(/CALLERS = \["([^"]+)"\]/)[1];
for (const [path, from, to] of [
  ["stokpro/agent-manifest.json", oldLabelmaker, labelmaker],
  ["stokpro/stokpro.hocon", oldLabelmaker, labelmaker],
  ["stokpro/index.html", oldLabelmaker, labelmaker],
  ["labelmaker/bridge/bridge-actions.js", oldStokpro, stokpro],
]) {
  const text = read(path);
  if (!text.includes(from)) throw new Error(`${path} does not contain ${from}`);
  writeFileSync(new URL(path, root), text.replaceAll(from, to));
  console.log(`${path}: ${from} -> ${to}`);
}
