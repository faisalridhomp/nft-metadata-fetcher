import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveUri,
  validateMetadata,
  fetchMetadata,
  encodeTokenUriCall,
  decodeAbiString,
} from "../src/index.js";

test("ipfs:// URIs rewrite through the gateway", () => {
  assert.equal(
    resolveUri("ipfs://QmeSjSinHpPnmXmspMjwiXyN6zS4E9zccariGR3jxcaWtq/1"),
    "https://gateway.pinata.cloud/ipfs/QmeSjSinHpPnmXmspMjwiXyN6zS4E9zccariGR3jxcaWtq/1",
  );
  // The ipfs://ipfs/<cid> double-prefix some contracts emit:
  assert.equal(resolveUri("ipfs://ipfs/QmABC/2"), "https://gateway.pinata.cloud/ipfs/QmABC/2");
  assert.equal(
    resolveUri("ipfs://QmABC", "https://dweb.link/ipfs"),
    "https://dweb.link/ipfs/QmABC",
  );
  assert.equal(resolveUri("https://example.com/1.json"), "https://example.com/1.json");
  assert.throws(() => resolveUri("ar://abc123"), /unsupported URI scheme/);
  assert.throws(() => resolveUri(""), TypeError);
});

test("validation: name/image required, description is a warning", () => {
  const good = {
    name: "Token #1",
    description: "A token",
    image: "ipfs://QmImg/1.png",
    attributes: [{ trait_type: "Background", value: "Blue" }],
  };
  assert.deepEqual(validateMetadata(good), { valid: true, errors: [], warnings: [] });

  const noDescription = validateMetadata({ name: "T", image: "ipfs://Qm/1" });
  assert.equal(noDescription.valid, true);
  assert.deepEqual(noDescription.warnings, ["description: missing"]);

  const broken = validateMetadata({ description: 42, attributes: [{ trait_type: "X" }] });
  assert.equal(broken.valid, false);
  assert.match(broken.errors.join("\n"), /name:/);
  assert.match(broken.errors.join("\n"), /image:/);
  assert.match(broken.errors.join("\n"), /attributes\[0\]/);
  assert.equal(validateMetadata(null).valid, false);
  assert.equal(validateMetadata([1, 2]).valid, false);
});

// Mocked fetch: no network in tests.
test("fetchMetadata resolves ipfs, parses JSON, resolves image", async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    return {
      ok: true,
      json: async () => ({
        name: "Token #1",
        description: "desc",
        image: "ipfs://QmImg/1.png",
      }),
    };
  };
  const result = await fetchMetadata("ipfs://QmMeta/1", { fetchImpl });
  assert.deepEqual(seen, ["https://gateway.pinata.cloud/ipfs/QmMeta/1"]);
  assert.equal(result.imageUrl, "https://gateway.pinata.cloud/ipfs/QmImg/1.png");
  assert.equal(result.validation.valid, true);
});

test("fetchMetadata surfaces HTTP and JSON errors", async () => {
  await assert.rejects(
    fetchMetadata("https://example.com/x", { fetchImpl: async () => ({ ok: false, status: 404 }) }),
    /HTTP 404/,
  );
  await assert.rejects(
    fetchMetadata("https://example.com/x", {
      fetchImpl: async () => ({ ok: true, json: async () => { throw new Error("nope"); } }),
    }),
    /not valid JSON/,
  );
});

test("data: URIs decode without network", async () => {
  const payload = Buffer.from(JSON.stringify({ name: "On-chain", image: "data:image/svg+xml,x" })).toString("base64");
  const result = await fetchMetadata(`data:application/json;base64,${payload}`);
  assert.equal(result.metadata.name, "On-chain");
  assert.equal(result.validation.valid, true);
});

test("tokenURI calldata + ABI string decode round-trip", () => {
  assert.equal(
    encodeTokenUriCall(1),
    "0xc87b56dd" + "0".repeat(63) + "1",
  );
  const uri = "ipfs://QmeSjSinHpPnmXmspMjwiXyN6zS4E9zccariGR3jxcaWtq/1";
  const body = Buffer.from(uri, "utf8");
  const encoded =
    "0x" +
    (32).toString(16).padStart(64, "0") +
    body.length.toString(16).padStart(64, "0") +
    body.toString("hex").padEnd(Math.ceil(body.length / 32) * 64, "0");
  assert.equal(decodeAbiString(encoded), uri);
  assert.throws(() => decodeAbiString("0x1234"), RangeError);
});
