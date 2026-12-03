'use strict';
// TapeCheck — live read-only checks against TapeOut contracts on X Layer mainnet,
// plus receipt history from TapeCheckReceipts on X Layer testnet.
const RPCS = ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'];
const TESTNET_RPCS = ['https://testrpc.xlayer.tech/terigon'];
const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const MARKET = '0xd89f358c48a7B632c9845af2a02A32eB90DD75DB';
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const SEL = {
  cpuCount: '0xa94da8a7', deployFee: '0xeb2a5d2c', protocolFee: '0xb0e21e8a',
  isSealed: '0x631f9852', owner: '0x8da5cb5b', cpuAt: '0x4bc7cbbd',
  transistors: '0x6fbd1719', minted: '0x4f02c420', mintPrice: '0x6817c76c',
  creator: '0x02d05d3f', feeBps: '0x24a9d853', nextListingId: '0xaaccf1ec',
  supplyCap: '0x8f770ad0', name: '0x06fdde03', symbol: '0x95d89b41',
  receiptsOf: '0xc3f96100', receipts: '0x0f7ee1ec', receiptCount: '0x7f038f3c',
  anchorReceipt: '0x7844a8d8'
};
// Deployed 3 Dec 2026 on X Layer testnet (1952) via scripts/deploy.mjs.
const RECEIPTS_CONTRACT = '0x124aA50467e0a8A75556Fb0bAC52661cbF0fA1D1';
const RECEIPTS_CHAIN = 1952; // X Layer testnet
const EXPLORER = 'https://web3.okx.com/explorer/x-layer-testnet';

