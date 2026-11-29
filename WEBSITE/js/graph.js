/* ==========================================================
   graph.js – Trang Đồ thị ví (Vis.js)
   Cần: vis-network, js/mock-data.js, js/api.js
   Dữ liệu: Api.predict(id) → RiskScore, Api.graph(id) → Graph (theo schema.json)
   ========================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = (n) => Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 2 });

  const GROUPS = {
    creator:     { label: "Chủ dự án",      color: "#155EEF", border: "#0B3FA8", shape: "dot" },
    donor:       { label: "Người đóng góp", color: "#6B7280", border: "#4B5563", shape: "dot" },
    suspect:     { label: "Ví nghi vấn",    color: "#D32F2F", border: "#B71C1C", shape: "dot" },
    blacklisted: { label: "Ví đen",         color: "#F59E0B", border: "#8A4B00", shape: "dot" },
  };
  const LEVELS = {
    HIGH:   { cls: "red", text: "HIGH · Khóa rút tiền", note: "Vượt ngưỡng 80: Smart Contract khóa rút tiền." },
    MEDIUM: { cls: "amb", text: "MEDIUM · Theo dõi",    note: "Chưa vượt ngưỡng khóa, cần theo dõi." },
    LOW:    { cls: "grn", text: "LOW · An toàn",        note: "Cho phép rút tiền bình thường." },
  };

  const state = { id: null, risk: null, graph: null, groupOf: {}, filter: "all" };
  let network = null;
  let layoutMode = "fixed"; // "fixed" = bố cục chuẩn (giống trang chủ), "force" = tự giãn

  /* ---------- tiện ích ---------- */
  function walletStats(id) {
    let out = 0, inn = 0, tx = 0;
    state.graph.edges.forEach((e) => {
      if (e.from === id) { out += e.amount_eth; tx += e.tx_count; }
      if (e.to === id) { inn += e.amount_eth; tx += e.tx_count; }
    });
    return { out, inn, tx };
  }
  const isBad = (id) => state.groupOf[id] === "suspect" || state.groupOf[id] === "blacklisted";

  function showState(msg, retry) {
    const box = $("graphState");
    box.textContent = msg || "";
    box.hidden = !msg;
    if (msg && retry) {
      const b = el("button", "sb g-sm", "Thử lại");
      b.type = "button";
      b.addEventListener("click", () => load(state.id));
      box.appendChild(document.createElement("br"));
      box.appendChild(b);
    }
  }

  /* ---------- hiển thị ---------- */
  function renderMode(mode) {
    const b = $("modeBadge");
    b.hidden = false;
    b.className = "g-mode " + (mode === "api" ? "ok" : "warn");
    b.textContent = mode === "api" ? "● Đang dùng API của TV1 (" + Api.CONFIG.API_BASE + ")"
      : mode === "mock" ? "Dữ liệu mock – thêm ?mock=0 vào địa chỉ để dùng API thật"
      : "API chưa chạy → đang dùng dữ liệu mock";
  }

  function renderRisk() {
    const r = state.risk, lv = LEVELS[r.risk_level];
    $("riskScore").textContent = r.risk_score;
    $("riskScore").className = "g-score-num " + lv.cls;
    const badge = $("riskBadge");
    badge.className = "bd " + lv.cls;
    badge.textContent = lv.text;
    $("riskNote").textContent = lv.note;
    $("riskTime").textContent = "Tính lúc " + r.computed_at.replace("T", " ");
    const g = state.graph;
    $("stSuspect").textContent = r.suspicious_wallets.length + " / " + g.nodes.length;
    $("stEdges").textContent = g.edges.length;
    $("stAmount").textContent = fmt(g.edges.reduce((s, e) => s + e.amount_eth, 0)) + " ETH";
    $("stTx").textContent = g.edges.reduce((s, e) => s + e.tx_count, 0);
  }

  function renderFilters() {
    const count = (f) => state.graph.nodes.filter((n) => f(n.group)).length;
    const n = {
      all: state.graph.nodes.length,
      suspect: count((g) => g === "suspect" || g === "blacklisted"),
      blacklisted: count((g) => g === "blacklisted"),
      donor: count((g) => g === "donor"),
    };
    document.querySelectorAll("#filters .chip").forEach((c) => {
      c.textContent = c.dataset.label + " (" + n[c.dataset.filter] + ")";
      c.classList.toggle("on", c.dataset.filter === state.filter);
    });
  }

  function visibleIds() {
    const g = state.graph, f = state.filter;
    if (f === "all") return null;
    const primary = { suspect: ["suspect", "blacklisted"], blacklisted: ["blacklisted"], donor: ["donor"] }[f];
    const ids = new Set(g.nodes.filter((n) => n.group === "creator" || primary.indexOf(n.group) >= 0).map((n) => n.id));
    if (f === "blacklisted") g.edges.forEach((e) => { if (ids.has(e.from)) ids.add(e.to); if (ids.has(e.to)) ids.add(e.from); });
    return ids;
  }

  /* ---------- bố cục chuẩn (giống sơ đồ ở trang chủ) ----------
     ví nghi vấn ở bên trái (ví mẹ ở giữa, các ví con xếp cung quanh nó),
     chiến dịch ở giữa, ví bình thường xếp cung bên phải, ví đen ở phía trên */
  function arc(cx, cy, r, n, fromDeg, toDeg) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const deg = n === 1 ? (fromDeg + toDeg) / 2 : fromDeg + ((toDeg - fromDeg) * i) / (n - 1);
      const a = (deg * Math.PI) / 180;
      pts.push({ x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
    }
    return pts;
  }
  function rings(cx, cy, r0, step, perRing, n, fromDeg, toDeg) {
    const out = [];
    for (let k = 0, left = n; left > 0; k++) {
      const m = Math.min(perRing, left);
      out.push.apply(out, arc(cx, cy, r0 + step * k, m, fromDeg, toDeg));
      left -= m;
    }
    return out;
  }
  function computeLayout(g) {
    const pos = {};
    const by = (grp) => g.nodes.filter((n) => n.group === grp).map((n) => n.id);
    const creators = by("creator"), suspects = by("suspect"), blacks = by("blacklisted"), donors = by("donor");
    creators.forEach((id, i) => { pos[id] = { x: 0, y: i * 90 }; });
    // ví mẹ = ví nghi vấn chuyển tiền cho từ 2 ví nghi vấn khác trở lên
    const sset = new Set(suspects), outTo = {};
    g.edges.forEach((e) => { if (sset.has(e.from) && sset.has(e.to)) outTo[e.from] = (outTo[e.from] || 0) + 1; });
    const hub = Object.keys(outTo).filter((id) => outTo[id] >= 2).sort((a, b) => outTo[b] - outTo[a])[0] || null;
    if (hub) {
      pos[hub] = { x: -330, y: 0 };
      const kids = suspects.filter((id) => id !== hub);
      rings(-330, 0, 190, 100, 7, kids.length, 100, 260).forEach((p, i) => { pos[kids[i]] = p; });
    } else {
      suspects.forEach((id, i) => { pos[id] = { x: -300, y: (i - (suspects.length - 1) / 2) * 90 }; });
    }
    blacks.forEach((id, i) => { pos[id] = { x: -140 + i * 80, y: -250 }; });
    rings(0, 0, 300, 90, 9, donors.length, -45, 45).forEach((p, i) => { pos[donors[i]] = p; });
    return { pos: pos, hub: hub };
  }

  const PHYSICS = { solver: "forceAtlas2Based", forceAtlas2Based: { gravitationalConstant: -70, springLength: 120 }, stabilization: { iterations: 200 } };
  const fitView = () => network && network.fit({ maxZoomLevel: 1.15, animation: { duration: 350, easingFunction: "easeInOutQuad" } });

  function drawNetwork() {
    const g = state.graph, ids = visibleIds();
    const lay = computeLayout(g), fixed = layoutMode === "fixed";
    const nodes = g.nodes.filter((n) => !ids || ids.has(n.id)).map((n) => {
      const w = walletStats(n.id);
      const nd = {
        id: n.id, group: n.group,
        size: n.group === "creator" ? 26 : n.id === lay.hub ? 22 : n.group === "suspect" ? 13 : n.group === "blacklisted" ? 12 : 10,
        label: n.group === "creator" ? "Chiến dịch " + state.id
          : n.id === lay.hub ? "Ví mẹ " + Api.short(n.id)
          : n.group === "blacklisted" ? Api.short(n.id) + " (đen)" : undefined,
        title: n.id + "\n" + GROUPS[n.group].label + "\nGửi: " + fmt(w.out) + " ETH · Nhận: " + fmt(w.inn) + " ETH",
      };
      if (fixed && lay.pos[n.id]) { nd.x = lay.pos[n.id].x; nd.y = lay.pos[n.id].y; }
      return nd;
    });
    const edges = g.edges.filter((e) => !ids || (ids.has(e.from) && ids.has(e.to))).map((e) => {
      const bad = isBad(e.from) || isBad(e.to);
      const inner = state.groupOf[e.from] === "suspect" && state.groupOf[e.to] === "suspect";
      const col = bad ? "#D32F2F" : "#9CA3AF";
      return {
        from: e.from, to: e.to,
        width: Math.min(3, 1 + e.amount_eth / 6),
        dashes: inner ? [5, 5] : false,
        title: e.from + " → " + e.to + "\n" + fmt(e.amount_eth) + " ETH · " + e.tx_count + " giao dịch",
        color: { color: col, hover: col, highlight: "#0B1F3A", inherit: false, opacity: bad ? 0.7 : 0.9 },
      };
    });

    if (!network) {
      const groups = {};
      Object.keys(GROUPS).forEach((k) => {
        const c = GROUPS[k].color;
        groups[k] = { shape: "dot", color: { background: c, border: c, hover: { background: c, border: "#0B1F3A" }, highlight: { background: c, border: "#0B1F3A" } } };
      });
      network = new vis.Network($("network"), { nodes: nodes, edges: edges }, {
        groups: groups,
        nodes: { shape: "dot", borderWidth: 0, borderWidthSelected: 3, font: { size: 13, face: "Inter, Arial, sans-serif", color: "#0B1F3A", strokeWidth: 4, strokeColor: "#FAFAFA" } },
        edges: { smooth: false, arrows: { to: { enabled: false } }, hoverWidth: 1.5, selectionWidth: 2 },
        physics: fixed ? false : PHYSICS,
        interaction: { hover: true, tooltipDelay: 120, zoomView: false, hoverConnectedEdges: true, selectConnectedEdges: true },
      });
      network.on("click", (p) => { if (p.nodes.length) selectWallet(p.nodes[0], false); });
      network.on("stabilized", fitView);
    } else {
      network.setOptions({ physics: fixed ? false : PHYSICS });
      network.setData({ nodes: nodes, edges: edges });
    }
    if (fixed) requestAnimationFrame(fitView);
    setLayoutLabel();
  }

  function setLayoutLabel() { $("btnLayout").textContent = "Bố cục: " + (layoutMode === "fixed" ? "Chuẩn" : "Force"); }

  function selectWallet(id, focus) {
    const g = state.groupOf[id];
    if (!g) return;
    const w = walletStats(id);
    $("selAddr").textContent = Api.short(id);
    $("selAddr").title = id;
    const b = $("selGroup");
    b.textContent = GROUPS[g].label + " (" + g + ")";
    b.className = "bd " + (g === "suspect" ? "red" : g === "blacklisted" ? "amb" : g === "creator" ? "blu" : "g-gray");
    $("selOut").textContent = fmt(w.out) + " ETH";
    $("selIn").textContent = fmt(w.inn) + " ETH";
    $("selTx").textContent = w.tx;
    if (network) {
      try { network.selectNodes([id]); if (focus) network.focus(id, { scale: 1.2, animation: true }); } catch (e) { /* ví đang bị lọc ẩn */ }
    }
  }

  function renderTable() {
    const box = $("walletRows");
    box.textContent = "";
    const list = state.risk.suspicious_wallets;
    if (!list.length) { box.appendChild(el("div", "m g-empty", "Không có ví nào bị đánh dấu nghi vấn.")); return; }
    list.forEach((id) => {
      const w = walletStats(id), g = state.groupOf[id] || "suspect";
      const row = el("button", "g-row");
      row.type = "button";
      row.appendChild(el("span", "g-mono", Api.short(id)));
      row.appendChild(el("span", "bd " + (g === "blacklisted" ? "amb" : "red"), g));
      row.appendChild(el("span", null, fmt(w.out) + " ETH"));
      row.appendChild(el("span", null, String(w.tx)));
      row.addEventListener("click", () => selectWallet(id, true));
      box.appendChild(row);
    });
  }

  function renderBars() {
    const box = $("groupBars");
    box.textContent = "";
    const total = state.graph.nodes.length || 1;
    Object.keys(GROUPS).forEach((k) => {
      const n = state.graph.nodes.filter((x) => x.group === k).length;
      const line = el("div", "g-bar");
      const top = el("div", "g-bar-top");
      top.appendChild(el("span", null, GROUPS[k].label));
      top.appendChild(el("b", null, String(n)));
      const track = el("div", "g-track"), fill = el("div", "g-fill");
      fill.style.width = Math.round((n / total) * 100) + "%";
      fill.style.background = GROUPS[k].color;
      track.appendChild(fill);
      line.appendChild(top);
      line.appendChild(track);
      box.appendChild(line);
    });
  }

  function renderLatency() {
    const s = Api.stats;
    $("latency").textContent = s.roundTripMs == null ? "" :
      "Độ trễ lần gọi gần nhất: " + s.roundTripMs + " ms" + (s.serverMs != null ? " (xử lý ở server: " + s.serverMs + " ms)" : "");
  }

  /* ---------- luồng chính ---------- */
  async function load(id) {
    state.id = id;
    showState("Đang tải đồ thị…");
    try {
      const [risk, graph] = await Promise.all([Api.predict(id), Api.graph(id)]);
      state.risk = risk;
      state.graph = graph;
      state.groupOf = {};
      graph.nodes.forEach((n) => { state.groupOf[n.id] = n.group; });
      showState("");
      renderRisk(); renderFilters(); drawNetwork(); renderTable(); renderBars(); renderLatency();
      const creator = graph.nodes.find((n) => n.group === "creator");
      selectWallet(risk.suspicious_wallets[0] || (creator && creator.id), false);
    } catch (e) {
      showState("Không tải được dữ liệu: " + e.message, true);
    }
  }

  async function init() {
    Api.onMode(renderMode);
    $("filters").addEventListener("click", (ev) => {
      const c = ev.target.closest(".chip");
      if (!c || !state.graph) return;
      state.filter = c.dataset.filter;
      renderFilters(); drawNetwork();
    });
    $("campaignSelect").addEventListener("change", (ev) => {
      state.filter = "all";
      history.replaceState(null, "", "?id=" + ev.target.value);
      load(ev.target.value);
    });
    $("btnRefresh").addEventListener("click", () => load(state.id));
    $("btnZoomIn").addEventListener("click", () => network && network.moveTo({ scale: network.getScale() * 1.25, animation: true }));
    $("btnZoomOut").addEventListener("click", () => network && network.moveTo({ scale: network.getScale() / 1.25, animation: true }));
    $("btnLayout").addEventListener("click", () => {
      if (!network || !state.graph) return;
      layoutMode = layoutMode === "fixed" ? "force" : "fixed";
      drawNetwork();
    });
    try {
      const list = await Api.listCampaigns();
      const sel = $("campaignSelect");
      list.forEach((c) => { const o = el("option", null, c.campaign_id + " · " + Api.meta(c.campaign_id).title); o.value = c.campaign_id; sel.appendChild(o); });
      const wanted = new URLSearchParams(location.search).get("id");
      const id = list.some((c) => c.campaign_id === wanted) ? wanted : list[0].campaign_id;
      sel.value = id;
      await load(id);
    } catch (e) {
      showState("Không tải được danh sách chiến dịch: " + e.message, true);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
