/* ==========================================================
   home.js – Trang chủ (index.html): danh sách chiến dịch + điểm rủi ro từ API
   Cần: js/mock-data.js, js/api.js, js/wallet-layout.js (nạp trước file này)
   Luồng: Api.listCampaigns() → Api.predict(id) cho từng chiến dịch → sắp theo điểm giảm dần
          → Api.graph(id) cho các dòng hiển thị → vẽ bảng, thống kê, đồ thị mini, thẻ điểm rủi ro
   ========================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = (n) => Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  const NS = "http://www.w3.org/2000/svg";

  const MAX_ROWS = 8;   // số dòng hiển thị trong bảng
  const POOL = 6;       // số yêu cầu /predict chạy song song
  const COLORS = { creator: "#155EEF", donor: "#6B7280", suspect: "#D32F2F", blacklisted: "#F59E0B" };
  const LEVELS = {
    HIGH:   { cls: "red", status: "HIGH - AI cảnh báo (chưa xác minh on-chain)", color: "#B71C1C" },
    MEDIUM: { cls: "amb", status: "MEDIUM - AI theo dõi", color: "#8A4B00" },
    LOW:    { cls: "grn", status: "LOW - AI ít rủi ro", color: "#14612D" },
  };

  const graphCache = {};
  const graphOf = (id) => graphCache[id] ? Promise.resolve(graphCache[id]) : Api.graph(id).then((g) => (graphCache[id] = g));

  async function pool(items, worker, size) {
    const out = new Array(items.length).fill(null);
    let next = 0;
    async function run() {
      while (next < items.length) {
        const k = next++;
        try { out[k] = await worker(items[k]); } catch (e) { out[k] = null; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
    return out;
  }

  /* ---------- trạng thái / huy hiệu nguồn dữ liệu ---------- */
  function renderMode(mode) {
    const b = $("modeBadge");
    if (!b) return;
    b.hidden = false;
    b.className = "h-mode " + (mode === "api" ? "ok" : "warn");
    b.textContent = mode === "api" ? "● Đang dùng API của TV1 (" + Api.CONFIG.API_BASE + ")"
      : mode === "mock" ? "Dữ liệu mock – thêm ?mock=0 vào địa chỉ để dùng API thật"
      : "API chưa chạy → đang dùng dữ liệu mock";
  }
  function showList(msg, retry) {
    const box = $("campaignRows");
    box.textContent = "";
    const s = el("div", "h-state", msg);
    if (retry) {
      const b = el("button", "sb", "Thử lại");
      b.type = "button";
      b.addEventListener("click", load);
      s.appendChild(document.createElement("br"));
      s.appendChild(b);
    }
    box.appendChild(s);
  }

  /* ---------- tính toán từ đồ thị ---------- */
  function raisedOf(g) {
    const cr = g.nodes.find((n) => n.group === "creator");
    return cr ? g.edges.filter((e) => e.to === cr.id).reduce((s, e) => s + e.amount_eth, 0) : null;
  }
  function badMoneyOf(g) { // tiền từ ví nghi vấn/ví đen chuyển vào ví chủ dự án
    const cr = g.nodes.find((n) => n.group === "creator");
    const bad = new Set(g.nodes.filter((n) => n.group === "suspect" || n.group === "blacklisted").map((n) => n.id));
    return cr ? g.edges.filter((e) => e.to === cr.id && bad.has(e.from)).reduce((s, e) => s + e.amount_eth, 0) : 0;
  }

  /* ---------- bảng chiến dịch ---------- */
  function renderRows(shown, total) {
    const box = $("campaignRows");
    box.textContent = "";
    if (!shown.length) { box.appendChild(el("div", "h-state", "Chưa có chiến dịch nào.")); return; }
    shown.forEach((r) => {
      const c = r.camp, k = r.risk, lv = LEVELS[k.risk_level];
      const row = el("div", "h-row");

      const c1 = el("div");
      const a = el("a", "h-title", Api.meta(c.campaign_id).title);
      a.href = "detail.html?id=" + encodeURIComponent(c.campaign_id);
      c1.appendChild(a);
      const n = k.suspicious_wallets.length;
      c1.appendChild(el("div", "h-sub", c.campaign_id + " · " + Api.short(c.creator_wallet) + " · " + (n ? n + " ví nghi vấn" : "chưa có ví nghi vấn")));
      row.appendChild(c1);

      const c2 = el("div");
      const raised = r.graph ? raisedOf(r.graph) : null;
      const track = el("div", "h-track"), fill = el("div", "h-fill");
      fill.style.width = (raised == null ? 0 : Math.min(100, (raised / c.goal_eth) * 100)) + "%";
      track.appendChild(fill);
      c2.appendChild(track);
      c2.appendChild(el("div", "h-prog", (raised == null ? "–" : fmt(raised)) + " / " + fmt(c.goal_eth) + " ETH"));
      row.appendChild(c2);

      const c3 = el("div");
      c3.appendChild(el("span", "h-score " + lv.cls, String(k.risk_score)));
      row.appendChild(c3);

      const c4 = el("div");
      c4.appendChild(el("span", "bd " + lv.cls, lv.status));
      row.appendChild(c4);
      box.appendChild(row);
    });
    const note = $("listNote");
    if (note) note.textContent = "Hiển thị " + shown.length + " / " + total + " chiến dịch, xếp theo điểm rủi ro giảm dần.";
  }

  /* ---------- thống kê ---------- */
  function renderStats(total, rows) {
    $("stTotal").textContent = total;
    $("stLocked").textContent = rows.filter((r) => r.risk.risk_level === "HIGH").length;
    $("stSuspects").textContent = rows.reduce((s, r) => s + r.risk.suspicious_wallets.length, 0);
  }

  /* ---------- đồ thị mini (SVG) + thẻ điểm rủi ro của chiến dịch rủi ro cao nhất ---------- */
  function svgEl(name, attrs) {
    const e = document.createElementNS(NS, name);
    Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
    return e;
  }
  function drawPreview(g, id) {
    const box = $("gpBox");
    box.textContent = "";
    const lay = WalletLayout.compute(g), pos = lay.pos;
    const group = {};
    g.nodes.forEach((n) => { group[n.id] = n.group; });
    const pts = Object.keys(pos).map((k) => pos[k]);
    const minX = Math.min.apply(null, pts.map((p) => p.x)) - 70, maxX = Math.max.apply(null, pts.map((p) => p.x)) + 70;
    const minY = Math.min.apply(null, pts.map((p) => p.y)) - 50, maxY = Math.max.apply(null, pts.map((p) => p.y)) + 70;
    const svg = svgEl("svg", { viewBox: [minX, minY, maxX - minX, maxY - minY].join(" "), role: "img", "aria-label": "Đồ thị ví của chiến dịch " + id });
    const bad = (w) => group[w] === "suspect" || group[w] === "blacklisted";
    g.edges.forEach((e) => {
      if (!pos[e.from] || !pos[e.to]) return;
      const inner = group[e.from] === "suspect" && group[e.to] === "suspect";
      const line = svgEl("line", {
        x1: pos[e.from].x, y1: pos[e.from].y, x2: pos[e.to].x, y2: pos[e.to].y,
        stroke: bad(e.from) || bad(e.to) ? "#D32F2F" : "#9CA3AF", "stroke-width": Math.min(3, 1 + e.amount_eth / 6), opacity: 0.75,
      });
      if (inner) line.setAttribute("stroke-dasharray", "5 5");
      svg.appendChild(line);
    });
    g.nodes.forEach((n) => {
      const p = pos[n.id];
      if (!p) return;
      const r = n.group === "creator" ? 26 : n.id === lay.hub ? 22 : n.group === "suspect" ? 13 : n.group === "blacklisted" ? 12 : 10;
      const c = svgEl("circle", { cx: p.x, cy: p.y, r: r, fill: COLORS[n.group] });
      const t = svgEl("title", {});
      t.textContent = n.id;
      c.appendChild(t);
      svg.appendChild(c);
      const label = n.group === "creator" ? "Chiến dịch " + id : n.id === lay.hub ? "Ví mẹ " + Api.short(n.id) : null;
      if (label) {
        const tx = svgEl("text", { x: p.x, y: p.y + r + 18, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: "#0B1F3A", "font-family": "Inter, Arial, sans-serif" });
        tx.textContent = label;
        svg.appendChild(tx);
      }
    });
    box.appendChild(svg);
  }

  function renderFeatured(r) {
    const id = r.camp.campaign_id, k = r.risk, lv = LEVELS[k.risk_level], g = r.graph;
    $("rkTitle").textContent = "Điểm rủi ro " + id;
    const sc = $("rkScore");
    sc.textContent = k.risk_score;
    sc.style.color = lv.color;
    $("rkMarker").style.left = Math.max(0, Math.min(98, k.risk_score)) + "%";
    const n = k.suspicious_wallets.length;
    $("rkNote").textContent = (n ? n + " ví bị đánh dấu nghi vấn" : "Không có ví nào bị đánh dấu nghi vấn") + ", xếp mức " + k.risk_level + ".";
    $("gpTitle").textContent = "Đồ thị ví – Chiến dịch " + id;
    $("gpLink").href = "graph.html?id=" + encodeURIComponent(id);
    if (g) {
      drawPreview(g, id);
      $("gpStats").textContent = "";
      const s1 = el("span", null, "Ví nghi vấn: "), b1 = el("b", null, n + " / " + g.nodes.length);
      const s2 = el("span", null, "Tiền từ ví nghi vấn: "), b2 = el("b", null, fmt(badMoneyOf(g)) + " ETH");
      s1.appendChild(b1); s2.appendChild(b2);
      $("gpStats").appendChild(s1); $("gpStats").appendChild(s2);
    } else {
      $("gpBox").textContent = "Không tải được đồ thị.";
    }
  }

  /* ---------- luồng chính ---------- */
  async function load() {
    showList("Đang tải danh sách chiến dịch…");
    try {
      const list = await Api.listCampaigns();
      const risks = await pool(list, (c) => Api.predict(c.campaign_id), POOL);
      const rows = list.map((c, i) => ({ camp: c, risk: risks[i] })).filter((r) => r.risk);
      if (rows.length < list.length) console.warn("[home] " + (list.length - rows.length) + " chiến dịch không chấm được điểm");
      rows.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
      renderStats(list.length, rows);
      const shown = rows.slice(0, MAX_ROWS);
      await Promise.all(shown.map((r) => graphOf(r.camp.campaign_id).then((g) => { r.graph = g; }).catch(() => {})));
      renderRows(shown, list.length);
      if (shown[0]) renderFeatured(shown[0]);
    } catch (e) {
      showList("Không tải được dữ liệu: " + e.message, true);
    }
  }

  document.addEventListener("DOMContentLoaded", () => { Api.onMode(renderMode); load(); });
})();