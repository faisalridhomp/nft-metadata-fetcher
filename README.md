# nft-metadata-fetcher

Fetch and validate ERC-721 token metadata from a `tokenURI` —
`https://`, `ipfs://` (rewritten through a public gateway), or
`data:application/json`. Optionally resolves the `tokenURI` on-chain
first with a manual `eth_call` (selector `0xc87b56dd`).
**Zero dependencies**, Node.js >= 18.

## Usage

```console
$ node src/cli.js --contract 0xBC4CA0EdA7647A8aB7C2061c2E118a18a936f13D --token-id 1
tokenURI: ipfs://QmeSjSinHpPnmXmspMjwiXyN6zS4E9zccariGR3jxcaWtq/1
{
  "image": "ipfs://QmPbxeGcXhYQQNgsC6a36dDyYUcHgMLnGKnF8pVFmGsvqi",
  "attributes": [
    { "trait_type": "Mouth", "value": "Grin" },
    { "trait_type": "Clothes", "value": "Vietnam Jacket" },
    { "trait_type": "Background", "value": "Orange" },
    { "trait_type": "Eyes", "value": "Blue Beams" },
    { "trait_type": "Fur", "value": "Robot" }
  ]
}
imageUrl: https://gateway.pinata.cloud/ipfs/QmPbxeGcXhYQQNgsC6a36dDyYUcHgMLnGKnF8pVFmGsvqi
valid: false
  error: name: missing or not a non-empty string
  warning: description: missing
```

Real output, 2026-12-23 (Bored Ape #1, attributes abridged to one line
each). Note `valid: false`: BAYC metadata genuinely has no `name` or
`description` field, and the validator says so instead of rubber-stamping
it. Exit code is 1 when validation fails.

Or pass a URI directly: `node src/cli.js ipfs://Qm…/1`.
Options: `--gateway <url>`, `--rpc <url>`.

Validation rules: `name` and `image` must be non-empty strings
(errors); missing/non-string `description` is a warning (real
collections omit it); `attributes`, when present, must be an array of
`{ trait_type, value }`. Unknown extra fields pass through.

As a library:

```js
import { fetchMetadata, fetchTokenUri, resolveUri, validateMetadata } from "./src/index.js";

const { metadata, imageUrl, validation } = await fetchMetadata("ipfs://Qm…/1");
```

## Test

```console
$ npm test        # node --test, 6 tests, mocked fetch — no network
```

Covers `ipfs://` rewriting (including the `ipfs://ipfs/<cid>`
double-prefix some contracts emit), validation errors/warnings,
HTTP/JSON failure surfaces, `data:` URIs, and `tokenURI` calldata +
ABI-string decoding.

## Limitations

- Default gateway is Pinata's public one: `ipfs.io`, `dweb.link`,
  `nftstorage.link`, and `w3s.link` all returned HTTP 403 from the
  test environment on 2026-12-23, while Pinata and Filebase worked.
  Public gateways rate-limit; use `--gateway` with your own for volume.
- `ar://` (Arweave) URIs are rejected, not silently mishandled.
- ERC-1155 `{id}` URI templating is not expanded.
- Metadata is trusted as served; nothing verifies the content matches
  the CID beyond what the gateway does.

## License

MIT
