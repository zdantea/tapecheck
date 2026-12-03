// Verify TapeOut live reads on X Layer mainnet (read-only). Run: node scripts/read-tapeout.mjs [cpuIndex]
const RPC = 'https://xlayerrpc.okx.com';
const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const MARKET = '0xd89f358c48a7B632c9845af2a02A32eB90DD75DB';
const SEL = { cpuCount: '0xa94da8a7', deployFee: '0xeb2a5d2c', protocolFee: '0xb0e21e8a', isSealed: '0x631f9852', owner: '0x8da5cb5b', cpuAt: '0x4bc7cbbd', transistors: '0x6fbd1719', minted: '0x4f02c420', mintPrice: '0x6817c76c', creator: '0x02d05d3f', feeBps: '0x24a9d853', nextListingId: '0xaaccf1ec' };
let id = 0;
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const U = h => BigInt(h), A = h => '0x' + h.slice(-40);
const idx = BigInt(process.argv[2] || '0');
console.log('block', U(await rpc('eth_blockNumber', [])).toString());
console.log('cpuCount', U(await call(FACTORY, SEL.cpuCount)).toString());
console.log('deployFee wei', U(await call(FACTORY, SEL.deployFee)).toString(), '| protocolFee wei', U(await call(FACTORY, SEL.protocolFee)).toString());
console.log('factory sealed', U(await call(FACTORY, SEL.isSealed)).toString(), '| owner', A(await call(FACTORY, SEL.owner)));
console.log('market feeBps', U(await call(MARKET, SEL.feeBps)).toString(), '| listings', U(await call(MARKET, SEL.nextListingId)).toString());
const proc = A(await call(FACTORY, SEL.cpuAt + idx.toString(16).padStart(64, '0')));
const token = A(await call(proc, SEL.transistors));
console.log('cpu', idx.toString(), 'processor', proc, 'token', token);
console.log('minted', U(await call(token, SEL.minted)).toString(), '| mintPrice wei', U(await call(token, SEL.mintPrice)).toString(), '| creator', A(await call(token, SEL.creator)));
