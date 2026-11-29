/* CrowdTrust Sepolia frontend: read-only campaigns + MetaMask Donate.
 * Does not modify the original Hardhat frontend or use private keys.
 * Uses only EIP-1193 and Ethereum JSON-RPC, no external JS/CDN.
 */
(() => {
  'use strict';
  const CHAIN_HEX = '0xaa36a7'; // Sepolia = 11155111
  const CONTRACT = '0xCEbD911c0491000C288Cf8De8c5120560Cc800a3';
  const EXPLORER = 'https://sepolia.etherscan.io';
  const RPC = 'https://rpc.sepolia.ethpandaops.io'; // only for network addition
  const IDS = ['C001', 'C002', 'C004'];
  const SELECTOR_CAMPAIGNS = '1d39e509'; // campaigns(string)
  const SELECTOR_DONATE = 'b5aebc80';   // donate(string)
  const STATUSES = ['UNSCORED', 'NORMAL', 'KYC_REQUIRED', 'FROZEN'];
  const $ = (id) => document.getElementById(id);
  const connectButton = $('connectMetaMask');
  const donateButton = $('donateMetaMask');
  const donateForm = $('donateForm');
  let account = null;
  let busy = false;
  let refreshing = false;

  function provider() {
    const p = window.ethereum;
    return p && Array.isArray(p.providers) ? p.providers.find((item) => item.isMetaMask) || p : p;
  }
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function shortAddress(value) { return value ? `${value.slice(0, 7)}…${value.slice(-5)}` : ''; }
  function getError(error) {
    if (error && error.code === 4001) return 'Bạn đã hủy yêu cầu trong MetaMask.';
    return error?.shortMessage || error?.data?.message || error?.message || String(error);
  }
  function displayStatus(id, text, kind) {
    const node = $(id);
    node.textContent = text;
    node.className = 'state' + (kind === 'error' ? ' err' : kind === 'ok' ? ' ok' : '');
  }
  function setBusy(value) {
    busy = value;
    connectButton.disabled = value;
    donateButton.disabled = value || !account;
  }
  async function rpc(method, params = []) {
    const p = provider();
    if (!p || typeof p.request !== 'function') throw Error('Không tìm thấy MetaMask. Hãy mở website trong trình duyệt có tiện ích MetaMask.');
    return p.request({ method, params });
  }
  async function isSepolia() {
    return String(await rpc('eth_chainId')).toLowerCase() === CHAIN_HEX;
  }
  async function switchSepolia() {
    if (await isSepolia()) return;
    try {
      await rpc('wallet_switchEthereumChain', [{ chainId: CHAIN_HEX }]);
    } catch (error) {
      if (error.code !== 4902) throw error;
      await rpc('wallet_addEthereumChain', [{ chainId: CHAIN_HEX, chainName: 'Sepolia', nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }]);
      await rpc('wallet_switchEthereumChain', [{ chainId: CHAIN_HEX }]);
    }
    if (!(await isSepolia())) throw Error('MetaMask chưa chuyển sang Sepolia.');
  }
  async function checkContract() {
    if (!(await isSepolia())) throw Error('MetaMask đang ở mạng khác. Bấm Kết nối MetaMask để chuyển sang Sepolia.');
    const code = await rpc('eth_getCode', [CONTRACT, 'latest']);
    if (!code || code === '0x' || code === '0x0') throw Error('Không tìm thấy hợp đồng Sepolia tại địa chỉ cấu hình.');
    $('networkBadge').textContent = '● Sepolia · 11155111';
  }
  function word(v) { return BigInt(v).toString(16).padStart(64, '0'); }
  function encodeId(selector, id) {
    if (!/^C\d{3,}$/.test(id)) throw Error('Mã chiến dịch không hợp lệ.');
    const encoded = new TextEncoder().encode(id);
    const hex = [...encoded].map((n) => n.toString(16).padStart(2, '0')).join('');
    return '0x' + selector + word(32) + word(encoded.length) + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
  }
  // campaigns(string) returns 13 positional fields with 2 dynamic strings.
  // The first 13 words are the ABI head; dynamic string bytes are in the tail.
  function field(result, index) {
    if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(result) || result.length < 2 + 13 * 64) throw Error('Dữ liệu contract không khớp ABI của Crowdfunding.sol.');
    return BigInt('0x' + result.slice(2 + index * 64, 2 + (index + 1) * 64));
  }
  function formatEther(wei) {
    const value = BigInt(wei);
    const whole = value / (10n ** 18n);
    const frac = (value % (10n ** 18n)).toString().padStart(18, '0').replace(/0+$/, '').slice(0, 8);
    return whole.toString() + (frac ? '.' + frac : '');
  }
  function parseEther(raw) {
    const value = raw.trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,18})?$/.test(value)) throw Error('Nhập số SepETH hợp lệ, ví dụ 0,001.');
    const [whole, fraction = ''] = value.split('.');
    const amount = BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, '0') || '0');
    if (amount <= 0n || amount > 20_000_000_000_000_000n) throw Error('Demo chỉ cho phép mỗi lần Donate tối đa 0,02 SepETH.');
    return amount;
  }
  async function getCampaign(id) {
    const raw = await rpc('eth_call', [{ to: CONTRACT, data: encodeId(SELECTOR_CAMPAIGNS, id) }, 'latest']);
    const statusNum = Number(field(raw, 8));
    return {
      id, exists: field(raw, 12) === 1n, creator: '0x' + field(raw, 1).toString(16).padStart(40, '0'),
      goal: field(raw, 2), pledged: field(raw, 3), escrow: field(raw, 4), deadline: field(raw, 5),
      score: Number(field(raw, 6)), statusNum, status: STATUSES[statusNum] || 'UNKNOWN',
      isScored: field(raw, 9) === 1n, withdrawn: field(raw, 11) === 1n,
    };
  }
  function renderRows(campaigns) {
    const tbody = $('campaignRows');
    tbody.replaceChildren();
    for (const c of campaigns) {
      const tr = document.createElement('tr');
      const tdId = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = c.id;
      tdId.appendChild(strong);
      const tdRisk = document.createElement('td');
      tdRisk.textContent = c.isScored ? `${c.score}/100` : 'Chưa chấm';
      const tdStatus = document.createElement('td');
      const status = document.createElement('span');
      status.className = 'pill ' + (c.status === 'NORMAL' ? 'normal' : c.status === 'FROZEN' ? 'frozen' : c.status === 'KYC_REQUIRED' ? 'kyc' : 'unscored');
      status.textContent = c.status;
      tdStatus.appendChild(status);
      const tdEscrow = document.createElement('td');
      tdEscrow.textContent = formatEther(c.escrow);
      tr.append(tdId, tdRisk, tdStatus, tdEscrow);
      tbody.appendChild(tr);
    }
    $('stCampaigns').textContent = String(campaigns.filter((c) => c.exists).length);
    $('stFrozen').textContent = String(campaigns.filter((c) => c.status === 'FROZEN').length);
    const options = [...$('donateCampaignId').options];
    for (const opt of options) {
      const c = campaigns.find((item) => item.id === opt.value);
      opt.disabled = !c || !c.exists || c.status === 'FROZEN' || c.withdrawn;
      opt.textContent = c ? `${c.id} · ${c.status}${c.withdrawn ? ' · đã rút' : ''}` : opt.value;
    }
    if ($('donateCampaignId').selectedOptions[0]?.disabled) {
      const next = options.find((option) => !option.disabled);
      if (next) $('donateCampaignId').value = next.value;
    }
  }
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    $('refreshChain').disabled = true;
    try {
      await checkContract();
      const [campaigns, hexBlock] = await Promise.all([
        Promise.all(IDS.map(getCampaign)), rpc('eth_blockNumber')
      ]);
      if (campaigns.some((c) => !c.exists)) throw Error('Một hoặc nhiều chiến dịch chưa tồn tại trên Sepolia.');
      renderRows(campaigns);
      $('blockLabel').textContent = `Block #${Number(BigInt(hexBlock)).toLocaleString('vi-VN')}`;
      $('lastRefreshed').textContent = 'Đã đọc trực tiếp từ Sepolia lúc ' + new Date().toLocaleString('vi-VN');
      displayStatus('walletStatus', account ? `Sepolia OK · Ví ${shortAddress(account)} · Dữ liệu hợp đồng cập nhật thành công.` : 'Sepolia OK · Đã đọc được Smart Contract. Kết nối ví để Donate.', 'ok');
    } catch (error) {
      displayStatus('walletStatus', 'Chưa đọc được trạng thái Sepolia: ' + getError(error), 'error');
      $('networkBadge').textContent = 'Cần kết nối Sepolia';
    } finally {
      refreshing = false;
      $('refreshChain').disabled = false;
    }
  }
  async function connect() {
    if (busy) return;
    setBusy(true);
    try {
      const accounts = await rpc('eth_requestAccounts');
      if (!accounts || !accounts.length) throw Error('MetaMask chưa cấp quyền cho website.');
      await switchSepolia();
      account = accounts[0];
      await checkContract();
      connectButton.textContent = shortAddress(account);
      displayStatus('donateStatus', 'Đã kết nối ví Sepolia. Bạn có thể Donate C001 hoặc C002.', 'ok');
      await refresh();
    } catch (error) {
      account = null;
      connectButton.textContent = 'Kết nối MetaMask';
      displayStatus('walletStatus', 'Kết nối thất bại: ' + getError(error), 'error');
    } finally { setBusy(false); }
  }
  async function awaitReceipt(txHash) {
    for (let attempt = 0; attempt < 45; attempt++) {
      const receipt = await rpc('eth_getTransactionReceipt', [txHash]);
      if (receipt) return receipt;
      await pause(2000);
    }
    return null;
  }
  async function donate(event) {
    event.preventDefault();
    if (busy) return;
    if (!account) { displayStatus('donateStatus', 'Bấm Kết nối MetaMask trước khi Donate.', 'error'); return; }
    setBusy(true);
    let hash = null;
    try {
      await checkContract();
      const addresses = await rpc('eth_accounts');
      if (!addresses.length || addresses[0].toLowerCase() !== account.toLowerCase()) throw Error('Ví MetaMask đã thay đổi. Hãy kết nối lại.');
      const cid = $('donateCampaignId').value;
      if (!['C001', 'C002'].includes(cid)) throw Error('Chỉ Donate C001 hoặc C002 trên trang này.');
      const amount = parseEther($('amt').value);
      const campaign = await getCampaign(cid);
      if (!campaign.exists) throw Error(cid + ' chưa tồn tại trên Sepolia.');
      if (campaign.status === 'FROZEN') throw Error(cid + ' đã FROZEN, Smart Contract chặn Donate.');
      if (campaign.withdrawn) throw Error(cid + ' đã rút tiền, không thể Donate.');
      const latestBlock = await rpc('eth_getBlockByNumber', ['latest', false]);
      if (!latestBlock) throw Error('Không lấy được timestamp của block mới nhất.');
      if (campaign.deadline <= BigInt(latestBlock.timestamp)) throw Error(cid + ' đã hết hạn Donate.');
      displayStatus('donateStatus', `MetaMask đang yêu cầu xác nhận Donate ${formatEther(amount)} SepETH vào ${cid}…`);
      hash = await rpc('eth_sendTransaction', [{
        from: account, to: CONTRACT, value: '0x' + amount.toString(16),
        data: encodeId(SELECTOR_DONATE, cid)
      }]);
      if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw Error('MetaMask trả về transaction hash không hợp lệ.');
      $('latestTx').hidden = false;
      $('latestTxHash').textContent = hash;
      $('latestTxLink').href = `${EXPLORER}/tx/${hash}`;
      displayStatus('donateStatus', 'Đã gửi giao dịch. Chờ Sepolia xác nhận. Mở Etherscan để theo dõi: ' + hash);
      const receipt = await awaitReceipt(hash);
      if (!receipt) {
        displayStatus('donateStatus', 'Giao dịch đã gửi nhưng chưa có receipt. Kiểm tra trên Etherscan trước khi gửi lại.');
        return;
      }
      if (BigInt(receipt.status) !== 1n) throw Error('Giao dịch bị revert trên Sepolia. Xem Etherscan để biết thêm.');
      const after = await getCampaign(cid);
      displayStatus('donateStatus', `DONATE THÀNH CÔNG · ${cid} · Block #${Number(BigInt(receipt.blockNumber))} · Escrow: ${formatEther(after.escrow)} SepETH.`, 'ok');
      await refresh();
    } catch (error) {
      displayStatus('donateStatus', 'Donate chưa thành công: ' + getError(error) + (hash ? ' · Nếu đã có tx hash, kiểm tra Etherscan trước khi thử lại.' : ''), 'error');
    } finally { setBusy(false); }
  }
  function resetWallet() {
    account = null;
    connectButton.textContent = 'Kết nối MetaMask';
    donateButton.disabled = true;
    $('networkBadge').textContent = 'Chưa kết nối Sepolia';
    displayStatus('donateStatus', 'Ví/mạng đã thay đổi. Kết nối lại trước khi Donate.');
  }
  connectButton.addEventListener('click', connect);
  donateForm.addEventListener('submit', donate);
  $('refreshChain').addEventListener('click', refresh);
  $('copyContract').addEventListener('click', () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(CONTRACT).then(() => { $('copyContract').textContent = 'Đã sao chép'; }).catch(() => { $('copyContract').textContent = 'Không sao chép được'; });
    } else { $('copyContract').textContent = 'Hãy chọn và sao chép địa chỉ ở trên'; }
  });
  const p = provider();
  if (p && typeof p.on === 'function') {
    p.on('accountsChanged', () => { resetWallet(); refresh(); });
    p.on('chainChanged', () => { resetWallet(); refresh(); });
  }
  // Do not auto-prompt wallet permission. If already on Sepolia, read public
  // contract state through MetaMask provider without requiring an account.
  if (p) refresh();
  // Poll Sepolia chain state during the demo; does not send transactions.
  setInterval(() => { if (!busy && p) refresh(); }, 20000);
})();
