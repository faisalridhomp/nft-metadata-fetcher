#!/usr/bin/env node
// Usage:
//   node src/cli.js <tokenURI> [--gateway https://gateway.pinata.cloud/ipfs/]
//   node src/cli.js --contract 0x… --token-id 1 [--rpc <url>] [--gateway <url>]
import { fetchMetadata, fetchTokenUri, DEFAULT_GATEWAY } from "./index.js";

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

if (args.length === 0 || args.includes("--help")) {
  console.error("usage: nft-metadata-fetcher <tokenURI> [--gateway <url>]");
  console.error("       nft-metadata-fetcher --contract 0x… --token-id <id> [--rpc <url>] [--gateway <url>]");
  process.exit(args.includes("--help") ? 0 : 1);
}

try {
  let uri = args.find((a) => !a.startsWith("--") && a !== flag("--contract") && a !== flag("--token-id") && a !== flag("--rpc") && a !== flag("--gateway"));
  if (flag("--contract")) {
    if (flag("--token-id") === undefined) throw new Error("--contract needs --token-id");
    uri = await fetchTokenUri(flag("--contract"), flag("--token-id"), {
      rpc: flag("--rpc") ?? "https://ethereum-rpc.publicnode.com",
    });
    console.log(`tokenURI: ${uri}`);
  }
  if (!uri) throw new Error("no tokenURI given");
  const result = await fetchMetadata(uri, { gateway: flag("--gateway") ?? DEFAULT_GATEWAY });
  console.log(JSON.stringify(result.metadata, null, 2));
  console.log(`imageUrl: ${result.imageUrl ?? "(unresolvable scheme, see image field)"}`);
  const { valid, errors, warnings } = result.validation;
  console.log(`valid: ${valid}`);
  for (const e of errors) console.log(`  error: ${e}`);
  for (const w of warnings) console.log(`  warning: ${w}`);
  process.exit(valid ? 0 : 1);
} catch (err) {
  console.error(`error: ${err.message}`);
  process.exit(1);
}
