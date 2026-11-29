/* CrowdTrust - connect MetaMask and donate test ETH on existing Hardhat node.
 * Uses EIP-1193 only: no CDN and no private key in frontend.
 * ABI selectors (keccak256): campaigns(string)=1d39e509, donate(string)=b5aebc80.
 * For use on the Hardhat local network ONLY.
 */
(function () {
  'use strict';
  const NETWORK = '0x7a69'; // 31337
  const RPC = 'http://127.0.0.1:8545';
  const CONTRACT = '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0';
  const $ = (id) => document.getElementById(id);
  const btnConnect = $('connectMetaMask');
  const btnDonate = $('donateMetaMask');
  const networkBadge = $('networkBadge');
  const walletStatus = $('walletStatus');
  const donateStatus = $('donateStatus');
  let account = null;
  let busy = false;
  // Giữ cùng một provider MetaMask cho suốt phiên, không chọn lại giữa các request.
  const walletProvider = (() => {
    const p = window.ethereum;
    return p && Array.isArray(p.providers)
      ? (p.providers.find((x) => x.isMetaMask) || p)
      : p;
  })();
  const provider = () => walletProvider;

  function status(node, message, error) {
    if (!node) return;
    node.textContent = message;
    node.style.color = error ? '#B91C1C' : '#344054';
  }
  function brief(x) { return x.slice(0, 6) + '...' + x.slice(-4); }
  function errorText(e) {
    const message = (e && (e.shortMessage || e.message)) || String(e);
    if (e && (e.code === 4001 || e.code === 'ACTION_REJECTED'))
      return 'Bạn đã từ chối yêu cầu trong MetaMask. Không có ETH nào được gửi.';
    if ((e && e.code === 4100) || /not been authorized|unauthorized|not authorized/i.test(message))
      return 'MetaMask chưa cho phép gửi giao dịch từ ví đang chọn. Bấm Kết nối MetaMask để cấp lại quyền. Nếu vẫn lỗi, ngắt kết nối trang 127.0.0.1:5500 trong MetaMask rồi kết nối lại. Không tự gửi lại giao dịch.';
    return message;
  }
  function setBusy(value) {
    busy = value;
    if (btnConnect) btnConnect.disabled = value;
    if (btnDonate) btnDonate.disabled = value;
  }
  async function rpc(method, params) {
    const p = provider();
    if (!p) throw Error('Không tìm thấy MetaMask. Hãy cài tiện ích và tải lại trang.');
    return p.request({ method, params: params || [] });
  }
  async function checkNetwork() {
    const id = await rpc('eth_chainId');
    if (id.toLowerCase() !== NETWORK) {
      networkBadge.textContent = 'Sai mang - khong phai Hardhat';
      throw Error('Vi dang o mang ' + id + '. Hay chuyen sang Hardhat local (31337).');
    }
    const code = await rpc('eth_getCode', [CONTRACT, 'latest']);
    if (!code || code === '0x' || code === '0x0') {
      networkBadge.textContent = 'Hardhat - contract khong tim thay';
      throw Error('Không tìm thấy contract trên Hardhat. KHÔNG deploy lại; kiểm tra node và deployment.json.');
    }
    networkBadge.textContent = 'Hardhat Local | 31337';
  }
  async function selectNetwork() {
    let id = await rpc('eth_chainId');
    if (id.toLowerCase() === NETWORK) return;
    try {
      await rpc('wallet_switchEthereumChain', [{ chainId: NETWORK }]);
    } catch (e) {
      if (e.code !== 4902) throw e;
      await rpc('wallet_addEthereumChain', [{ chainId: NETWORK, chainName: 'Hardhat Local 31337',
        rpcUrls: [RPC], nativeCurrency: { name: 'Test ETH', symbol: 'ETH', decimals: 18 } }]);
      await rpc('wallet_switchEthereumChain', [{ chainId: NETWORK }]);
    }
  }
  async function connect() {
    if (busy) return;
    setBusy(true);
    try {
      // Xin quyền trong chính lần bấm nút và kiểm tra tài khoản SAU khi đổi mạng.
      const approved = await rpc('eth_requestAccounts');
      if (!approved || !approved.length) throw Error('Ví chưa cho phép kết nối.');
      await selectNetwork();
      await checkNetwork();
      const active = await rpc('eth_accounts');
      if (!active || !active.length)
        throw Error('MetaMask chưa cấp quyền tài khoản trên mạng này. Hãy kết nối lại.');
      account = active[0];
      btnConnect.textContent = brief(account);
      status(walletStatus, 'Đã kết nối ' + brief(account) + ' - Hardhat local. Chỉ dùng ETH test.', false);
    } catch (e) {
      account = null;
      btnConnect.textContent = 'Kết nối MetaMask';
      status(walletStatus, 'Chưa kết nối: ' + errorText(e), true);
    } finally { setBusy(false); }
  }
  function bytesOf(str) { return Array.from(new TextEncoder().encode(str)); }
  function word(value) { return BigInt(value).toString(16).padStart(64, '0'); }
  function calldataFor(selector, id) {
    const bytes = bytesOf(id);
    if (!bytes.length || bytes.length > 96) throw Error('Ma chien dich khong hop le.');
    const hex = bytes.map((n) => n.toString(16).padStart(2, '0')).join('');
    return '0x' + selector + word(32) + word(bytes.length) + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
  }
  function field(result, i) {
    if (typeof result !== 'string' || !result.startsWith('0x') || result.length < 2 + 14 * 64)
      throw Error('Contract tra ve du lieu khong dung ABI. Kiem tra dia chi va contract.');
    return BigInt('0x' + result.slice(2 + i * 64, 2 + (i + 1) * 64));
  }
  function parseTestEther(input) {
    const s = input.trim().replace(',', '.');
    if (!/^\d+(\.\d{1,18})?$/.test(s)) throw Error('Nhập số ETH hợp lệ, ví dụ 0,01.');
    const [a, b = ''] = s.split('.');
    const wei = BigInt(a) * (10n ** 18n) + BigInt((b || '').padEnd(18, '0'));
    if (wei <= 0n || wei > 100000000000000000n) throw Error('Demo chi nhan tu 0,000000000000000001 den 0,1 ETH test.');
    return wei;
  }
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function receiptOf(txHash) {
    for (let k = 0; k < 40; k++) {
      const result = await rpc('eth_getTransactionReceipt', [txHash]);
      if (result) return result;
      await pause(1000);
    }
    throw Error('Chua co receipt sau 40 giay. Ma giao dich: ' + txHash);
  }
  async function donate() {
    if (busy) return;
    setBusy(true);
    let phase = 'xin quyền tài khoản';
    try {
      // QUAN TRỌNG: gọi eth_requestAccounts ngay trong click Donate.
      // Chỉ kiểm tra eth_accounts trước đó có thể dùng quyền cũ/hết hiệu lực.
      const approved = await rpc('eth_requestAccounts');
      if (!approved || !approved[0]) throw Error('Bạn chưa cấp quyền cho tài khoản MetaMask.');
      const selectedAccount = approved[0];
      phase = 'kiểm tra mạng và hợp đồng';
      await checkNetwork();
      const accounts = await rpc('eth_accounts');
      if (!accounts || !accounts[0] || accounts[0].toLowerCase() !== selectedAccount.toLowerCase())
        throw Error('Ví MetaMask đang đổi tài khoản. Hãy bấm Kết nối MetaMask lại.');
      account = selectedAccount;
      if (btnConnect) btnConnect.textContent = brief(account);
      status(walletStatus, 'Đã kết nối ' + brief(account) + ' - Hardhat local. Chỉ dùng ETH test.', false);
      const id = $('donateCampaignId').value.trim().toUpperCase();
      if (!/^C\d{3,}$/.test(id)) throw Error('Mã chiến dịch phải có dạng C001.');
      const wei = parseTestEther($('amt').value);
      const before = await rpc('eth_call', [{ to: CONTRACT, data: calldataFor('1d39e509', id) }, 'latest']);
      if (field(before, 12) !== 1n) throw Error(id + ' chưa có trên blockchain. Cần đăng ký trước khi Donate.');
      if (field(before, 8) === 3n) throw Error(id + ' đã FROZEN: Contract không cho Donate.');
      if (field(before, 11) === 1n) throw Error(id + ' đã rút tiền: không cho Donate.');
      const block = await rpc('eth_getBlockByNumber', ['latest', false]);
      if (field(before, 5) <= BigInt(block.timestamp)) throw Error(id + ' đã hết hạn Donate.');
      phase = 'gửi Donate qua MetaMask';
      status(donateStatus, 'MetaMask đang xin xác nhận chuyển ETH test cho ' + id + '...', false);
      // Lấy account được MetaMask vừa cho phép trong chính lần click này.
      // Tuyệt đối không tự thử gửi lại nếu MetaMask trả lỗi.
      const hash = await rpc('eth_sendTransaction', [{
        from: selectedAccount, to: CONTRACT, value: '0x' + wei.toString(16),
        data: calldataFor('b5aebc80', id),
      }]);
      phase = 'chờ xác nhận giao dịch';
      status(donateStatus, 'Đã gửi giao dịch ' + hash + '. Đang chờ Hardhat xác nhận...', false);
      const receipt = await receiptOf(hash);
      if (BigInt(receipt.status) !== 1n) throw Error('Giao dich that bai (reverted): ' + hash);
      const after = await rpc('eth_call', [{ to: CONTRACT, data: calldataFor('1d39e509', id) }, 'latest']);
      const escrow = Number(field(after, 4)) / 1e18;
      status(donateStatus, 'DONATE THÀNH CÔNG tren Hardhat local: ' + id +
        ' | Block #' + Number(BigInt(receipt.blockNumber)) + ' | Escrow: ' + escrow.toLocaleString('vi-VN') +
        ' ETH test | Tx: ' + hash, false);
    } catch (e) {
      console.error('[CrowdTrust Donate]', phase, e);
      status(donateStatus, 'Donate chưa xác nhận (' + phase + '): ' + errorText(e), true);
    } finally { setBusy(false); }
  }
  if (btnConnect) btnConnect.addEventListener('click', connect);
  if (btnDonate) btnDonate.addEventListener('click', donate);
  const p = provider();
  if (p && typeof p.on === 'function') {
    p.on('accountsChanged', () => {
      account = null;
      if (btnConnect) btnConnect.textContent = 'Kết nối MetaMask';
      status(walletStatus, 'Tài khoản ví đã thay đổi. Bấm kết nối lại.', true);
    });
    p.on('chainChanged', () => {
      account = null;
      if (btnConnect) btnConnect.textContent = 'Kết nối MetaMask';
      if (networkBadge) networkBadge.textContent = 'Mang da thay doi - can kiem tra';
      status(walletStatus, 'Mạng ví đã thay đổi. Bấm kết nối lại.', true);
    });
  }
})();
