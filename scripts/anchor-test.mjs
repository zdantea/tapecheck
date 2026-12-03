// Anchor one real TapeCheck receipt on X Layer testnet and read it back.
// Mirrors the web app flow: read TapeOut mainnet (pinned block) -> canonical
// snapshot JSON -> SHA-256 hash -> anchorReceipt on TapeCheckReceipts (1952).
// Usage: DEPLOYER_KEY=0x... node scripts/anchor-test.mjs [cpuIndex]
import { ethers } from 'ethers';
import crypto from 'node:crypto';

const MAINNET_RPCS = ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'];
const TESTNET_RPC = process.env.XLAYER_TESTNET_RPC || 'https://testrpc.xlayer.tech/terigon';
const RECEIPTS = '0x124aA50467e0a8A75556Fb0bAC52661cbF0fA1D1';
const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const MARKET = '0xd89f358c48a7B632c9845af2a02A32eB90DD75DB';
const cpuIndex = BigInt(process.argv[2] || '477');

const key = process.env.DEPLOYER_KEY;
if (!key) { console.error('Set DEPLOYER_KEY (throwaway testnet key only).'); process.exit(1); }

let main;
for (const url of MAINNET_RPCS) {
  try { main = new ethers.JsonRpcProvider(url); await main.getBlockNumber(); break; }
  catch { main = null; }
}
if (!main) { console.error('Mainnet RPC unreachable'); process.exit(1); }

const FACTORY_ABI = ['function cpuAt(uint256) view returns (address)', 'function protocolFee() view returns (uint256)', 'function cpuCount() view returns (uint256)'];
const MARKET_ABI = ['function feeBps() view returns (uint256)'];
const TOKEN_ABI = ['function minted() view returns (uint256)', 'function mintPrice() view returns (uint256)', 'function creator() view returns (address)'];
const PROC_ABI = ['function transistors() view returns (address)'];

const block = await main.getBlockNumber();
const factory = new ethers.Contract(FACTORY, FACTORY_ABI, main);
const market = new ethers.Contract(MARKET, MARKET_ABI, main);
const processor = await factory.cpuAt(cpuIndex, { blockTag: block });
const tokenAddr = await new ethers.Contract(processor, PROC_ABI, main).transistors({ blockTag: block });
const token = new ethers.Contract(tokenAddr, TOKEN_ABI, main);
const [minted, mintPrice, creator, protocolFee, feeBps] = await Promise.all([
  token.minted({ blockTag: block }), token.mintPrice({ blockTag: block }),
  token.creator({ blockTag: block }), factory.protocolFee({ blockTag: block }),
  market.feeBps({ blockTag: block })
]);

const snap = {
  app: 'TapeCheck/v1', chainId: 196, blockNumber: block.toString(),
  cpuIndex: cpuIndex.toString(), processor, transistorToken: tokenAddr,
  minted: minted.toString(), mintPriceWei: mintPrice.toString(),
  creator, protocolFeeWei: protocolFee.toString(),
  marketFeeBps: Number(feeBps), checkedAt: new Date().toISOString(),
  verdict: mintPrice === 0n ? 2 : 1
};
const canonical = JSON.stringify(snap, Object.keys(snap).sort());
const hash = '0x' + crypto.createHash('sha256').update(canonical).digest('hex');
console.log('snapshot:', canonical);
console.log('sha256:', hash);

const testnet = new ethers.JsonRpcProvider(TESTNET_RPC);
const wallet = new ethers.Wallet(key, testnet);
const receipts = new ethers.Contract(RECEIPTS, [
  'function anchorReceipt(address,bytes32,uint64,uint8) returns (uint256)',
  'function receiptByHash(bytes32) view returns (bool,uint256)',
  'function receipts(uint256) view returns (address,address,bytes32,uint64,uint8,uint64)',
  'function receiptsOf(address) view returns (uint256[])',
  'function receiptCount() view returns (uint256)'
], wallet);

const [already] = await receipts.receiptByHash(hash);
if (already) { console.log('Hash already anchored — skipping send.'); }
else {
  const tx = await receipts.anchorReceipt(processor, hash, block, snap.verdict);
  console.log('anchor tx:', tx.hash);
  const rcpt = await tx.wait();
  console.log('mined in testnet block', rcpt.blockNumber, 'status', rcpt.status);
}
const [found, id] = await receipts.receiptByHash(hash);
console.log('receiptByHash -> found:', found, 'id:', id.toString());
const r = await receipts.receipts(id);
console.log('receipt:', { checker: r[0], processor: r[1], snapshotHash: r[2], blockNumber: r[3].toString(), verdict: Number(r[4]), timestamp: r[5].toString() });
console.log('receiptsOf(processor):', (await receipts.receiptsOf(processor)).map(x => x.toString()));
console.log('receiptCount:', (await receipts.receiptCount()).toString());
console.log('Explorer tx/contract: https://web3.okx.com/explorer/x-layer-testnet/address/' + RECEIPTS);
