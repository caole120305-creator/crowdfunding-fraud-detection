/* ==========================================================
   mock-data.js – Dữ liệu mô phỏng đúng schema.json (RiskScore, Graph)
   Không chứa scenario / is_fraud (đúng quy ước: chỉ dùng để huấn luyện).
   ========================================================== */
(function (global) {
  "use strict";

  // Tên hiển thị: API của TV1 chưa trả title nên frontend tự giữ bảng này.
  const META = {
    C001: { title: "Quỹ Mái Ấm Miền Trung" },
    C002: { title: "EcoBottle – Chai nước tái chế" },
    C003: { title: "Sách cho em vùng cao" },
  };

  // cấu hình riêng (không đưa ra ngoài): wash = có cụm ví thông đồng, blacklisted = nhận tiền từ ví đen
  const CFG = {
    C001: { creator: "0x3fa9c1b2", goal: 50, donors: 3, wash: true,  blacklisted: false },
    C002: { creator: "0x2bd4e810", goal: 20, donors: 4, wash: false, blacklisted: true  },
    C003: { creator: "0x61ae07c3", goal: 10, donors: 6, wash: false, blacklisted: false },
  };
  const DONORS = ["0x77cda210", "0x88ac10e5", "0x4c0de9a1", "0x6e2bc4a8", "0x41fe9bd2", "0xd9a103fc"];
  const BLACKLISTED = "0xb1ac77e0";
  const MOTHER = "0x7be10c4d";
  const KIDS = ["0x91ac03de", "0x55f2b7a1", "0xa09c3e46", "0x3ad012b9", "0xe77190ca"];

  // chiến dịch đã bị "mô phỏng tấn công" – lưu vào localStorage để các trang (đồ thị, cảnh báo, trang chủ) thấy cùng kết quả
  const KEY = "crowdtrust.attacked";
  const attacked = new Set((function () { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } })());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Array.from(attacked))); } catch (e) { /* bỏ qua */ } };

  const levelOf = (s) => (s > 80 ? "HIGH" : s > 40 ? "MEDIUM" : "LOW");
  const now = () => new Date().toISOString().slice(0, 19);
  const fail = (msg) => { const e = new Error(msg); e.status = 404; return e; };
  const cfgOf = (id) => { if (!CFG[id]) throw fail("Không có chiến dịch " + id); return CFG[id]; };

  function buildGraph(id) {
    const c = cfgOf(id);
    const wash = c.wash || attacked.has(id);
    const nodes = [{ id: c.creator, group: "creator" }];
    const edges = [];
    const edge = (from, to, amount, tx) => edges.push({ from, to, amount_eth: amount, tx_count: tx });
    DONORS.slice(0, c.donors).forEach((d, i) => {
      nodes.push({ id: d, group: "donor" });
      edge(d, c.creator, +(0.2 + 0.15 * i).toFixed(2), 1 + (i % 2));
    });
    if (c.blacklisted) { nodes.push({ id: BLACKLISTED, group: "blacklisted" }); edge(BLACKLISTED, c.creator, 5, 1); }
    if (wash) {
      nodes.push({ id: MOTHER, group: "suspect" });
      KIDS.forEach((k, i) => {
        nodes.push({ id: k, group: "suspect" });
        edge(MOTHER, k, 8, 1);
        edge(k, c.creator, +(7.5 - 0.1 * i).toFixed(1), 3);
      });
    }
    nodes.forEach((n) => { n.label = n.id.slice(0, 6) + "..."; });
    return { campaign_id: id, nodes, edges };
  }

  function predict(id) {
    const g = buildGraph(id);
    const bad = g.nodes.filter((n) => n.group === "suspect" || n.group === "blacklisted").map((n) => n.id);
    const hasWash = g.nodes.some((n) => n.group === "suspect");
    const hasBL = g.nodes.some((n) => n.group === "blacklisted");
    const score = hasWash ? 92 : hasBL ? 67 : 12;
    return { campaign_id: id, risk_score: score, risk_level: levelOf(score), suspicious_wallets: bad, computed_at: now() };
  }

  global.CrowdMock = {
    META,
    health: () => ({ status: "ok", campaigns: Object.keys(CFG).length, threshold: 80 }),
    listCampaigns: () => Object.keys(CFG).map((id) => ({ campaign_id: id, creator_wallet: CFG[id].creator, goal_eth: CFG[id].goal })),
    predict,
    graph: buildGraph,
    // Đề xuất định dạng: { campaign_id, before: RiskScore, after: RiskScore } – chờ TV1 chốt
    simulateSybil(id) {
      const before = predict(id);
      attacked.add(id);
      save();
      return { campaign_id: id, before, after: predict(id) };
    },
    reset: () => { attacked.clear(); save(); },
  };
})(window);