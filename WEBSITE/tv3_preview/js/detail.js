/* ==========================================================
   detail.js – Trang chi tiết chiến dịch, đọc trực tiếp từ Smart Contract (Chain) và API chấm điểm (Api)
   Trạng thái KYC / khóa lấy từ campaigns(id).status trên chuỗi, không tính lại ở giao diện.
   ========================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = (n) => Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  const dt = (ts) => (ts ? new Date(ts * 1000).toLocaleString("vi-VN") : "–");
  const lowAddr = (a) => (a || "").toLowerCase();

  const st = { id: null, camp: null, api: null, now: 0, myContrib: 0, busy: false };

  function toast(m, k) { window.Toast.show(m, k); }
  const account = () => Chain.state().account;
  const isCreator = () => !!(account() && st.camp && lowAddr(account()) === lowAddr(st.camp.creator));
  const isOwner = () => !!(account() && lowAddr(account()) === lowAddr(Chain.state().owner));

  /* ---------- hiển thị ---------- */
  function renderHead() {
    const c = st.camp, info = Chain.statusInfo(c.status);
    $("dTitle").textContent = Api.meta(c.id).title;
    $("dSub").textContent = c.id + " · tạo bởi " + Chain.short(c.creator) + " · hạn chót " + dt(c.deadline);
    const b = $("dBadge");
    b.className = "bd " + info.cls;
    b.textContent = info.label;
    const bn = $("dBanner");
    bn.hidden = false;
    if (c.status === "FROZEN") { bn.className = "d-banner red"; bn.textContent = "Chiến dịch đã bị khóa (điểm " + c.riskScore + " > 80). Không nhận donate mới, không thể rút tiền; người đóng góp có thể hoàn tiền."; }
    else if (c.status === "KYC_REQUIRED") { bn.className = "d-banner amb"; bn.textContent = c.kycVerified ? "Điểm " + c.riskScore + " > 50: chiến dịch đã được xác minh KYC." : "Điểm " + c.riskScore + " > 50: yêu cầu xác minh KYC. Chưa khóa rút tiền, nhưng cần theo dõi."; }
    else if (c.status === "UNSCORED") { bn.className = "d-banner gry"; bn.textContent = "Oracle chưa chấm điểm chiến dịch này nên chưa thể rút tiền."; }
    else { bn.hidden = true; }
  }

  function renderProgress() {
    const c = st.camp, pct = c.goal ? Math.min(100, (c.pledged / c.goal) * 100) : 0;
    $("pPledged").textContent = fmt(c.pledged) + " ETH";
    $("pGoal").textContent = "/ mục tiêu " + fmt(c.goal) + " ETH (" + Math.round(pct) + "%)";
    $("pFill").style.width = pct + "%";
    $("pEscrow").textContent = fmt(c.escrow) + " ETH";
    $("pLeft").textContent = st.now >= c.deadline ? "Đã hết hạn" : Math.max(0, Math.ceil((c.deadline - st.now) / 3600)) + " giờ";
    $("pUpdated").textContent = c.lastUpdatedAt ? dt(c.lastUpdatedAt) : "Chưa chấm";
  }

  function renderRisk() {
    const c = st.camp;
    const score = c.isScored ? c.riskScore : null;
    $("rkChain").textContent = score == null ? "–" : score;
    $("rkMark").style.left = (score == null ? 0 : Math.min(98, score)) + "%";
    $("rkMark").hidden = score == null;
    $("rkApi").textContent = st.api ? "Điểm API hiện tại: " + st.api.risk_score + " (" + st.api.risk_level + ")" : "API chưa có dữ liệu cho chiến dịch này.";
    if (c.isScored && st.api && st.api.risk_score !== c.riskScore) $("rkApi").textContent += " · khác điểm đã ghi lên chuỗi, cần Oracle đồng bộ lại.";
  }

  function conditions() {
    const c = st.camp;
    return [
      { ok: c.isScored, text: "Oracle đã chấm điểm" },
      { ok: c.status !== "FROZEN", text: "Không bị khóa (điểm ≤ 80)" },
      { ok: st.now >= c.deadline, text: "Đã qua hạn chót (" + dt(c.deadline) + ")" },
      { ok: c.pledged >= c.goal, text: "Đạt mục tiêu (" + fmt(c.pledged) + " / " + fmt(c.goal) + " ETH)" },
      { ok: !c.withdrawn, text: "Chưa rút tiền" },
      { ok: isCreator(), text: account() ? "Đang dùng ví chủ chiến dịch" : "Kết nối ví chủ chiến dịch (" + Chain.short(c.creator) + ")" },
    ];
  }

  function renderActions() {
    const c = st.camp, busy = st.busy;
    // đóng góp
    const donateOff = c.status === "FROZEN" || st.now >= c.deadline || c.withdrawn;
    $("btnDonate").disabled = donateOff || busy;
    $("donateNote").textContent = c.status === "FROZEN" ? "Chiến dịch đã bị khóa, hợp đồng từ chối đóng góp mới."
      : st.now >= c.deadline ? "Chiến dịch đã hết hạn nhận đóng góp."
      : c.withdrawn ? "Chiến dịch đã rút tiền."
      : "Tiền được giữ trong ký quỹ của hợp đồng đến khi đủ điều kiện rút hoặc hoàn.";
    // rút tiền
    const cond = conditions(), list = $("wList");
    list.textContent = "";
    cond.forEach((x) => { const li = el("li"); li.appendChild(el("span", x.ok ? "ok" : "no", x.ok ? "✓" : "✗")); li.appendChild(el("span", null, x.text)); list.appendChild(li); });
    const can = cond.every((x) => x.ok);
    $("btnWithdraw").disabled = !can || busy;
    $("btnWithdraw").textContent = can ? "Rút tiền" : (c.status === "FROZEN" ? "Rút tiền (đã khóa)" : "Rút tiền (chưa đủ điều kiện)");
    // hoàn tiền
    const refundable = c.status === "FROZEN" || (st.now >= c.deadline && c.pledged < c.goal && !c.withdrawn);
    $("btnRefund").disabled = !(refundable && st.myContrib > 0) || busy;
    $("refundNote").textContent = !refundable ? "Chỉ hoàn tiền khi chiến dịch bị khóa, hoặc hết hạn mà không đạt mục tiêu."
      : !account() ? "Kết nối ví đã đóng góp để hoàn tiền."
      : st.myContrib > 0 ? "Ví này có thể nhận lại " + fmt(st.myContrib) + " ETH." : "Ví này chưa đóng góp cho chiến dịch.";
    // KYC
    const kyc = $("kycCard");
    kyc.hidden = c.status !== "KYC_REQUIRED";
    $("btnKyc").disabled = c.kycVerified || !isOwner() || busy;
    $("kycNote").textContent = c.kycVerified ? "Đã ghi nhận xác minh KYC." : isOwner() ? "Bạn là chủ hợp đồng, có thể ghi nhận KYC." : "Chỉ chủ hợp đồng (owner) mới ghi nhận được KYC.";
    // oracle demo
    $("oraCard").hidden = !Chain.demoOracleReady();
    ["btnOraApi", "btnOraManual"].forEach((id) => { $(id).disabled = busy || c.status === "FROZEN" || c.withdrawn; });
    $("oraNote").textContent = c.status === "FROZEN" ? "Chiến dịch đã bị khóa nên hợp đồng không cho chấm lại." : "Chỉ dùng trên Hardhat local: kết nối ví Oracle (account #1) và ký bằng MetaMask. Oracle Python dùng cho đồng bộ dữ liệu API gốc.";
  }

  function evDetail(e) {
    const a = e.args, f = (w) => Number(ethers.formatEther(w)).toLocaleString("vi-VN", { maximumFractionDigits: 4 });
    switch (e.name) {
      case "Donated": return Chain.short(a.donor) + " · " + f(a.amountWei) + " ETH";
      case "Refunded": return Chain.short(a.donor) + " · " + f(a.amountWei) + " ETH";
      case "Withdrawn": return f(a.amountWei) + " ETH";
      case "RiskScoreUpdated": return "điểm " + a.score + " · " + Chain.STATUS[Number(a.status)] + " · " + a.suspiciousWallets.length + " ví nghi vấn";
      case "KYCRequired": case "ScamAlert": return "điểm " + a.score;
      case "CampaignCreated": return "mục tiêu " + f(a.goalWei) + " ETH";
      default: return "";
    }
  }
  function renderEvents(list) {
    const box = $("evList");
    box.textContent = "";
    if (!list.length) { box.appendChild(el("div", "m", "Chưa có sự kiện nào.")); return; }
    list.forEach((e) => {
      const row = el("div", "d-ev");
      const n = el("b", null, e.name);
      if (e.name === "ScamAlert") n.style.color = "#B71C1C"; else if (e.name === "KYCRequired") n.style.color = "#8A4B00";
      row.appendChild(n);
      row.appendChild(el("span", null, evDetail(e)));
      const t = el("span", "d-mono", e.txHash.slice(0, 8) + "… · " + new Date(e.time * 1000).toLocaleTimeString("vi-VN"));
      t.title = e.txHash;
      row.appendChild(t);
      box.appendChild(row);
    });
  }

  /* ---------- tải dữ liệu ---------- */
  async function load() {
    if (!Chain.isReady()) { const s = Chain.state(); $("dBanner").hidden = false; $("dBanner").className = "d-banner amb"; $("dBanner").textContent = s.message || "Đang kết nối chuỗi…"; return; }
    try {
      const camp = await Chain.getCampaign(st.id);
      if (!camp) { $("dBanner").hidden = false; $("dBanner").className = "d-banner red"; $("dBanner").textContent = "Chiến dịch " + st.id + " chưa có trên chuỗi."; return; }
      st.camp = camp;
      st.now = await Chain.now();
      st.myContrib = account() ? await Chain.contributionOf(st.id, account()) : 0;
      Api.predict(st.id).then((r) => { st.api = r; renderRisk(); }).catch(() => { st.api = null; renderRisk(); });
      renderHead(); renderProgress(); renderRisk(); renderActions();
      renderEvents(await Chain.getEvents({ campaignId: st.id, limit: 12 }));
    } catch (e) { toast("Không đọc được dữ liệu chuỗi: " + Chain.explain(e), "err"); }
  }

  /* ---------- thao tác ---------- */
  async function act(label, btn, fn) {
    st.busy = true; renderActions();
    const old = btn.textContent;
    try {
      const r = await fn((stage) => { btn.textContent = stage === "wallet" ? "Chờ MetaMask…" : stage === "pending" ? "Đang xác nhận…" : old; });
      toast(label + " thành công · tx " + r.hash.slice(0, 10) + "…", "ok");
    } catch (e) { toast(label + " thất bại: " + e.message, "err"); }
    btn.textContent = old;
    st.busy = false;
    await load();
  }

  function levelOf(score) { return score > 80 ? "HIGH" : score > 50 ? "MEDIUM" : "LOW"; }

  async function init() {
    $("btnDonate").addEventListener("click", () => {
      const v = parseFloat(String($("amt").value).replace(",", "."));
      if (!(v > 0)) { toast("Nhập số ETH lớn hơn 0.", "err"); return; }
      act("Đóng góp", $("btnDonate"), (cb) => Chain.donate(st.id, v, cb));
    });
    $("btnWithdraw").addEventListener("click", () => act("Rút tiền", $("btnWithdraw"), (cb) => Chain.withdraw(st.id, cb)));
    $("btnRefund").addEventListener("click", () => act("Hoàn tiền", $("btnRefund"), (cb) => Chain.refund(st.id, cb)));
    $("btnKyc").addEventListener("click", () => act("Ghi nhận KYC", $("btnKyc"), (cb) => Chain.verifyKyc(st.id, cb)));
    $("btnOraApi").addEventListener("click", () => act("Ghi điểm từ API", $("btnOraApi"), async () => {
      const r = await Api.predict(st.id);
      if (r._source !== "api") throw new Error("Không ghi điểm mock lên chuỗi từ nút API.");
      return Chain.oracleUpdate(st.id, r.risk_score, r.risk_level_api || r.risk_level, r.suspicious_wallets);
    }));
    $("btnOraManual").addEventListener("click", () => {
      const v = parseInt($("oraScore").value, 10);
      if (!(v >= 0 && v <= 100)) { toast("Điểm phải từ 0 đến 100.", "err"); return; }
      act("Ghi điểm " + v, $("btnOraManual"), () => Chain.oracleUpdate(st.id, v, levelOf(v), []));
    });
    $("campaignSelect").addEventListener("change", (ev) => { st.id = ev.target.value; history.replaceState(null, "", "?id=" + st.id); load(); });
    Chain.onState(() => { if (st.camp) { renderActions(); } else if (Chain.isReady()) { start(); } });
    Chain.onEvent((e) => { if (e.campaignId === st.id) load(); });
    await Chain.init();
    await start();
  }
  async function start() {
    if (!Chain.isReady()) { load(); return; }
    const ids = await Chain.listIds();
    const sel = $("campaignSelect");
    sel.textContent = "";
    ids.forEach((id) => { const o = el("option", null, id); o.value = id; sel.appendChild(o); });
    const wanted = new URLSearchParams(location.search).get("id");
    st.id = ids.indexOf(wanted) >= 0 ? wanted : ids[0];
    sel.value = st.id;
    await load();
  }
  document.addEventListener("DOMContentLoaded", init);
})();