/* ==========================================================
   chain.js – Lớp kết nối Smart Contract Crowdfunding.sol và ví MetaMask (ethers v6)
   Cần nạp trước: ethers (UMD). Cấu hình đọc từ thư mục artifacts_export/:
     artifacts_export/Crowdfunding.abi.json   (chép từ artifacts_export/)
     artifacts_export/deployment.json         (chép lại sau MỖI lần deploy lại Hardhat)
   Đọc dữ liệu: JsonRpcProvider tới rpcUrl (không cần ví).
   Ghi dữ liệu: MetaMask (BrowserProvider). Trạng thái KYC/khóa luôn đọc từ contract (campaigns(id).status).
   ========================================================== */
(function (global) {
  "use strict";

  const BASE = "artifacts_export/";
  const STATUS = ["UNSCORED", "NORMAL", "KYC_REQUIRED", "FROZEN"];
  const EVENT_NAMES = ["CampaignCreated", "Donated", "RiskScoreUpdated", "KYCRequired", "KYCVerified", "ScamAlert", "Withdrawn", "Refunded"];
  const POLL_MS = 1500;
  const config = {};

  const REVERTS = [
    ["Campaign not found", "Không tìm thấy chiến dịch này trên chuỗi."],
    ["Donation must be positive", "Số tiền đóng góp phải lớn hơn 0."],
    ["Campaign ended", "Chiến dịch đã hết hạn nhận đóng góp."],
    ["Already withdrawn", "Chiến dịch này đã rút tiền."],
    ["Campaign frozen due to high risk", "Chiến dịch đã bị khóa do rủi ro cao (điểm > 80)."],
    ["Frozen campaign cannot be rescored", "Chiến dịch đã bị khóa nên không thể chấm lại."],
    ["Only creator", "Chỉ ví tạo chiến dịch mới được rút tiền."],
    ["Cannot withdraw before deadline", "Chưa đến hạn chót nên chưa thể rút tiền."],
    ["Campaign not scored by oracle yet", "Oracle chưa chấm điểm chiến dịch này."],
    ["Goal not reached", "Chiến dịch chưa đạt mục tiêu gọi vốn."],
    ["No funds in escrow", "Quỹ ký quỹ không còn tiền."],
    ["Refund unavailable", "Chưa đủ điều kiện hoàn tiền (chỉ khi chiến dịch bị khóa, hoặc hết hạn mà không đạt mục tiêu)."],
    ["No contribution", "Ví này chưa đóng góp cho chiến dịch."],
    ["Only owner", "Chỉ chủ hợp đồng (owner) mới thực hiện được thao tác này."],
    ["Only oracle", "Chỉ ví Oracle mới được ghi điểm."],
    ["KYC not required", "Chiến dịch không ở trạng thái yêu cầu KYC."],
    ["KYC already verified", "Chiến dịch đã được xác minh KYC."],
    ["Score exceeds 100", "Điểm không được lớn hơn 100."],
    ["Campaign already exists", "Mã chiến dịch đã tồn tại."],
    ["ETH transfer failed", "Chuyển ETH thất bại."],
  ];

  const S = { dep: null, abi: null, read: null, provider: null, browser: null, signer: null, account: null,
              phase: "loading", message: "", wrongNetwork: false, lastBlock: null, bound: false };
  const stateListeners = [];
  const eventListeners = [];
  let pollTimer = null;
  const blockTimes = {};

  const eth = (wei) => Number(global.ethers.formatEther(wei));
  const short = (a) => (a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-4) : a || "");

  function snapshot() {
    return { phase: S.phase, message: S.message, account: S.account, wrongNetwork: S.wrongNetwork,
             chainId: S.dep ? S.dep.chainId : null, address: S.dep ? S.dep.contractAddress : null,
             owner: S.dep ? S.dep.owner : null, oracle: S.dep ? S.dep.oracle : null,
             hasWallet: !!global.ethereum };
  }
  function emitState() { const s = snapshot(); stateListeners.slice().forEach((f) => { try { f(s); } catch (e) { console.error(e); } }); }
  function setPhase(phase, message) { S.phase = phase; S.message = message || ""; emitState(); }

  async function fetchJson(name) {
    const r = await fetch(BASE + name + "?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("Không đọc được " + BASE + name);
    return r.json();
  }

  /* ---------- khởi tạo ---------- */
  let initPromise = null;
  function init(force) {
    if (!initPromise || force || S.phase === "no-node" || S.phase === "no-contract" || S.phase === "no-config") {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      S.read = null; S.signer = null;
      Object.keys(blockTimes).forEach((k) => delete blockTimes[k]);
      setPhase("loading", "");
      initPromise = doInit().catch((e) => { setPhase("no-node", explain(e)); return snapshot(); });
    }
    return initPromise;
  }
  async function doInit() {
    if (!global.ethers) { setPhase("no-config", "Chưa nạp thư viện ethers."); return snapshot(); }
    try {
      const [dep, abi] = await Promise.all([fetchJson("deployment.json"), fetchJson("Crowdfunding.abi.json")]);
      S.dep = dep; S.abi = abi;
    } catch (e) {
      setPhase("no-config", "Chưa có artifacts_export/deployment.json hoặc artifacts_export/Crowdfunding.abi.json (chép từ artifacts_export/).");
      return snapshot();
    }
    try {
      S.provider = new global.ethers.JsonRpcProvider(S.dep.rpcUrl, S.dep.chainId, { staticNetwork: global.ethers.Network.from(S.dep.chainId) });
      S.provider.pollingInterval = POLL_MS;
      const actual = await S.provider.send("eth_chainId", []);
      if (Number(actual) !== Number(S.dep.chainId)) throw new Error("Chain ID mismatch");
      S.lastBlock = await S.provider.getBlockNumber();
    } catch (e) {
      setPhase("no-node", "Không kết nối được node Hardhat tại " + S.dep.rpcUrl + ". Hãy chạy: npx hardhat node");
      return snapshot();
    }
    const code = await S.provider.getCode(S.dep.contractAddress);
    if (!code || code === "0x") {
      setPhase("no-contract", "Không có hợp đồng tại " + short(S.dep.contractAddress) + ". Hardhat vừa khởi động lại: deploy lại rồi chép deployment.json mới vào artifacts_export/.");
      return snapshot();
    }
    S.read = new global.ethers.Contract(S.dep.contractAddress, S.abi, S.provider);
    await autoConnect();
    startPolling();
    setPhase("ready", "");
    return snapshot();
  }

  /* ---------- theo dõi block và sự kiện ---------- */
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(poll, POLL_MS);
  }
  let polling = false;
  async function poll() {
    if (polling || S.phase !== "ready") return;
    polling = true;
    try {
      const n = await S.provider.getBlockNumber();
      if (n < S.lastBlock) { // node đã khởi động lại
        setPhase("no-contract", "Hardhat đã khởi động lại (số block giảm). Deploy lại và chép deployment.json mới vào artifacts_export/, rồi tải lại trang.");
      } else if (n > S.lastBlock) {
        const events = await fetchEvents(S.lastBlock + 1, n);
        S.lastBlock = n;
        events.forEach((ev) => eventListeners.slice().forEach((f) => { try { f(ev); } catch (e) { console.error(e); } }));
      }
    } catch (e) { /* node tạm thời không trả lời */ }
    polling = false;
  }
  async function blockTime(n) {
    if (blockTimes[n]) return blockTimes[n];
    const b = await S.provider.getBlock(n);
    blockTimes[n] = b ? b.timestamp : 0;
    return blockTimes[n];
  }
  async function fetchEvents(from, to) {
    const lists = await Promise.all(EVENT_NAMES.map((name) => S.read.queryFilter(name, from, to)));
    const raw = [].concat.apply([], lists);
    raw.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);
    const out = [];
    for (const l of raw) {
      const args = {};
      l.fragment.inputs.forEach((inp, i) => { args[inp.name] = l.args[i]; });
      out.push({ name: l.fragment.name, args: args, campaignId: args.campaignId || null, blockNumber: l.blockNumber, txHash: l.transactionHash, time: await blockTime(l.blockNumber) });
    }
    return out;
  }

  /* ---------- đọc dữ liệu ---------- */
  function need() { if (!S.read || S.phase !== "ready") throw new Error(S.message || "Chưa kết nối được hợp đồng."); }
  function normalize(c) {
    if (!c.exists) return null;
    return {
      id: c.campaignId, creator: c.creator,
      goalWei: c.goalWei, pledgedWei: c.pledgedWei, escrowWei: c.escrowBalance,
      goal: eth(c.goalWei), pledged: eth(c.pledgedWei), escrow: eth(c.escrowBalance),
      deadline: Number(c.deadline), riskScore: Number(c.riskScore), riskLevel: c.riskLevel,
      status: STATUS[Number(c.status)], isScored: c.isScored, kycVerified: c.kycVerified, withdrawn: c.withdrawn,
      lastUpdatedAt: Number(c.lastUpdatedAt),
    };
  }
  async function getCampaign(id) { need(); return normalize(await S.read.campaigns(id)); }
  async function listIds() {
    need();
    const set = new Set((S.dep && S.dep.seededCampaignIds) || []);
    try {
      const logs = await S.read.queryFilter("CampaignCreated", 0, "latest");
      logs.forEach((l) => set.add(l.args[0]));
    } catch (e) { /* dùng danh sách seed */ }
    return Array.from(set);
  }
  async function getAll() {
    const ids = await listIds();
    const rows = await Promise.all(ids.map((id) => getCampaign(id)));
    const map = {};
    rows.forEach((r) => { if (r) map[r.id] = r; });
    return map;
  }
  async function getEvents(opts) {
    need();
    const o = opts || {};
    let list = await fetchEvents(0, "latest");
    if (o.campaignId) list = list.filter((e) => e.campaignId === o.campaignId);
    if (o.names) list = list.filter((e) => o.names.indexOf(e.name) >= 0);
    list.reverse();
    return o.limit ? list.slice(0, o.limit) : list;
  }
  async function contributionOf(id, account) { need(); return eth(await S.read.contributions(id, account)); }
  async function latestBlock() { need(); return S.provider.getBlockNumber(); }
  async function now() { need(); const b = await S.provider.getBlock("latest"); return b ? b.timestamp : Math.floor(Date.now() / 1000); }
  async function thresholds() { need(); return { kyc: Number(await S.read.KYC_THRESHOLD()), freeze: Number(await S.read.FREEZE_THRESHOLD()) }; }

  /* ---------- ví MetaMask ---------- */
  const hex = (n) => "0x" + Number(n).toString(16);
  async function autoConnect() {
    if (!global.ethereum) return;
    try {
      const accs = await global.ethereum.request({ method: "eth_accounts" });
      if (accs && accs.length) await bindWallet(accs[0], false);
    } catch (e) { /* bỏ qua */ }
    bindWalletEvents();
  }
  async function chainOk() {
    const cur = await global.ethereum.request({ method: "eth_chainId" });
    return parseInt(cur, 16) === Number(S.dep.chainId);
  }
  async function bindWallet(account, switchNet) {
    if (switchNet) await ensureNetwork();
    S.wrongNetwork = !(await chainOk());
    S.account = global.ethers.getAddress(account);
    if (!S.wrongNetwork) {
      S.browser = new global.ethers.BrowserProvider(global.ethereum);
      S.signer = await S.browser.getSigner(S.account);
    } else { S.browser = null; S.signer = null; }
    emitState();
  }
  function bindWalletEvents() {
    if (S.bound || !global.ethereum || !global.ethereum.on) return;
    S.bound = true;
    global.ethereum.on("accountsChanged", async (accs) => {
      if (!accs || !accs.length) { S.account = null; S.signer = null; S.browser = null; emitState(); return; }
      try { await bindWallet(accs[0], false); } catch (e) { console.error(e); }
    });
    global.ethereum.on("chainChanged", async () => {
      try { if (S.account) await bindWallet(S.account, false); else { S.wrongNetwork = !(await chainOk()); emitState(); } } catch (e) { console.error(e); }
    });
  }
  async function ensureNetwork() {
    if (await chainOk()) return;
    const want = hex(S.dep.chainId);
    try {
      await global.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: want }] });
    } catch (e) {
      if (e && (e.code === 4902 || /unrecognized chain|not been added/i.test(e.message || ""))) {
        await global.ethereum.request({ method: "wallet_addEthereumChain", params: [{
          chainId: want, chainName: "Hardhat Local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: [S.dep.rpcUrl],
        }] });
      } else { throw e; }
    }
  }
  async function connect() {
    await init();
    if (S.phase !== "ready") throw new Error(S.message);
    if (!global.ethereum) { const e = new Error("Trình duyệt chưa có MetaMask. Hãy cài tiện ích MetaMask."); e.code = "NO_WALLET"; throw e; }
    const accs = await global.ethereum.request({ method: "eth_requestAccounts" });
    bindWalletEvents();
    await bindWallet(accs[0], true);
    return S.account;
  }
  async function wallet() {
    if (!S.signer) await connect();
    if (S.wrongNetwork) { await ensureNetwork(); await bindWallet(S.account, false); }
    if (!S.signer) throw new Error("Ví chưa sẵn sàng. Kiểm tra MetaMask đang ở mạng Hardhat Local.");
    return S.signer;
  }

  /* ---------- gửi giao dịch ---------- */
  function reasonOf(e) {
    const text = [e && e.reason, e && e.shortMessage, e && e.message, e && e.info && e.info.error && e.info.error.message,
                  e && e.error && e.error.message, e && e.data && e.data.message].filter(Boolean).join(" | ");
    for (const [key, vi] of REVERTS) if (text.indexOf(key) >= 0) return vi;
    return text;
  }
  function explain(e) {
    if (!e) return "Lỗi không xác định.";
    if (e.code === 4001 || e.code === "ACTION_REJECTED" || /user rejected|denied transaction/i.test(e.message || "")) return "Bạn đã từ chối giao dịch trong MetaMask.";
    const r = reasonOf(e);
    for (const [, vi] of REVERTS) if (r === vi) return vi;
    if (/nonce/i.test(r)) return "MetaMask còn nhớ trạng thái cũ sau khi Hardhat khởi động lại. Vào MetaMask > Settings > Advanced > Clear activity tab data rồi thử lại.";
    if (/insufficient funds/i.test(r)) return "Ví không đủ ETH để thực hiện giao dịch.";
    if (/network|connect|fetch|ECONNREFUSED/i.test(r)) return "Không kết nối được node Hardhat. Kiểm tra node đang chạy.";
    return r || (e.message || String(e));
  }
  async function send(fn, args, value, onStage) {
    await init();
    if (S.phase !== "ready") throw new Error(S.message);
    const signer = await wallet();
    const c = new global.ethers.Contract(S.dep.contractAddress, S.abi, signer);
    try {
      if (onStage) onStage("wallet");
      const tx = await c[fn].apply(c, value != null ? args.concat([{ value: value }]) : args);
      if (onStage) onStage("pending", tx.hash);
      const rc = await tx.wait();
      if (!rc || rc.status !== 1) throw new Error("Giao dịch chưa thành công");
      if (onStage) onStage("confirmed", tx.hash);
      return { hash: tx.hash, receipt: rc };
    } catch (e) {
      const err = new Error(explain(e)); err.cause = e; throw err;
    }
  }
  const donate = (id, amountEth, cb) => send("donate", [id], global.ethers.parseEther(String(amountEth)), cb);
  const withdraw = (id, cb) => send("withdraw", [id], null, cb);
  const refund = (id, cb) => send("refund", [id], null, cb);
  const verifyKyc = (id, cb) => send("verifyKYC", [id], null, cb);
  const createCampaign = (id, goalEth, seconds, cb) => send("createCampaign", [id, global.ethers.parseEther(String(goalEth)), seconds], null, cb);

  /* ---------- Oracle demo: ký qua MetaMask, không lưu private key ---------- */
  function demoOracleReady() {
    return S.phase === "ready" && Number(S.dep.chainId) === 31337 && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(S.dep.rpcUrl) && !!S.account && !S.wrongNetwork && S.account.toLowerCase() === S.dep.oracle.toLowerCase();
  }
  async function oracleUpdate(id, score, level, wallets, onStage) {
    await init();
    if (!demoOracleReady()) throw new Error("Chọn ví Oracle (account #1) trong MetaMask trên Hardhat local.");
    const oracle = await S.read.oracle();
    if (oracle.toLowerCase() !== S.account.toLowerCase()) throw new Error("Ví không phải Oracle hiện tại trên chuỗi.");
    if (!Number.isInteger(score) || score < 0 || score > 100 || !["LOW", "MEDIUM", "HIGH"].includes(level) || !Array.isArray(wallets) || !wallets.every(w => typeof w === "string" && /^0x[0-9a-fA-F]{8,40}$/.test(w))) throw new Error("RiskScore không hợp lệ.");
    return send("updateRiskScore", [id, score, level, wallets], null, onStage);
  }

  /* ---------- hiển thị ---------- */
  const INFO = {
    UNSCORED:     { cls: "gry", label: "Chưa chấm điểm", note: "Oracle chưa ghi điểm lên chuỗi, chưa thể rút tiền." },
    NORMAL:       { cls: "grn", label: "Bình thường",    note: "Điểm từ 0 đến 50, không có biện pháp hạn chế." },
    KYC_REQUIRED: { cls: "amb", label: "Yêu cầu KYC",    note: "Điểm từ 51 đến 80: cần xác minh bổ sung, chưa khóa rút." },
    FROZEN:       { cls: "red", label: "Khóa rút tiền",  note: "Điểm trên 80: khóa rút tiền, không nhận donate mới, donor được hoàn tiền." },
  };
  const statusInfo = (s) => INFO[s] || INFO.UNSCORED;
  const statusFromScore = (score) => (score > 80 ? "FROZEN" : score > 50 ? "KYC_REQUIRED" : "NORMAL");

  global.Chain = {
    STATUS, EVENT_NAMES, config,
    init, state: snapshot,
    onState(cb) { stateListeners.push(cb); cb(snapshot()); },
    onEvent(cb) { eventListeners.push(cb); },
    getCampaign, listIds, getAll, getEvents, contributionOf, now, thresholds, latestBlock,
    connect, wallet,
    donate, withdraw, refund, verifyKyc, createCampaign,
    demoOracleReady, oracleUpdate,
    explain, short, statusInfo, statusFromScore,
    isReady: () => S.phase === "ready",
  };
})(window);