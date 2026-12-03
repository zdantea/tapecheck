// Local EVM test for TapeCheckReceipts (ganache). Run: node test/receipts.test.mjs
import Ganache from 'ganache';
import { ethers } from 'ethers';
import fs from 'node:fs';

const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL('../contracts/TapeCheckReceipts.json', import.meta.url)));
const provider = new ethers.BrowserProvider(Ganache.provider());
const signer = await provider.getSigner(0);
const factory = new ethers.ContractFactory(abi, bytecode, signer);
const c = await factory.deploy();
await c.waitForDeployment();
const addr = await c.getAddress();
console.log('deployed (local):', addr);

const processor = '0x839bdd6fa7a66416a609a735e11de5411b98574e';
const hash = ethers.sha256(ethers.toUtf8Bytes('{"app":"TapeCheck/v1","cpuIndex":"0"}'));
const tx = await c.anchorReceipt(processor, hash, 77521431, 2);
await tx.wait();
console.log('receiptCount:', (await c.receiptCount()).toString());
const [found, id] = await c.receiptByHash(hash);
console.log('byHash:', found, id.toString());
const r = await c.receipts(0);
console.log('receipt0 verdict/block:', r.verdict.toString(), r.blockNumber.toString());
try {
  const dup = await c.anchorReceipt(processor, hash, 77521431, 2);
  await dup.wait();
  console.log('FAIL: duplicate accepted');
  process.exit(1);
} catch { console.log('duplicate correctly rejected'); }
try {
  const bad = await c.anchorReceipt(processor, ethers.sha256(ethers.toUtf8Bytes('x')), 1, 9);
  await bad.wait();
  console.log('FAIL: bad verdict accepted');
  process.exit(1);
} catch { console.log('bad verdict correctly rejected'); }
console.log('ALL TESTS PASS');
