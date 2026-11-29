/* ==========================================================
   api.js – Lớp gọi dữ liệu cho giao diện
   - Gọi FastAPI chấm điểm: GET /health, GET /campaigns, POST /predict, GET /graph/{id}
   - Có chế độ MOCK (dữ liệu giả đúng schema) để làm giao diện khi API chưa chạy
   Cách chọn chế độ:
     ?mock=1  → luôn dùng mock (nhớ lại trong localStorage)
     ?mock=0  → luôn dùng API thật
     ?mock=auto → xoá lựa chọn; mặc định: thử API thật, không kết nối được thì tự dùng mock
   Phải nạp js/mock-data.js TRƯỚC file này.
   ========================================================== */
(function (global) {
  "use strict";

  const CONFIG = {
    API_BASE: "http://127.0.0.1:8000",
    TIMEOUT_MS: 8000,
    MOCK_DELAY_MS: 250,   // giả lập độ trễ mạng cho mock
    AUTO_FALLBACK: true,  // API không kết nối được → dùng mock
  };

  /* ---------- chế độ mock ---------- */
  const LS_KEY = "crowdtrust.mock";
  const store = {
    get() { try { return localStorage.getItem(LS_KEY); } catch (e) { return null; } },
    set(v) { try { v == null ? localStorage.removeItem(LS_KEY) : localStorage.setItem(LS_KEY, v); } catch (e) {} },
  };
  const q = new URLSearchParams(location.search);
  if (q.has("mock")) store.set(q.get("mock") === "1" ? "1" : q.get("mock") === "0" ? "0" : null);

  let mode = null; // "api" | "mock" | "fallback"
  const listeners = [];
  function setMode(m) { if (m !== mode) { mode = m; listeners.forEach((f) => f(m)); } }

  /* ---------- số đo độ trễ (phục vụ T5.2) ---------- */
  const stats = { serverMs: null, roundTripMs: null };

  /* ---------- gọi HTTP ---------- */
  async function http(path, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT_MS);
    const t0 = performance.now();
    const opts = { signal: ctrl.signal };
    if (body !== undefined) {
      opts.method = "POST";
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(CONFIG.API_BASE + path, opts);
    } catch (e) {
      const err = new Error(e.name === "AbortError" ? "API không phản hồi (quá thời gian)" : "Không kết nối được API");
      err.network = true;
      throw err;
    } finally {
      clearTimeout(timer);
    }
    stats.roundTripMs = Math.round(performance.now() - t0);
    const h = res.headers.get("X-Process-Time-ms"); // chỉ đọc được nếu API bật expose_headers
    stats.serverMs = h ? parseFloat(h) : null;
    let data = null;
    try { data = await res.json(); } catch (e) { /* không có JSON */ }
    if (!res.ok) {
      const err = new Error((data && data.detail) || "HTTP " + res.status);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  async function runMock(fn) { await sleep(CONFIG.MOCK_DELAY_MS); stats.serverMs = null; stats.roundTripMs = CONFIG.MOCK_DELAY_MS; return clone(fn()); }

  function mark(data, source) { if (data && typeof data === "object") Object.defineProperty(data, "_source", { value: source, configurable: true }); return data; }
  async function call(real, mock, opts) {
    if (store.get() === "1") { setMode("mock"); return mark(await runMock(mock), "mock"); }
    try {
      const r = await real();
      setMode("api");
      return mark(r, "api");
    } catch (e) {
      const missing = opts && opts.fallbackOnMissing && (e.status === 404 || e.status === 405);
      if (store.get() !== "0" && CONFIG.AUTO_FALLBACK && (e.network || missing)) {
        console.warn("[Api] dùng dữ liệu mock vì:", e.message);
        setMode("fallback");
        return mark(await runMock(mock), "fallback");
      }
      throw e;
    }
  }

  /* ---------- kiểm tra nhanh theo schema.json (chỉ cảnh báo ở console) ---------- */
  const WALLET = /^0x[0-9a-fA-F]{8,40}$/;
  const CID = /^C[0-9]{3,}$/;
  const GROUPS = ["creator", "donor", "suspect", "blacklisted"];
  function warn(name, problems) { if (problems.length) console.warn("[Api] " + name + " không đúng schema:", problems); }
  // Chính sách hai mức của hệ thống: > 50 yêu cầu KYC, > 80 khóa rút tiền.
  // API có thể gom nhãn theo ngưỡng khác (MEDIUM từ 41), nên giao diện chuẩn hóa lại nhãn theo điểm.
  function levelOfScore(score) { return score > 80 ? "HIGH" : score > 50 ? "MEDIUM" : "LOW"; }
  function normRisk(r) {
    if (r && typeof r.risk_score === "number") { r.risk_level_api = r.risk_level; r.risk_level = levelOfScore(r.risk_score); }
    return r;
  }
  function checkRisk(r) {
    const p = [];
    if (!CID.test(r.campaign_id)) p.push("campaign_id");
    if (!Number.isInteger(r.risk_score) || r.risk_score < 0 || r.risk_score > 100) p.push("risk_score");
    if (["LOW", "MEDIUM", "HIGH"].indexOf(r.risk_level) < 0) p.push("risk_level");
    if (!Array.isArray(r.suspicious_wallets) || !r.suspicious_wallets.every((w) => WALLET.test(w))) p.push("suspicious_wallets");
    warn("RiskScore", p);
    return r;
  }
  function checkGraph(g) {
    const p = [];
    if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) p.push("nodes/edges");
    else {
      g.nodes.forEach((n) => { if (!WALLET.test(n.id) || GROUPS.indexOf(n.group) < 0) p.push("node " + n.id); });
      g.edges.forEach((e) => { if (!WALLET.test(e.from) || !WALLET.test(e.to) || !(e.tx_count >= 1)) p.push("edge " + e.from + "→" + e.to); });
    }
    warn("Graph", p);
    return g;
  }

  /* ---------- hàm công khai ---------- */
  const Api = {
    CONFIG,
    stats,
    getMode: () => mode,
    onMode(cb) { listeners.push(cb); if (mode) cb(mode); },
    setMock(v) { store.set(v === true ? "1" : v === false ? "0" : null); },
    resetMock() { global.CrowdMock.reset(); },

    health: () => call(() => http("/health"), () => global.CrowdMock.health()),
    listCampaigns: () => call(() => http("/campaigns"), () => global.CrowdMock.listCampaigns()),
    predict: (id) => call(() => http("/predict", { campaign_id: id }), () => global.CrowdMock.predict(id)).then(checkRisk).then(normRisk),
    graph: (id) => call(() => http("/graph/" + encodeURIComponent(id)), () => global.CrowdMock.graph(id)).then(checkGraph),
    // POST /simulate/sybil { campaign_id, n_wallets } → { campaign_id, n_wallets_simulated, before, after }
    // Nếu API trả 404/405 (chưa có endpoint) thì tự dùng mock.
    simulateSybil: (id, nWallets) => call(() => http("/simulate/sybil", { campaign_id: id, n_wallets: nWallets || 10 }), () => global.CrowdMock.simulateSybil(id, nWallets), { fallbackOnMissing: true }).then((r) => { r.before = normRisk(r.before); r.after = normRisk(r.after); return r; }),
    level: levelOfScore,

    meta: (id) => global.CrowdMock.META[id] || { title: "Chiến dịch " + id },
    short: (a) => (a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-4) : a),
  };

  global.Api = Api;
})(window);