let rpcId = 0;
async function rpcOn(urls, method, params) {
  let lastErr;
  for (const url of urls) {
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
const rpc = (method, params) => rpcOn(RPCS, method, params);
const trpc = (method, params) => rpcOn(TESTNET_RPCS, method, params);
const call = (to, data, block) => rpc('eth_call', [{ to, data }, block || 'latest']);
const tcall = (to, data) => trpc('eth_call', [{ to, data }, 'latest']);
const toBig = h => BigInt(h);
const toAddr = h => '0x' + h.slice(-40);
const word = (h, i) => '0x' + h.slice(2 + i * 64, 2 + (i + 1) * 64);
const okb = wei => (Number(BigInt(wei)) / 1e18).toLocaleString('en-US', { maximumFractionDigits: 12 }) + ' OKB';
const short = a => a.slice(0, 8) + '…' + a.slice(-4);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const VERDICTS = ['Unknown', 'OK — standard checks pass', 'Caution — read notes', 'Avoid'];

function decodeString(h) {
  try {
    const len = Number(toBig(word(h, 1)));
    const bytes = [];
    for (let i = 0; i < len; i++) bytes.push(parseInt(h.slice(2 + 128 + i * 2, 4 + 128 + i * 2), 16));
    return new TextDecoder().decode(new Uint8Array(bytes));
  } catch { return ''; }
}
async function tryCall(to, data, block) { try { return await call(to, data, block); } catch { return null; } }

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

// Binary-search the block where the processor contract first has code.
async function creationBlock(addr, latestHex) {
  let lo = 0n, hi = toBig(latestHex);
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    const code = await rpc('eth_getCode', [addr, '0x' + mid.toString(16)]);
    if (code !== '0x') hi = mid; else lo = mid + 1n;
  }
  return lo;
}

async function fetchPassport(idx, block) {
  const arg = idx.toString(16).padStart(64, '0');
  const processor = toAddr(await call(FACTORY, SEL.cpuAt + arg, block));
  const token = toAddr(await call(processor, SEL.transistors, block));
  const [minted, mintPrice, creator, cap, name, symbol, impl] = await Promise.all([
    call(token, SEL.minted, block), call(token, SEL.mintPrice, block), call(token, SEL.creator, block),
    tryCall(token, SEL.supplyCap, block), tryCall(processor, SEL.name, block),
    tryCall(processor, SEL.symbol, block), rpc('eth_getStorageAt', [processor, IMPL_SLOT, block])
  ]);
  const p = {
    cpuIndex: idx.toString(), processor, transistorToken: token,
    name: name ? decodeString(name) : '', symbol: symbol ? decodeString(symbol) : '',
    minted: toBig(minted), mintPrice: toBig(mintPrice), creator: toAddr(creator),
    supplyCap: cap ? toBig(cap) : null,
    implementation: toAddr(impl) === '0x0000000000000000000000000000000000000000' ? null : toAddr(impl)
  };
  const cb = await creationBlock(processor, block);
  const blk = await rpc('eth_getBlockByNumber', ['0x' + cb.toString(16), false]);
  p.createdBlock = cb; p.createdAt = blk ? Number(toBig(blk.timestamp)) : null;
  return p;
}

function verdictFor(p) {
  const notes = [];
  if (p.mintPrice === 0n) notes.push(['warn', 'Mint price is 0 — minting may be free or not yet configured; confirm before relying on resale value.']);
  if (p.minted === 0n) notes.push(['warn', 'No transistors minted yet — this processor is unproven.']);
  if (p.supplyCap && p.supplyCap > 0n) {
    const pct = Number(p.minted * 10000n / p.supplyCap) / 100;
    if (pct >= 90) notes.push(['warn', `Supply nearly exhausted: ${pct}% of the ${p.supplyCap.toLocaleString('en-US')} cap is minted.`]);
    else notes.push(['ok', `Minted ${pct}% of the ${p.supplyCap.toLocaleString('en-US')} supply cap.`]);
  }
  if (p.createdAt) {
    const days = (Date.now() / 1000 - p.createdAt) / 86400;
    const when = new Date(p.createdAt * 1000).toISOString().slice(0, 10);
    if (days < 1) notes.push(['warn', `Processor deployed today (${when}, block ${p.createdBlock.toLocaleString('en-US')}) — brand new, treat with extra care.`]);
    else if (days < 7) notes.push(['warn', `Processor is ${days.toFixed(1)} days old (deployed ${when}) — still new.`]);
    else notes.push(['ok', `Processor deployed ${when} (${Math.floor(days)} days ago).`]);
  }
  if (p.implementation) notes.push(['warn', `Processor is a proxy (implementation ${short(p.implementation)}) — logic can be upgraded by its owner.`]);
  notes.push(['warn', 'Factory and market are not sealed: the owner can still change fees/implementation. Re-check before large purchases.']);
  notes.push(['ok', 'Processor and transistor token resolved live from the official TapeOut factory registry.']);
  const verdict = notes.some(([c]) => c === 'warn') ? 2 : 1;
  return { verdict, notes };
}

async function runCheck() {
  const idx = BigInt($('cpu-index').value || '0');
  const out = $('passport');
  out.innerHTML = '<p>Reading chain…</p>';
  try {
    const block = await rpc('eth_blockNumber', []);
    const p = await fetchPassport(idx, block);
    const { verdict, notes } = verdictFor(p);
    const snap = {
      app: 'TapeCheck/v1', chainId: 196, blockNumber: toBig(block).toString(),
      cpuIndex: p.cpuIndex, processor: p.processor, transistorToken: p.transistorToken,
      name: p.name, symbol: p.symbol,
      minted: p.minted.toString(), mintPriceWei: p.mintPrice.toString(),
      supplyCap: p.supplyCap ? p.supplyCap.toString() : null,
      creator: p.creator, createdBlock: p.createdBlock.toString(),
      protocolFeeWei: state.protocolFee?.toString(),
      marketFeeBps: state.marketFeeBps, checkedAt: new Date().toISOString(), verdict
    };
    state.snapshot = snap;
    const ageTxt = p.createdAt ? new Date(p.createdAt * 1000).toISOString().slice(0, 10) + ' · block ' + p.createdBlock.toLocaleString('en-US') : 'unknown';
    out.innerHTML = `<table>
      <tr><th>Name</th><td>${esc(p.name || '—')} ${p.symbol ? '(' + esc(p.symbol) + ')' : ''}</td></tr>
      <tr><th>Processor</th><td><code>${esc(p.processor)}</code></td></tr>
      <tr><th>Transistor token</th><td><code>${esc(p.transistorToken)}</code></td></tr>
      <tr><th>Creator</th><td><code>${esc(p.creator)}</code></td></tr>
      <tr><th>Deployed</th><td>${esc(ageTxt)}</td></tr>
      <tr><th>Minted supply</th><td>${p.minted.toLocaleString('en-US')}${p.supplyCap ? ' / ' + p.supplyCap.toLocaleString('en-US') + ' cap' : ''}</td></tr>
      <tr><th>Mint price</th><td>${okb(p.mintPrice)}</td></tr>
      <tr><th>Proxy implementation</th><td>${p.implementation ? '<code>' + esc(p.implementation) + '</code>' : 'Not a proxy (no EIP-1967 slot)'}</td></tr>
      <tr><th>Verdict</th><td class="${verdict === 1 ? 'ok' : 'warn'}">${esc(VERDICTS[verdict])}</td></tr>
      </table>` + notes.map(([c, t]) => `<p class="${c}">• ${esc(t)}</p>`).join('') +
      `<p><button id="share-btn" type="button">Copy share link</button> <span id="share-status"></span></p>`;
    $('share-btn').addEventListener('click', async () => {
      const url = location.origin + location.pathname + '?cpu=' + p.cpuIndex;
      try { await navigator.clipboard.writeText(url); $('share-status').textContent = 'Copied: ' + url; }
      catch { $('share-status').textContent = url; }
    });
    history.replaceState(null, '', '?cpu=' + p.cpuIndex);
    $('quote-card').hidden = false; $('receipt-card').hidden = false;
    renderQuote();
    const canonical = JSON.stringify(snap, Object.keys(snap).sort());
    const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    const hash = '0x' + [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, '0')).join('');
    state.snapshotHash = hash;
    $('snap-hash').textContent = hash;
    $('snap-json').textContent = JSON.stringify(snap, null, 2);
    loadHistory(p.processor);
  } catch (e) {
    out.innerHTML = `<p class="bad">Check failed: ${esc(e.message)}</p>`;
  }
}

