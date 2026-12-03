// Deploy TapeCheckReceipts to X Layer testnet (1952). Free faucet OKB only.
// Usage: DEPLOYER_KEY=0x... node scripts/deploy.mjs
// Faucet: https://web3.okx.com/xlayer/faucet  (testnet OKB has no value)
import { ethers } from 'ethers';
import fs from 'node:fs';

const RPC = process.env.XLAYER_TESTNET_RPC || 'https://testrpc.xlayer.tech/terigon';
const key = process.env.DEPLOYER_KEY;
if (!key) { console.error('Set DEPLOYER_KEY (throwaway testnet key only).'); process.exit(1); }
const provider = new ethers.JsonRpcProvider(RPC);
const net = await provider.getNetwork();
if (net.chainId !== 1952n) { console.error('Wrong chain:', net.chainId.toString()); process.exit(1); }
const wallet = new ethers.Wallet(key, provider);
const bal = await provider.getBalance(wallet.address);
console.log('deployer', wallet.address, 'balance', ethers.formatEther(bal), 'OKB (testnet)');
if (bal === 0n) { console.error('No testnet OKB — claim from faucet first.'); process.exit(1); }
const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL('../contracts/TapeCheckReceipts.json', import.meta.url)));
const c = await new ethers.ContractFactory(abi, bytecode, wallet).deploy();
await c.waitForDeployment();
const addr = await c.getAddress();
console.log('TapeCheckReceipts deployed:', addr);
console.log('Explorer: https://web3.okx.com/explorer/x-layer-testnet/address/' + addr);
console.log('Next: set RECEIPTS_CONTRACT in web/app.js to', addr);
