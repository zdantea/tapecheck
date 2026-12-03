'use strict';
// TapeCheck — live read-only checks against TapeOut contracts on X Layer mainnet.
const RPCS = ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'];
const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const MARKET = '0xd89f358c48a7B632c9845af2a02A32eB90DD75DB';
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const SEL = {
  cpuCount: '0xa94da8a7', deployFee: '0xeb2a5d2c', protocolFee: '0xb0e21e8a',
  isSealed: '0x631f9852', owner: '0x8da5cb5b', cpuAt: '0x4bc7cbbd',
  transistors: '0x6fbd1719', minted: '0x4f02c420', mintPrice: '0x6817c76c',
  creator: '0x02d05d3f', feeBps: '0x24a9d853', nextListingId: '0xaaccf1ec'
};
// Set after testnet deploy (scripts/deploy.mjs prints it).
const RECEIPTS_CONTRACT = '';
const RECEIPTS_CHAIN = 1952; // X Layer testnet

let rpcId = 0;
async function rpc(method, params) {
  let lastErr;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params })
      });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || 'RPC error');
      return j.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
const call = (to, data, block) => rpc('eth_call', [{ to, data }, block || 'latest']);
const toBig = h => BigInt(h);
const toAddr = h => '0x' + h.slice(-40);
const okb = wei => (Number(BigInt(wei)) / 1e18).toLocaleString('en-US', { maximumFractionDigits: 12 }) + ' OKB';
const short = a => a.slice(0, 8) + '…' + a.slice(-4);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let state = { block: null, cpuCount: null, protocolFee: null, marketFeeBps: null, snapshot: null };

