/* ==========================================================
   alerts.js – Trang Cảnh báo, dữ liệu từ API (Api.listCampaigns / predict / graph)
   Cảnh báo = chiến dịch có mức MEDIUM hoặc HIGH, xếp theo điểm giảm dần.
   Cần: js/mock-data.js, js/api.js (nạp trước)
   ========================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const MAX_ROWS = 20, POOL = 6;
  const LEVELS = {
    HIGH:   { cls: "red", label: "HIGH · Khóa", note: "Vượt ngưỡng 80: Smart Contract khóa rút tiền.", color: "#B71C1C" },
    MEDIUM: { cls: "amb", label: "MEDIUM",      note: "Chưa vượt ngưỡng khóa, cần theo dõi.",         color: "#8A4B00" },
    LOW:    { cls: "grn", label: "LOW",         note: "Cho phép rút tiền bình thường.",               color: "#14612D" },
  };
  const state = { rows: [], filter: "all", selected: null };
  const graphCache = {};
  const when = (t) => String(t).replace("T", " ");

  async function pool(items, worker, size) {
    const out = new Array(items.length).fill(null);
    let next = 0;
    async function run() { while (next < items.length) { const k = next++; try { out[k] = await worker(items[k]); } catch (e) { out[k] = null; } } }
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
    return out;
  }

  function renderMode(mode) {
    const b = $("modeBadge");
    b.hidden = false;
    b.className = "a-mode " + (mode === "api" ? "ok" : "warn");
    b.textContent = mode === "api" ? "● Đang dùng API của TV1 (" + Api.CONFIG.API_BASE + ")"
      : mode === "mock" ? "Dữ liệu mock – thêm ?mock=0 vào địa chỉ để dùng API thật"
      : "API chưa chạy → đang dùng dữ liệu mock";
  }
  function showList(msg, retry) {
    const box = $("alertRows");
    box.textContent = "";
    const s = el("div", "a-state", msg);
    if (retry) { const b = el("button", "sb", "Thử lại"); b.type = "button"; b.addEventListener("click", load); s.appendChild(document.createElement("br")); s.appendChild(b); }
    box.appendChild(s);
  }

  function renderStats() {
    const n = (lv) => state.rows.filter((r) => r.risk.risk_level === lv).length;
    $("stAlerts").textContent = n("HIGH") + n("MEDIUM");
    $("stHigh").textContent = n("HIGH");
    $("stMed").textContent = n("MEDIUM");
    $("stLow").textContent = n("LOW");
  }
  function renderFilters() {
    const n = { all: state.rows.length, HIGH: 0, MEDIUM: 0, LOW: 0 };
    state.rows.forEach((r) => { n[r.risk.risk_level]++; });
    document.querySelectorAll("#filters .chip").forEach((c) => {
      c.textContent = c.dataset.label + " (" + n[c.dataset.filter] + ")";
      c.classList.toggle("on", c.dataset.filter === state.filter);
    });
  }

  function renderList() {
    const box = $("alertRows");
    box.textContent = "";
    const list = state.rows.filter((r) => state.filter === "all" || r.risk.risk_level === state.filter);
    if (!list.length) { box.appendChild(el("div", "a-state", "Không có cảnh báo nào ở mức này.")); $("listNote").textContent = ""; return; }
    list.slice(0, MAX_ROWS).forEach((r) => {
      const lv = LEVELS[r.risk.risk_level], n = r.risk.suspicious_wallets.length, id = r.camp.campaign_id;
      const row = el("button", "a-row a-grid" + (id === state.selected ? " sel" : ""));
      row.type = "button";
      row.dataset.id = id;
      row.appendChild(el("span", "bd " + lv.cls, lv.label));
      const c2 = el("div");
      c2.appendChild(el("div", "a-name", id + " · " + Api.meta(id).title));
      c2.appendChild(el("div", "m", n ? n + " ví nghi vấn trong đồ thị" : "Không có ví nghi vấn"));
      row.appendChild(c2);
      row.appendChild(el("b", "a-score " + lv.cls, String(r.risk.risk_score)));
      row.appendChild(el("span", "m", when(r.risk.computed_at)));
      row.addEventListener("click", () => select(id));
      box.appendChild(row);
    });
    $("listNote").textContent = "Hiển thị " + Math.min(list.length, MAX_ROWS) + " / " + list.length + " chiến dịch, xếp theo điểm rủi ro giảm dần.";
  }

  function rowOf(id) { return state.rows.find((r) => r.camp.campaign_id === id); }

  function step(parent, title, text, color) {
    const s = el("div", "a-step");
    const b = el("b", null, title);
    if (color) b.style.color = color;
    s.appendChild(b);
    s.appendChild(el("div", "m", text));
    parent.appendChild(s);
  }
  function renderDetail(r, msg) {
    const k = r.risk, lv = LEVELS[k.risk_level], id = r.camp.campaign_id;
    $("dTitle").textContent = "Chi tiết " + id;
    const bd = $("dBadge");
    bd.className = "bd " + lv.cls;
    bd.textContent = k.risk_level;
    const sc = $("dScore");
    sc.textContent = k.risk_score;
    sc.style.color = lv.color;
    $("dName").textContent = Api.meta(id).title;
    $("dNote").textContent = lv.note;
    $("dLink").href = "graph.html?id=" + encodeURIComponent(id);
    $("dMsg").textContent = msg || "";
    const steps = $("dSteps");
    steps.textContent = "";
    step(steps, "AI chấm điểm", "Tính lúc " + when(k.computed_at));
    step(steps, "Oracle ghi điểm lên Contract", "Chờ kết nối Smart Contract (TV2)");
    if (k.risk_level === "HIGH") step(steps, "Contract khóa rút tiền", "Sự kiện ScamAlert, điểm > 80", "#B71C1C");
    else step(steps, "Contract", "Không khóa: điểm ≤ 80");
  }
  function renderWallets(r, g) {
    const box = $("dWallets");
    box.textContent = "";
    const list = r.risk.suspicious_wallets;
    if (!list.length) { box.appendChild(el("div", "m", "Không có ví nào bị đánh dấu nghi vấn.")); return; }
    const groupOf = {};
    if (g) g.nodes.forEach((n) => { groupOf[n.id] = n.group; });
    list.forEach((w) => {
      const line = el("div", "a-w");
      const a = el("span", "a-mono", Api.short(w));
      a.title = w;
      line.appendChild(a);
      const grp = groupOf[w] || "suspect";
      line.appendChild(el("span", "bd " + (grp === "blacklisted" ? "amb" : "red"), grp));
      box.appendChild(line);
    });
  }

  async function select(id, msg) {
    state.selected = id;
    document.querySelectorAll("#alertRows .a-row").forEach((x) => x.classList.toggle("sel", x.dataset.id === id));
    const r = rowOf(id);
    if (!r) return;
    renderDetail(r, msg);
    $("dWallets").textContent = "";
    try {
      const g = graphCache[id] || (graphCache[id] = await Api.graph(id));
      if (state.selected === id) renderWallets(r, g);
    } catch (e) {
      if (state.selected === id) renderWallets(r, null);
    }
  }

  async function rescore() {
    const id = state.selected, btn = $("btnRescore");
    if (!id) return;
    btn.disabled = true;
    try {
      const risk = await Api.predict(id);
      rowOf(id).risk = risk;
      delete graphCache[id];
      state.rows.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
      renderStats(); renderFilters(); renderList();
      await select(id, "Đã chấm lại lúc " + when(risk.computed_at) + ".");
    } catch (e) {
      $("dMsg").textContent = "Không chấm lại được: " + e.message;
    }
    btn.disabled = false;
  }

  async function load() {
    showList("Đang tải cảnh báo…");
    try {
      const list = await Api.listCampaigns();
      const risks = await pool(list, (c) => Api.predict(c.campaign_id), POOL);
      state.rows = list.map((c, i) => ({ camp: c, risk: risks[i] })).filter((r) => r.risk);
      state.rows.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
      renderStats(); renderFilters(); renderList();
      const keep = state.selected && rowOf(state.selected) ? state.selected : (state.rows[0] && state.rows[0].camp.campaign_id);
      if (keep) select(keep);
    } catch (e) {
      showList("Không tải được dữ liệu: " + e.message, true);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    Api.onMode(renderMode);
    $("filters").addEventListener("click", (ev) => {
      const c = ev.target.closest(".chip");
      if (!c) return;
      state.filter = c.dataset.filter;
      renderFilters(); renderList();
    });
    $("btnRefresh").addEventListener("click", load);
    $("btnRescore").addEventListener("click", rescore);
    load();
  });
})();