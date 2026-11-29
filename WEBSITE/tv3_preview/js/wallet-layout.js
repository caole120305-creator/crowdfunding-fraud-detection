/* wallet-layout.js – Tính vị trí các ví theo bố cục chuẩn (dùng chung cho đồ thị).
   Ví nghi vấn bên trái (ví mẹ ở giữa, ví con xếp cung), chiến dịch ở giữa,
   ví bình thường xếp cung bên phải, ví đen ở phía trên.
   Dùng: const { pos, hub } = WalletLayout.compute(graph)  // graph theo schema.json */
(function (global) {
  "use strict";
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
  function compute(g) {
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
  global.WalletLayout = { compute: compute };
})(window);