async function loadOverview() {
  const block = await rpc('eth_blockNumber', []);
  state.block = block;
  const [count, deployFee, protocolFee, fSealed, fOwner, fImpl, mFee, mSealed, nextId] = await Promise.all([
    call(FACTORY, SEL.cpuCount, block), call(FACTORY, SEL.deployFee, block),
    call(FACTORY, SEL.protocolFee, block), call(FACTORY, SEL.isSealed, block),
    call(FACTORY, SEL.owner, block), rpc('eth_getStorageAt', [FACTORY, IMPL_SLOT, block]),
    call(MARKET, SEL.feeBps, block), call(MARKET, SEL.isSealed, block),
    call(MARKET, SEL.nextListingId, block)
  ]);
  state.cpuCount = toBig(count); state.protocolFee = toBig(protocolFee);
  state.marketFeeBps = Number(toBig(mFee));
  $('maxidx').textContent = (state.cpuCount - 1n).toString();
  $('netstat').textContent = 'X Layer mainnet · block ' + toBig(block).toLocaleString('en-US');
  const stats = [
    ['Processors (CPUs)', state.cpuCount.toLocaleString('en-US')],
    ['Deploy fee', okb(deployFee)],
    ['Protocol fee / mint', okb(protocolFee)],
    ['Market fee', (state.marketFeeBps / 100) + '%'],
    ['Market listings so far', toBig(nextId).toString()],
    ['Factory sealed', toBig(fSealed) ? 'Yes' : 'No — owner can still change config'],
    ['Market sealed', toBig(mSealed) ? 'Yes' : 'No'],
    ['Factory owner', short(toAddr(fOwner))],
    ['Factory implementation', short(toAddr(fImpl))]
  ];
  $('overview-grid').innerHTML = stats.map(([k, v]) =>
    `<div class="stat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
}

async function runCheck() {
  const idx = BigInt($('cpu-index').value || '0');
  const out = $('passport');
  out.innerHTML = '<p>Reading chain…</p>';
  try {
    const block = await rpc('eth_blockNumber', []);
    const arg = idx.toString(16).padStart(64, '0');
    const processor = toAddr(await call(FACTORY, SEL.cpuAt + arg, block));
    const token = toAddr(await call(processor, SEL.transistors, block));
    const [minted, mintPrice, creator] = await Promise.all([
      call(token, SEL.minted, block), call(token, SEL.mintPrice, block), call(token, SEL.creator, block)
    ]);
    const snap = {
      app: 'TapeCheck/v1', chainId: 196, blockNumber: toBig(block).toString(),
      cpuIndex: idx.toString(), processor, transistorToken: token,
      minted: toBig(minted).toString(), mintPriceWei: toBig(mintPrice).toString(),
      creator: toAddr(creator), protocolFeeWei: state.protocolFee?.toString(),
      marketFeeBps: state.marketFeeBps, checkedAt: new Date().toISOString()
    };
    state.snapshot = snap;
    const notes = [];
    if (toBig(mintPrice) === 0n) notes.push(['warn', 'Mint price is 0 — minting may be free or not yet configured; confirm before relying on resale value.']);
    notes.push(['warn', 'Factory and market are not sealed: the owner can still change fees/implementation. Re-check before large purchases.']);
    notes.push(['ok', 'Processor and transistor token resolved live from the official TapeOut factory registry.']);
    const verdict = toBig(mintPrice) === 0n ? 2 : 1;
    snap.verdict = verdict;
    out.innerHTML = `<table>
      <tr><th>Processor</th><td><code>${esc(processor)}</code></td></tr>
      <tr><th>Transistor token</th><td><code>${esc(token)}</code></td></tr>
      <tr><th>Creator</th><td><code>${esc(snap.creator)}</code></td></tr>
      <tr><th>Minted supply</th><td>${toBig(minted).toLocaleString('en-US')}</td></tr>
      <tr><th>Mint price</th><td>${okb(mintPrice)}</td></tr>
      <tr><th>Verdict</th><td class="${verdict === 1 ? 'ok' : 'warn'}">${verdict === 1 ? 'OK — standard checks pass' : 'Caution — read notes'}</td></tr>
      </table>` + notes.map(([c, t]) => `<p class="${c}">• ${esc(t)}</p>`).join('');
    $('quote-card').hidden = false; $('receipt-card').hidden = false;
    renderQuote();
    const canonical = JSON.stringify(snap, Object.keys(snap).sort());
    const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    const hash = '0x' + [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, '0')).join('');
    state.snapshotHash = hash;
    $('snap-hash').textContent = hash;
    $('snap-json').textContent = JSON.stringify(snap, null, 2);
  } catch (e) {
    out.innerHTML = `<p class="bad">Check failed: ${esc(e.message)}</p>`;
  }
}

function renderQuote() {
  const s = state.snapshot; if (!s) return;
  const n = BigInt($('mint-n').value || '1');
  const price = BigInt(s.mintPriceWei), fee = BigInt(s.protocolFeeWei || '0');
  const total = n * price + fee;
  $('quote').innerHTML = `<table>
    <tr><th>Transistors</th><td>${n.toLocaleString('en-US')} × ${okb(price)}</td></tr>
    <tr><th>Protocol fee</th><td>${okb(fee)}</td></tr>
    <tr><th>Total to mint (excl. gas)</th><td><b>${okb(total)}</b></td></tr>
    <tr><th>Resale market fee</th><td>${(s.marketFeeBps / 100)}% of sale price</td></tr></table>`;
}

async function anchor() {
  const st = $('anchor-status');
  if (!RECEIPTS_CONTRACT) { st.textContent = 'Receipts contract not deployed yet — run scripts/deploy.mjs on testnet first.'; return; }
  if (!window.ethereum) { st.textContent = 'No wallet found in this browser.'; return; }
  try {
    const chainId = await window.ethereum.request({ method: 'eth_chainId' });
    if (parseInt(chainId, 16) !== RECEIPTS_CHAIN) { st.textContent = 'Switch wallet to X Layer testnet (1952) first.'; return; }
    const [from] = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const s = state.snapshot;
    // anchorReceipt(address,bytes32,uint64,uint8) selector:
    const data = '0x7844a8d8' + s.processor.slice(2).padStart(64, '0') +
      state.snapshotHash.slice(2) + BigInt(s.blockNumber).toString(16).padStart(64, '0') +
      s.verdict.toString(16).padStart(64, '0');
    const tx = await window.ethereum.request({ method: 'eth_sendTransaction', params: [{ from, to: RECEIPTS_CONTRACT, data }] });
    st.textContent = 'Receipt anchored: ' + tx;
  } catch (e) { st.textContent = 'Anchor failed: ' + e.message; }
}

$('check-btn').addEventListener('click', runCheck);
$('mint-n').addEventListener('input', renderQuote);
$('anchor-btn').addEventListener('click', anchor);
loadOverview().then(runCheck).catch(e => { $('netstat').textContent = 'RPC unavailable: ' + e.message; });
