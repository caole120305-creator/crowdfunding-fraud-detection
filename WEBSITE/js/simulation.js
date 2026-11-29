/* ==========================================================
   simulation.js – Nút "Chạy mô phỏng" (Sybil Attack)
   Gọi Api.simulateSybil(id) → { campaign_id, before: RiskScore, after: RiskScore }
   Step 3 writes the ORIGINAL /predict score to local Hardhat via TV2 Oracle.
   The simulated after-score is NEVER represented as an on-chain score.
   Cần: js/mock-data.js, js/api.js (nạp trước)
   ========================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const STEP_MS = 650;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const CLS = { HIGH: "red", MEDIUM: "amb", LOW: "grn" };
  let t0 = 0, running = false, scores = {};

  function renderMode(mode) {
    const b = $("modeBadge");
    b.hidden = false;
    b.className = "s-mode " + (mode === "api" ? "ok" : "warn");
    b.textContent = mode === "api" ? "● Đang dùng API của TV1 (" + Api.CONFIG.API_BASE + ")"
      : mode === "mock" ? "Dữ liệu mock – thêm ?mock=0 vào địa chỉ để dùng API thật"
      : "API chưa chạy → đang dùng dữ liệu mock";
  }

  /* ---------- nhật ký ---------- */
  function log(msg, cls) {
    const s = Math.round((performance.now() - t0) / 1000);
    const line = el("div", cls, "[" + String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0") + "] " + msg);
    const box = $("log");
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
  }

  /* ---------- 4 bước ---------- */
  function setStep(n, st, text) {
    const s = $("step" + n);
    s.className = "s-step " + st;
    s.querySelector(".s-dot").textContent = st === "done" ? "✓" : st === "alert" || st === "warn" ? "!" : String(n);
    $("step" + n + "d").textContent = text;
    $("bar").style.width = st === "active" ? ((n - 1) * 25 + 12) + "%" : n * 25 + "%";
  }
  function resetUI() {
    for (let n = 1; n <= 4; n++) {
      const s = $("step" + n);
      s.className = "s-step";
      s.querySelector(".s-dot").textContent = String(n);
      $("step" + n + "d").textContent = "Chờ chạy";
    }
    $("bar").style.width = "0";
    $("log").textContent = "";
    ["rsBefore", "rsAfter"].forEach((id) => { $(id).textContent = "–"; $(id).parentNode.className = "s-box"; });
    $("rsBeforeBadge").textContent = "";
    $("rsAfterBadge").textContent = "";
    $("rsMsg").className = "s-msg";
    $("rsMsg").textContent = "Chưa chạy mô phỏng.";
    $("rsLinks").hidden = true;
  }

  function showBox(numId, badgeId, risk) {
    const cls = CLS[risk.risk_level];
    $(numId).textContent = risk.risk_score;
    $(numId).parentNode.className = "s-box " + cls;
    const b = $(badgeId);
    b.className = "bd " + cls;
    b.textContent = risk.risk_level;
  }

  /* ---------- chạy mô phỏng ---------- */
  async function run() {
    if (running) return;
    const id = $("campaignSelect").value;
    if (!id) return;
    running = true;
    $("btnRun").disabled = true;
    resetUI();
    t0 = performance.now();
    log("Bắt đầu mô phỏng Sybil Attack trên chiến dịch " + id, "hi");

    setStep(1, "active", "Đang gửi yêu cầu…");
    log("POST /simulate/sybil { campaign_id: \"" + id + "\" }");
    let res;
    try {
      res = await Api.simulateSybil(id);
    } catch (e) {
      setStep(1, "alert", "Lỗi: " + e.message);
      log("Lỗi: " + e.message, "bad");
      running = false; $("btnRun").disabled = false;
      return;
    }
    const ms = Api.stats.roundTripMs;
    log("Phản hồi sau " + (ms != null ? ms + " ms" : "?") + (Api.getMode() === "api" ? "" : " (dữ liệu mock)"), "dim");
    setStep(1, "done", "Đã gửi cụm giao dịch ảo");
    showBox("rsBefore", "rsBeforeBadge", res.before);
    await sleep(STEP_MS);

    setStep(2, "active", "Đang quét đồ thị…");
    await sleep(STEP_MS);
    const n = res.after.suspicious_wallets.length;
    log("AI quét đồ thị: " + n + " ví bị đánh dấu nghi vấn", "hi");
    setStep(2, "done", n + " ví nghi vấn");
    showBox("rsAfter", "rsAfterBadge", res.after);
    log("risk_score: " + res.before.risk_score + " → " + res.after.risk_score + " (" + res.after.risk_level + ")", "hi");
    await sleep(STEP_MS);

    // IMPORTANT: res.after is synthetic, and is not the score passed to Oracle.
    setStep(3, "active", "Đang gọi Oracle thật…");
    let chain = null;
    if (Api.getMode() !== "api") {
      setStep(3, "warn", "Đang dùng mock – không ghi blockchain");
      setStep(4, "warn", "Chưa có xác nhận từ Smart Contract");
      log("Đang dùng dữ liệu mock, không thực hiện giao dịch blockchain", "bad");
      $("rsMsg").textContent = "Chỉ có kết quả mô phỏng. Chưa ghi lên blockchain.";
    } else {
      try {
        log("POST /blockchain/sync: tạo chiến dịch nếu cần, Oracle ghi điểm /predict từ dữ liệu gốc", "hi");
        chain = await Api.syncBlockchain(id);
        if (chain.created_on_chain) {
          log("Đã đăng ký " + id + " lên Hardhat. Tx tạo: " + chain.create_tx_hash, "hi");
        }
        if (chain.oracle_tx_hash) {
          setStep(3, "done", "Oracle ghi " + chain.risk_score + " điểm gốc lên chain");
          log("Oracle ghi điểm AI gốc " + chain.risk_score + "; tx: " + chain.oracle_tx_hash, "hi");
        } else {
          setStep(3, "warn", "Không có giao dịch Oracle mới");
          log("Oracle không ghi giao dịch mới: " + (chain.skip_reason || "không rõ lý do"), "dim");
        }
        log("Blockchain (Hardhat local): " + chain.status + ", điểm lưu " + (chain.risk_score ?? "chưa có") + ". Điểm mô phỏng SAU = " + res.after.risk_score + " (không ghi lên chain).", "hi");
        if (chain.status === "FROZEN") {
          setStep(4, "alert", "On-chain: FROZEN – khóa rút");
          log(chain.oracle_tx_hash ? "Smart Contract xác nhận FROZEN sau giao dịch Oracle" : "Smart Contract đã FROZEN từ trước; không có giao dịch Oracle mới", "bad");
        } else if (chain.status === "KYC_REQUIRED") {
          setStep(4, "done", "On-chain: KYC_REQUIRED (chưa khóa rút)");
        } else if (chain.status === "NORMAL") {
          setStep(4, "done", "On-chain: NORMAL – không khóa");
        } else {
          setStep(4, "warn", "On-chain: UNSCORED – chưa chấm");
        }
        $("rsMsg").className = "s-msg" + (chain.status === "FROZEN" ? " red" : "");
        $("rsMsg").textContent = "Blockchain THẬT (Hardhat local): " + chain.status +
          " · điểm gốc " + (chain.risk_score ?? "chưa có") +
          ". Điểm tấn công giả lập " + res.after.risk_score + " chỉ tồn tại trong bộ nhớ." +
          (chain.oracle_tx_hash ? " Oracle tx: " + chain.oracle_tx_hash : " Không có tx Oracle mới trong lần bấm này.");
      } catch (e) {
        setStep(3, "alert", "Oracle/blockchain lỗi: " + e.message);
        setStep(4, "warn", "Chưa xác minh trạng thái on-chain");
        log("Không thể xác nhận blockchain: " + e.message, "bad");
        $("rsMsg").className = "s-msg";
        $("rsMsg").textContent = "Mô phỏng AI đã chạy, nhưng chưa có xác nhận blockchain. " + e.message;
      }
    }
    $("bar").style.width = "100%";
    $("lnkGraph").href = "graph.html?id=" + encodeURIComponent(id);
    $("rsLinks").hidden = false;
    scores[id] = res.after;
    try { await refreshTargets(id); } catch (e) { log("Không tải lại được danh sách: " + e.message, "dim"); }
    running = false;
    $("btnRun").disabled = false;
  }

  /* ---------- danh sách chiến dịch mục tiêu ---------- */
  let seq = 0;
  async function refreshTargets(keep) {
    const mine = ++seq;
    const list = await Api.listCampaigns();
    const frag = document.createDocumentFragment();
    let firstLow = null;
    for (const c of list) {
      let r = null;
      try { r = await Api.predict(c.campaign_id); } catch (e) { /* bỏ qua */ }
      scores[c.campaign_id] = r;
      if (r && r.risk_level === "LOW" && !firstLow) firstLow = c.campaign_id;
      const o = el("option", null, c.campaign_id + " · " + Api.meta(c.campaign_id).title + (r ? " (" + r.risk_score + " · " + r.risk_level + ")" : ""));
      o.value = c.campaign_id;
      frag.appendChild(o);
    }
    if (mine !== seq) return; // có lần tải mới hơn, bỏ kết quả cũ
    const sel = $("campaignSelect");
    sel.textContent = "";
    sel.appendChild(frag);
    sel.value = keep || firstLow || (list[0] && list[0].campaign_id) || "";
    showTarget();
  }
  function showTarget() {
    const r = scores[$("campaignSelect").value];
    $("tgtInfo").textContent = r ? "Hiện tại: " + r.risk_score + " điểm · " + r.risk_level : "Chưa có điểm";
  }

  async function reset() {
    if (running) return;
    Api.resetMock();
    resetUI();
    try { await refreshTargets(); } catch (e) { /* hiển thị lỗi ở badge */ }
    $("rsMsg").textContent = Api.getMode() === "api" ? "Đã xoá kết quả trên màn hình. Điểm/trạng thái trên blockchain KHÔNG bị xoá." : "Đã đặt lại dữ liệu mô phỏng.";
  }

  document.addEventListener("DOMContentLoaded", async () => {
    Api.onMode(renderMode);
    resetUI();
    $("btnRun").addEventListener("click", run);
    $("btnReset").addEventListener("click", reset);
    $("campaignSelect").addEventListener("change", showTarget);
    try { await refreshTargets(); } catch (e) { $("tgtInfo").textContent = "Không tải được danh sách: " + e.message; }
  });
})();