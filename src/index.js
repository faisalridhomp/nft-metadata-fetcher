// Fetch and validate ERC-721 token metadata from a tokenURI.
// Handles https://, ipfs:// (rewritten through a public gateway),
// and data:application/json URIs. Optionally resolves tokenURI
// on-chain first via a manual eth_call (selector 0xc87b56dd).

// Pinata's public gateway is the default because ipfs.io/dweb.link
// returned HTTP 403 from the test environment (2026-12-23); any
// gateway works via the `gateway` option / --gateway flag.
export const DEFAULT_GATEWAY = "https://gateway.pinata.cloud/ipfs/";
export const TOKEN_URI_SELECTOR = "0xc87b56dd"; // tokenURI(uint256)

/** Rewrite ipfs://<cid>/<path> to a gateway URL; pass http(s)/data through. */
export function resolveUri(uri, gateway = DEFAULT_GATEWAY) {
  if (typeof uri !== "string" || uri.trim() === "") {
    throw new TypeError("uri must be a non-empty string");
  }
  const value = uri.trim();
  if (value.startsWith("ipfs://")) {
    // Some contracts return ipfs://ipfs/<cid>; don't double the prefix.
    const path = value.slice("ipfs://".length).replace(/^ipfs\//, "");
    if (!path) throw new RangeError(`empty ipfs path in "${uri}"`);
    return gateway.replace(/\/?$/, "/") + path;
  }
  if (/^https?:\/\//.test(value) || value.startsWith("data:")) return value;
  throw new RangeError(
    `unsupported URI scheme in "${uri}" (supported: https://, http://, ipfs://, data:)`,
  );
}

function decodeDataUri(uri) {
  const match = /^data:application\/json(;base64)?,(.*)$/s.exec(uri);
  if (!match) throw new RangeError("only data:application/json URIs are supported");
  const text = match[1]
    ? Buffer.from(match[2], "base64").toString("utf8")
    : decodeURIComponent(match[2]);
  return JSON.parse(text);
}

/**
 * Validate metadata against the ERC-721 JSON schema shape.
 * name + image are errors when missing/not strings; description is a
 * warning (plenty of real collections omit it). Unknown fields pass.
 */
export function validateMetadata(metadata) {
  const errors = [];
  const warnings = [];
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { valid: false, errors: ["metadata is not a JSON object"], warnings };
  }
  if (typeof metadata.name !== "string" || metadata.name.trim() === "") {
    errors.push("name: missing or not a non-empty string");
  }
  if (typeof metadata.image !== "string" || metadata.image.trim() === "") {
    errors.push("image: missing or not a non-empty string");
  }
  if (metadata.description === undefined) {
    warnings.push("description: missing");
  } else if (typeof metadata.description !== "string") {
    warnings.push("description: not a string");
  }
  if (metadata.attributes !== undefined) {
    if (!Array.isArray(metadata.attributes)) {
      errors.push("attributes: not an array");
    } else {
      metadata.attributes.forEach((attr, i) => {
        if (!attr || typeof attr !== "object" || !("trait_type" in attr) || !("value" in attr)) {
          errors.push(`attributes[${i}]: expected { trait_type, value }`);
        }
      });
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}

/** Fetch metadata JSON for a tokenURI. fetchImpl is injectable for tests. */
export async function fetchMetadata(uri, { gateway = DEFAULT_GATEWAY, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const url = resolveUri(uri, gateway);
  let metadata;
  if (url.startsWith("data:")) {
    metadata = decodeDataUri(url);
  } else {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      throw new Error(`fetching ${url} returned HTTP ${response.status}`);
    }
    metadata = await response.json().catch(() => {
      throw new Error(`response from ${url} is not valid JSON`);
    });
  }
  const validation = validateMetadata(metadata);
  return {
    uri,
    url,
    metadata,
    // Image is usually ipfs:// too; give callers a fetchable URL.
    imageUrl:
      typeof metadata?.image === "string"
        ? safeResolve(metadata.image, gateway)
        : null,
    validation,
  };
}

function safeResolve(uri, gateway) {
  try {
    return resolveUri(uri, gateway);
  } catch {
    return null; // e.g. ar:// images: reported as-is in metadata.image
  }
}

/** ABI-encode tokenURI(uint256) calldata. */
export function encodeTokenUriCall(tokenId) {
  const id = BigInt(tokenId);
  if (id < 0n) throw new RangeError("tokenId must be >= 0");
  return TOKEN_URI_SELECTOR + id.toString(16).padStart(64, "0");
}

/** Decode the ABI string returned by tokenURI: offset, length, bytes. */
export function decodeAbiString(hex) {
  if (typeof hex !== "string" || !/^0x[0-9a-fA-F]*$/.test(hex)) {
    throw new TypeError(`invalid hex return data: ${JSON.stringify(hex)}`);
  }
  const bytes = Buffer.from(hex.slice(2), "hex");
  if (bytes.length < 64) throw new RangeError("return data too short for an ABI string");
  const offset = Number(BigInt("0x" + bytes.subarray(0, 32).toString("hex")));
  const length = Number(BigInt("0x" + bytes.subarray(offset, offset + 32).toString("hex")));
  const start = offset + 32;
  if (bytes.length < start + length) throw new RangeError("return data truncated");
  return bytes.subarray(start, start + length).toString("utf8");
}

/** Resolve tokenURI on-chain via eth_call to a public RPC. */
export async function fetchTokenUri(contract, tokenId, { rpc = "https://ethereum-rpc.publicnode.com", fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(contract)) {
    throw new TypeError(`invalid contract address: ${JSON.stringify(contract)}`);
  }
  const response = await fetchImpl(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to: contract, data: encodeTokenUriCall(tokenId) }, "latest"],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`RPC returned HTTP ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`RPC error ${body.error.code}: ${body.error.message}`);
  if (!body.result || body.result === "0x") {
    throw new Error("tokenURI call returned empty data (wrong contract or token?)");
  }
  return decodeAbiString(body.result);
}
