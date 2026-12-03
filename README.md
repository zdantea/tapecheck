# TapeCheck

Passport & pre-buy check for TapeOut processors on X Layer. Reads TapeOut's live contracts (CPU Factory, Circuit Market, processor + transistor-token contracts), shows a buyer-ready passport with a true mint-cost quote and a plain-language verdict, and anchors each check's snapshot hash on-chain via `TapeCheckReceipts` so results are provable later.

Built for **X Layer TapeOut Accelerate** (OKX). Free to check; no wallet needed for reads.

## Run locally
```sh
python3 -m http.server 8931 --directory web   # open http://localhost:8931
node scripts/read-tapeout.mjs 0               # verify live TapeOut reads (mainnet, read-only)
node test/receipts.test.mjs                   # contract tests on local EVM
```

## Deploy receipts contract (X Layer testnet 1952, free faucet OKB)
```sh
# faucet: https://web3.okx.com/xlayer/faucet
DEPLOYER_KEY=0x... node scripts/deploy.mjs    # then set RECEIPTS_CONTRACT in web/app.js
```

## TapeOut contracts used (X Layer mainnet, chain 196)
- CPU Factory `0x1f09daefa827f02cbb40967cc91b259763760761`
- Circuit Market `0xd89f358c48a7B632c9845af2a02A32eB90DD75DB`
- Processors via `cpuAt(i)`; transistor tokens via `transistors()`

## License
MIT