function renderQuote() {
  const s = state.snapshot; if (!s) return;
  const n = BigInt($('mint-n').value || '1');
  const price = BigInt(s.mintPriceWei), fee = BigInt(s.protocolFeeWei || '0');
  const total = n * price + fee;
  const cap = s.supplyCap ? BigInt(s.supplyCap) : null;
  const left = cap !== null ? cap - BigInt(s.minted) : null;
  $('quote').innerHTML = `<table>
    <tr><th>Transistors</th><td>${n.toLocaleString('en-US')} × ${okb(price)}</td></tr>
    <tr><th>Protocol fee</th><td>${okb(fee)}</td></tr>
    <tr><th>Total to mint (excl. gas)</th><td><b>${okb(total)}</b></td></tr>
    ${left !== null ? `<tr><th>Supply left under cap</th><td>${left.toLocaleString('en-US')}${n > left ? ' — <span class="warn">requested amount exceeds remaining supply</span>' : ''}</td></tr>` : ''}
    <tr><th>Resale market fee</th><td>${(s.marketFeeBps / 100)}% of sale price</td></tr></table>`;
}

async function runCompare() {
  const a = BigInt($('cmp-a').value || '0'), b = BigInt($('cmp-b').value || '1');
  const out = $('compare-out');
  out.innerHTML = '<p>Reading chain…</p>';
  try {
    const block = await rpc('eth_blockNumber', []);
    const [pa, pb] = await Promise.all([fetchPassport(a, block), fetchPassport(b, block)]);
    const va = verdictFor(pa), vb = verdictFor(pb);
    const row = (label, x, y) => {
      const diff = String(x) !== String(y);
      return `<tr><th>${esc(label)}</th><td class="${diff ? 'diff' : ''}">${esc(x)}</td><td class="${diff ? 'diff' : ''}">${esc(y)}</td></tr>`;
    };
    const age = p => p.createdAt ? new Date(p.createdAt * 1000).toISOString().slice(0, 10) : 'unknown';
    const mintedTxt = p => p.minted.toLocaleString('en-US') + (p.supplyCap ? ' / ' + p.supplyCap.toLocaleString('en-US') : '');
    out.innerHTML = `<table>
      <tr><th></th><th>CPU ${esc(pa.cpuIndex)}</th><th>CPU ${esc(pb.cpuIndex)}</th></tr>
      ${row('Name', pa.name || '—', pb.name || '—')}
      ${row('Processor', short(pa.processor), short(pb.processor))}
      ${row('Creator', short(pa.creator), short(pb.creator))}
      ${row('Same creator', pa.creator === pb.creator ? 'Yes — both' : '—', pa.creator === pb.creator ? 'Yes — both' : '—')}
      ${row('Deployed', age(pa), age(pb))}
      ${row('Minted / cap', mintedTxt(pa), mintedTxt(pb))}
      ${row('Mint price', okb(pa.mintPrice), okb(pb.mintPrice))}
      ${row('Proxy', pa.implementation ? 'Yes' : 'No', pb.implementation ? 'Yes' : 'No')}
      ${row('Verdict', VERDICTS[va.verdict], VERDICTS[vb.verdict])}
      </table>
      <p class="hint">Highlighted cells differ. Pinned to mainnet block ${toBig(block).toLocaleString('en-US')}. Run a full check on either CPU for its notes and receipt.</p>`;
  } catch (e) {
    out.innerHTML = `<p class="bad">Compare failed: ${esc(e.message)}</p>`;
  }
}

