# TapeCheck

**Live app:** https://zdantea.github.io/tapecheck/

Passport & pre-buy check for TapeOut processors on X Layer. Reads TapeOut's live contracts (CPU Factory, Circuit Market, processor + transistor-token contracts), shows a buyer-ready passport with a true mint-cost quote and a plain-language verdict, and anchors each check's snapshot hash on-chain via `TapeCheckReceipts` so results are provable later.

Built for **X Layer TapeOut Accelerate** (OKX), 3–6 Dec 2026. Free to check; no wallet needed for reads.

## Features
- **Live overview** — processor count, deploy/protocol/market fees, sealing status, factory owner + implementation, all pinned to one block.
- **Processor passport** — name, creator, deployment age (creation block found by binary search), minted vs supply cap, mint price, proxy implementation, and a plain-language go/caution verdict with reasons.
- **Mint cost quote** — quantity × mint price + protocol fee, remaining supply under cap, resale market fee.
- **Compare** — two processors side by side with differences highlighted (incl. same-creator detection).
- **On-chain receipts** — every check builds a canonical snapshot JSON (block-pinned reads); its SHA-256 hash + verdict can be anchored in `TapeCheckReceipts`, and the app shows the receipt history per processor. Anyone can re-run the check at the snapshot block and compare hashes.
- **Share links** — `?cpu=N` deep-links a passport.

## Contracts
- TapeOut CPU Factory (X Layer mainnet, 196): `0x1f09daefa827f02cbb40967cc91b259763760761`
- TapeOut Circuit Market (196): `0xd89f358c48a7B632c9845af2a02A32eB90DD75DB`
- Processors via `cpuAt(i)`; transistor tokens via `transistors()` (`minted`, `mintPrice`, `creator`, `supplyCap`)
- **TapeCheckReceipts (X Layer testnet, 1952): `0x124aA50467e0a8A75556Fb0bAC52661cbF0fA1D1`** — [explorer](https://web3.okx.com/explorer/x-layer-testnet/address/0x124aA50467e0a8A75556Fb0bAC52661cbF0fA1D1). Testnet for the demo so anchoring stays free; the contract is mainnet-ready (no funds, no admin, no upgrade path).

## Run locally
```sh
python3 -m http.server 8931 --directory web   # open http://localhost:8931
node scripts/read-tapeout.mjs 0               # verify live TapeOut reads (mainnet, read-only)
node test/receipts.test.mjs                   # contract tests on local EVM
DEPLOYER_KEY=0x... node scripts/anchor-test.mjs 477   # anchor + read back a receipt (testnet)
```

## Deploy receipts contract (X Layer testnet 1952, free faucet OKB)
```sh
# faucet: https://web3.okx.com/xlayer/faucet
DEPLOYER_KEY=0x... node scripts/deploy.mjs    # then set RECEIPTS_CONTRACT in web/app.js
```

## Revenue model
Free basic checks drive adoption. Paid layer: per-check API for marketplaces/wallets, "Checked" badges for creators, and change alerts when fees, owner, or implementation move.

## License
MIT