async function loadHistory(processor) {
  const out = $('history-out');
  out.innerHTML = '<p>Reading testnet receipts…</p>';
  try {
    const idsHex = await tcall(RECEIPTS_CONTRACT, SEL.receiptsOf + processor.slice(2).padStart(64, '0'));
    const n = Number(toBig(word(idsHex, 1)));
    const ids = [];
    for (let i = 0; i < n; i++) ids.push(toBig(word(idsHex, 2 + i)));
    const count = toBig(await tcall(RECEIPTS_CONTRACT, SEL.receiptCount));
    let html = `<p>${count.toLocaleString('en-US')} receipt(s) anchored in total · ${n} for this processor.</p>`;
    if (!n) html += '<p class="hint">No receipts yet for this processor — anchor the check above to create the first one.</p>';
    else {
      const rows = [];
      for (const id of ids.slice(-10).reverse()) {
        const r = await tcall(RECEIPTS_CONTRACT, SEL.receipts + id.toString(16).padStart(64, '0'));
        const checker = toAddr(word(r, 0)), hash = word(r, 2);
        const blk = toBig(word(r, 3)), verdict = Number(toBig(word(r, 4))), ts = Number(toBig(word(r, 5)));
        rows.push(`<tr><td>#${id.toString()}</td><td>${esc(VERDICTS[verdict] || verdict)}</td><td>block ${blk.toLocaleString('en-US')}</td><td>${new Date(ts * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC</td><td><code>${esc(short(checker))}</code></td><td><code>${esc(short(hash))}</code></td></tr>`);
      }
      html += `<table><tr><th>ID</th><th>Verdict</th><th>Snapshot block</th><th>Anchored</th><th>Checker</th><th>Snapshot hash</th></tr>${rows.join('')}</table>`;
    }
    html += `<p class="hint">Receipts live in <a href="${EXPLORER}/address/${RECEIPTS_CONTRACT}" target="_blank" rel="noopener">TapeCheckReceipts on X Layer testnet</a>. Anyone can re-run the check at the snapshot block and compare hashes.</p>`;
    out.innerHTML = html;
  } catch (e) {
    out.innerHTML = `<p class="bad">History unavailable: ${esc(e.message)}</p>`;
  }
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
    const data = SEL.anchorReceipt + s.processor.slice(2).padStart(64, '0') +
      state.snapshotHash.slice(2) + BigInt(s.blockNumber).toString(16).padStart(64, '0') +
      s.verdict.toString(16).padStart(64, '0');
    const tx = await window.ethereum.request({ method: 'eth_sendTransaction', params: [{ from, to: RECEIPTS_CONTRACT, data }] });
    st.innerHTML = 'Receipt anchored: <a href="' + EXPLORER + '/tx/' + esc(tx) + '" target="_blank" rel="noopener">' + esc(short(tx)) + '</a> — history refreshes in a few seconds.';
    setTimeout(() => loadHistory(s.processor), 6000);
  } catch (e) { st.textContent = 'Anchor failed: ' + e.message; }
}

const params = new URLSearchParams(location.search);
if (params.get('cpu')) $('cpu-index').value = params.get('cpu');
$('check-btn').addEventListener('click', runCheck);
$('mint-n').addEventListener('input', renderQuote);
$('anchor-btn').addEventListener('click', anchor);
$('compare-btn').addEventListener('click', runCompare);
loadOverview().then(runCheck).catch(e => { $('netstat').textContent = 'RPC unavailable: ' + e.message; });
