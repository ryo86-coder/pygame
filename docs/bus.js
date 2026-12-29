"use strict";
// ===== 路線バス運行シミュレーター =====
// ドライビングシミュレーター (index.html) の ISUZU ERGA のデータ (data.json) とエンジン音・効果音 (snd/)、
// タッチ操作 (ハンドル・縦バーのペダル) を使い、街を three.js の 3D で作ったもの。
// 座標: x = 東, z = 南, 向き th = 北から時計回り。進行方向 = (sin th, -cos th)。道は左側通行。
const VER = "2026-12-30c";
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function showErr(e) { const d = $("err"); d.style.display = "block"; d.textContent = "エラー: " + (e && e.message || e); console.error(e); }
addEventListener("error", e => showErr(e.error || e.message));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // 街は毎回同じ形
const pick = a => a[Math.floor(rnd() * a.length)];

// ---------- 街の形: 碁盤の目。外周の四隅だけ大きなカーブ ----------
const X = [0, 250, 520, 780, 3300], AP = X[4] - 2100, Z = [0, 250, 520, 760, 1010, 1260], JM = 5;
const HW = 4.6, LANE = 2.2, RC = 14, RBIG = 90, RH = 110;   // 道の半幅 / 車線の中心 / 縁石の角の丸み / 外周カーブの半径
const LINE = 20, XW0 = 14.6, XW1 = 18.2;            // 交差点の中心から停止線 / 横断歩道まで
// 大通り (片側 2 車線): 南北 2 本、東西 3 本。東西の北 2 本は、そのまま高速道路になる。HA = 半幅、LA = 歩道側の車線、LI = 中央側の車線
const WX = [1, 2, 4], WZ = [1, 2, 3], HA = 7.8, LA = 5.4, LI = 2.1;
const hwI = i => WX.includes(i) ? HA : HW, hwJ = j => WZ.includes(j) ? HA : HW;                          // 南北の道 i / 東西の道 j の半幅
const hwD = (d, i, j) => Math.abs(d[0]) > 0.5 ? hwJ(j) : hwI(i), offD = (d, i, j) => (Math.abs(d[0]) > 0.5 ? hwI(i) : hwJ(j)) - HW;   // 向き d で走る道の半幅 / 交わる道が広い分、停止線を下げる量
const nodeAt = (i, j) => (i >= 0 && i < 4 && j >= 0 && j <= JM) || (i === 4 && (j === 1 || j === 2));   // i = 4 は高速道路の先の空港
const isCorner = (i, j) => i === 4 || ((i === 0 || i === 3) && (j === 0 || j === JM)), cornerR = i => i === 4 ? RH : RBIG;
const HX0 = 900, HX1 = 1750 + AP, GATE = 870;           // 高速道路の区間 (制限 100 km/h) と料金所の位置
const LC = 60, LHW = 100, limAt = x => SHU ? CO.lim : x > HX0 && x < HX1 ? LHW : LC;
function sdRR(px, pz, x0, z0, x1, z1, r) {         // 角丸四角形までの距離 (内側は負)。r = [左上, 右上, 右下, 左下]
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dx = px - cx, dz = pz - cz;
  const rr = dz < 0 ? (dx < 0 ? r[0] : r[1]) : (dx < 0 ? r[3] : r[2]);
  const qx = Math.abs(dx) - (x1 - x0) / 2 + rr, qz = Math.abs(dz) - (z1 - z0) / 2 + rr;
  return Math.min(Math.max(qx, qz), 0) + Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - rr;
}
const BLOCKS = [];
for (let i = 0; i < 3; i++) for (let j = 0; j < JM; j++) {
  const big = RBIG - HW;
  BLOCKS.push({ i, j, x0: X[i] + hwI(i), x1: X[i + 1] - hwI(i + 1), z0: Z[j] + hwJ(j), z1: Z[j + 1] - hwJ(j + 1),
    r: [i === 0 && j === 0 ? big : RC, i === 2 && j === 0 ? big : RC, i === 2 && j === JM - 1 ? big : RC, i === 0 && j === JM - 1 ? big : RC] });
}
const OUT = { x0: X[0] - HW, x1: X[3] + HW, z0: Z[0] - HW, z1: Z[JM] + HW, r: [RBIG + HW, RBIG + HW, RBIG + HW, RBIG + HW] };
BLOCKS.push({ i: 3, j: 1, x0: X[3] + HW, x1: X[4] - HA, z0: Z[1] + HA, z1: Z[2] - HA, r: [RC, RH - HA, RH - HA, RC] });
const HR = { x0: X[3] - HW, x1: X[4] + HA, z0: Z[1] - HA, z1: Z[2] + HA, r: [1, RH + HA, RH + HA, 1] };
const sdB = (b, x, z) => sdRR(x, z, b.x0, b.z0, b.x1, b.z1, b.r);
function roadDist(x, z) {                          // 一番近い縁石までの距離 (道の上なら正)
  if (SHU) return shRoad(x, z);
  let d = Math.max(-sdB(OUT, x, z), -sdB(HR, x, z));
  const ex = OUT.x1, dz = Math.max(HR.z0 - z, z - HR.z1); if (x > ex && x < ex + RC && dz > 0 && dz < RC) d = Math.max(d, Math.hypot(ex + RC - x, RC - dz) - RC);   // 高速の入口の角
  for (const b of BLOCKS) d = Math.min(d, sdB(b, x, z));
  return d;
}

// ---------- 信号: 青 → 黄 → 右折矢印 → 黄 → 全赤 ----------
const HALF = 27.5, CYC = HALF * 2;
let simT = 0;                                      // シミュレーションの時計 (秒)
function phase(i, j, axis) { return ((simT + (i * 13 + j * 21) - axis * HALF) % CYC + CYC) % CYC; }   // axis 0 = 南北, 1 = 東西
function sig(i, j, axis) { const p = phase(i, j, axis); return p < 15 ? "g" : p < 18.5 ? "y" : p < 24 ? "a" : p < 25.5 ? "y" : "r"; }

// ---------- 車線の経路: 交差点を順に並べると、車線の中心を通る道筋を作る ----------
const STEP = 0.5;
let PULL = 0.75;
function buildPath(nodes, closed, stops, inner) {
  const n = nodes.length, P = nodes.map(([i, j]) => [X[i], Z[j]]), raw = [];
  const dir = k => { const a = P[k % n], b = P[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const left = d => [d[1], -d[0]], push = (x, z) => raw.push([x, z]), sigs = [], turns = [];
  // 大通りでは、右折の手前で中央側の車線へ移る。inner = ほかの車のうち、中央側を走るもの
  const E = closed ? n : n - 1, wide = [], turnK = [], la = [], lb = [], crs = (a, b) => a[0] * b[1] - a[1] * b[0];
  for (let e = 0; e < E; e++) { wide[e] = hwD(dir(e), ...nodes[e]) > HW; const c = !closed && e === E - 1 ? 0 : crs(dir(e), dir((e + 1) % n)); turnK[e] = isCorner(...nodes[(e + 1) % n]) ? 0 : c > 0.5 ? 1 : c < -0.5 ? -1 : 0; lb[e] = !wide[e] ? LANE : turnK[e] === 1 || (inner && turnK[e] === 0) ? LI : LA; }
  for (let e = 0; e < E; e++) { const q = closed ? (e - 1 + n) % n : e - 1; la[e] = !wide[e] ? LANE : q >= 0 && wide[q] && turnK[q] === 0 ? lb[q] : LA; }
  const change = e => { if (la[e] === lb[e]) return; const d = dir(e), l = left(d), b = P[(e + 1) % n], a = P[e], len = Math.hypot(b[0] - a[0], b[1] - a[1]); let d0 = 98, d1 = 50; for (const st of stops || []) if (st.e === e) { const m = (1 - st.t) * len; if (m < 125) { d0 = Math.min(98, m - 2); d1 = Math.max(30, d0 - 46); } }
    for (let q = 0; q <= 12; q++) { const u = q / 12, w = lerp(la[e], lb[e], smooth(u)), dd = lerp(d0, d1, u); push(b[0] - d[0] * dd + l[0] * w, b[1] - d[1] * dd + l[1] * w); } };
  if (!closed) { const d = dir(0), l = left(d); push(P[0][0] + l[0] * la[0], P[0][1] + l[1] * la[0]); }
  for (let k = closed ? 0 : 1; k < (closed ? n : n - 1); k++) {
    const d1 = dir((k - 1 + n) % n), d2 = dir(k), l1 = left(d1), l2 = left(d2), p = P[k], [ni, nj] = nodes[k], cr = d1[0] * d2[1] - d1[1] * d2[0];
    change((k - 1 + n) % n); const L1 = lb[(k - 1 + n) % n], L2 = la[k % n], of = offD(d1, ni, nj);
    const corner = isCorner(ni, nj), turn = cr > 0.5 ? 1 : cr < -0.5 ? -1 : 0;   // 1 = 右折
    if (!corner) sigs.push({ i: ni, j: nj, axis: Math.abs(d1[0]) > 0.5 ? 1 : 0, turn, d1, d2, p, w1: hwD(d1, ni, nj), w2: hwD(d2, ni, nj), o2: offD(d2, ni, nj), pt: [p[0] - d1[0] * (LINE + of) + l1[0] * L1, p[1] - d1[1] * (LINE + of) + l1[1] * L1] });
    if (!turn) { push(p[0] + l1[0] * L1, p[1] + l1[1] * L1); continue; }
    const q = [p[0] + l1[0] * L1 + l2[0] * L2, p[1] + l1[1] * L1 + l2[1] * L2], r = corner ? cornerR(ni) + turn * L1 : turn < 0 ? 18 : 20;
    const c = [q[0] - d1[0] * r + d2[0] * r, q[1] - d1[1] * r + d2[1] * r], m = Math.ceil(r * 1.6 / 0.8);
    for (let a = 0; a <= m; a++) { const t = a / m * Math.PI / 2; push(c[0] - d2[0] * r * Math.cos(t) + d1[0] * r * Math.sin(t), c[1] - d2[1] * r * Math.cos(t) + d1[1] * r * Math.sin(t)); }
  }
  if (closed) raw.push(raw[0].slice()); else { const d = dir(n - 2), l = left(d); push(P[n - 1][0] + l[0] * lb[n - 2], P[n - 1][1] + l[1] * lb[n - 2]); }
  // 0.5 m おきに並べ直す
  const pts = []; let rest = 0;
  for (let k = 0; k + 1 < raw.length; k++) {
    const a = raw[k], b = raw[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue;
    let t = rest; for (; t < l; t += STEP) pts.push([lerp(a[0], b[0], t / l), lerp(a[1], b[1], t / l)]);
    rest = t - l;
  }
  const near = (x, z) => { let b = 0, bd = 1e9; for (let k = 0; k < pts.length; k++) { const d = (pts[k][0] - x) ** 2 + (pts[k][1] - z) ** 2; if (d < bd) { bd = d; b = k; } } return b * STEP; };
  const path = { pts, closed, gates: [], len: pts.length * STEP, sigs, stops: [] };
  const ths = () => { const m = pts.length; path.th = pts.map((_, k) => { const a = pts[closed ? (k - 1 + m) % m : Math.max(k - 1, 0)], b = pts[closed ? (k + 1) % m : Math.min(k + 1, m - 1)]; return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }); };
  ths();
  for (let k = 1; k < pts.length; k++) if ((pts[k - 1][0] - GATE) * (pts[k][0] - GATE) <= 0 && pts[k][0] !== pts[k - 1][0]) path.gates.push(k * STEP);
  for (const s of sigs) s.s = near(s.pt[0], s.pt[1]);
  // 停留所: 車線を縁石側に寄せる
  for (const st of stops || []) {
    const d = dir(st.e), l = left(d), a = P[st.e], b = P[st.e + 1], hw = hwD(d, ...nodes[st.e]);
    const x = lerp(a[0], b[0], st.t) + l[0] * hw, z = lerp(a[1], b[1], st.t) + l[1] * hw;
    path.stops.push({ name: st.name, yomi: st.yomi || st.name, x, z, d, l, th: Math.atan2(d[0], -d[1]), s: near(x, z) });
  }
  const pull = new Float32Array(pts.length);
  for (const st of path.stops) for (let k = 0; k < pts.length; k++) { const u = k * STEP - st.s; pull[k] = Math.max(pull[k], u < -8 ? smooth((u + 42) / 26) : 1 - smooth((u - 0) / 24)); }
  const th0 = path.th; for (let k = 0; k < pts.length; k++) if (pull[k] > 0) { pts[k][0] -= Math.cos(th0[k]) * PULL * pull[k]; pts[k][1] -= Math.sin(th0[k]) * PULL * pull[k]; }
  ths();
  path.k = path.th.map((t, k) => { const b = path.th[Math.min(k + 4, pts.length - 1)], a = path.th[Math.max(k - 4, 0)]; let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) / (8 * STEP); });
  return path;
}
function pathAt(p, s) {
  const m = p.pts.length; let k = Math.floor(s / STEP);
  k = p.closed ? ((k % m) + m) % m : clamp(k, 0, m - 1);
  return k;
}
// ---------- 首都高などの周回コース: 街とは別の場所 (z = 6000 のあたり) に作る。選んだときに 1 つだけ組み立てる ----------
// 中心線に沿った距離を s (m)、中心線から右への距離を o (左は負) とする。左側通行なので、時計回りなら左が外側
let SHU = false, SHL = [], CO = null, SC = null, PAS = [], SIGHTS = [], TUN = [], BRG = [], CUT = [], SHB = null, SHG = null, FFM = null;
const SHZ = 6000, SHW = 8.3, SHM = 0.6, SLA = 6.0, SLI = 2.6;      // 走行車線の外側の壁 / 中央の壁 / 左車線・右車線の中心
// 都心環状線 C1 の実際の道の形 (内回りの向き、約 25 m ごと)。© OpenStreetMap contributors (ODbL)
const C1P = "597,1205 614,1188 630,1170 645,1151 659,1132 673,1112 687,1093 702,1074 718,1056 735,1040 752,1023 770,1006 787,989 804,973 821,956 837,938 850,918 857,896 861,872 865,849 873,826 884,805 898,786 914,768 930,750 947,733 964,716 981,699 998,682 1015,665 1032,648 1049,632 1066,615 1083,598 1100,581 1117,564 1134,547 1151,530 1167,512 1182,493 1197,474 1211,455 1225,436 1239,416 1250,395 1259,373 1265,349 1270,326 1276,303 1282,279 1288,256 1296,234 1304,211 1311,188 1316,165 1319,141 1321,117 1322,93 1324,69 1329,46 1338,24 1348,2 1359,-19 1370,-41 1380,-62 1391,-84 1401,-106 1412,-127 1423,-148 1434,-170 1445,-191 1456,-212 1467,-234 1478,-255 1489,-276 1500,-298 1511,-319 1522,-340 1533,-362 1544,-383 1556,-404 1567,-425 1577,-447 1588,-468 1598,-490 1609,-511 1620,-533 1630,-555 1641,-576 1651,-598 1661,-620 1671,-641 1682,-663 1692,-685 1703,-706 1713,-728 1724,-749 1734,-771 1745,-792 1756,-814 1767,-835 1778,-856 1790,-877 1801,-898 1812,-920 1823,-941 1830,-964 1830,-987 1822,-1008 1805,-1024 1784,-1032 1760,-1033 1737,-1029 1713,-1025 1690,-1020 1666,-1016 1642,-1011 1619,-1007 1595,-1003 1572,-999 1548,-996 1524,-994 1500,-994 1476,-996 1452,-999 1429,-1003 1405,-1008 1382,-1013 1358,-1019 1335,-1024 1311,-1029 1288,-1034 1265,-1040 1242,-1047 1220,-1056 1200,-1068 1183,-1085 1170,-1105 1160,-1127 1151,-1149 1144,-1172 1136,-1195 1127,-1217 1118,-1239 1108,-1261 1095,-1281 1082,-1301 1068,-1321 1054,-1340 1041,-1360 1027,-1380 1012,-1398 996,-1417 979,-1433 960,-1447 939,-1460 918,-1471 897,-1483 876,-1494 854,-1504 832,-1512 809,-1519 786,-1526 763,-1533 740,-1541 717,-1548 694,-1553 670,-1559 647,-1564 623,-1569 600,-1575 577,-1582 556,-1593 537,-1607 519,-1623 502,-1639 484,-1656 466,-1671 445,-1683 424,-1694 402,-1703 380,-1713 359,-1724 338,-1737 318,-1750 298,-1764 277,-1775 255,-1783 231,-1787 208,-1789 184,-1789 160,-1789 136,-1789 112,-1789 88,-1790 64,-1792 40,-1797 17,-1801 -7,-1806 -31,-1809 -54,-1813 -78,-1816 -102,-1819 -126,-1821 -150,-1820 -173,-1815 -196,-1807 -218,-1798 -240,-1788 -262,-1778 -284,-1769 -306,-1759 -328,-1750 -350,-1740 -372,-1731 -394,-1721 -416,-1712 -438,-1702 -459,-1692 -481,-1681 -502,-1669 -523,-1658 -544,-1646 -565,-1635 -586,-1623 -607,-1612 -628,-1601 -650,-1590 -673,-1583 -696,-1579 -720,-1579 -744,-1580 -768,-1582 -792,-1585 -816,-1588 -839,-1591 -863,-1594 -887,-1595 -911,-1594 -935,-1590 -958,-1585 -982,-1580 -1005,-1575 -1029,-1570 -1052,-1564 -1074,-1556 -1095,-1544 -1112,-1528 -1125,-1509 -1134,-1486 -1139,-1463 -1144,-1440 -1149,-1416 -1153,-1392 -1157,-1369 -1162,-1345 -1166,-1322 -1171,-1298 -1175,-1275 -1180,-1251 -1184,-1227 -1189,-1204 -1193,-1180 -1197,-1157 -1202,-1133 -1206,-1109 -1211,-1086 -1217,-1063 -1223,-1039 -1228,-1016 -1233,-992 -1238,-969 -1242,-945 -1246,-922 -1250,-898 -1253,-874 -1256,-850 -1258,-826 -1259,-802 -1258,-779 -1254,-755 -1249,-732 -1241,-709 -1231,-687 -1221,-665 -1211,-644 -1200,-622 -1189,-601 -1177,-580 -1162,-561 -1146,-544 -1128,-529 -1108,-515 -1087,-503 -1066,-492 -1044,-481 -1023,-471 -1001,-460 -980,-449 -961,-435 -943,-418 -928,-400 -913,-381 -899,-362 -886,-342 -872,-322 -858,-303 -844,-283 -830,-264 -816,-244 -803,-224 -794,-202 -789,-179 -788,-155 -790,-131 -795,-108 -802,-85 -811,-63 -821,-41 -832,-20 -843,1 -855,23 -866,44 -877,65 -888,86 -900,107 -911,128 -923,149 -937,169 -952,188 -967,206 -982,225 -998,243 -1014,261 -1031,278 -1049,293 -1070,305 -1092,314 -1115,322 -1138,329 -1161,335 -1184,340 -1208,346 -1231,352 -1254,359 -1276,368 -1296,380 -1315,395 -1332,413 -1347,431 -1363,449 -1379,467 -1394,485 -1410,503 -1426,522 -1441,540 -1457,558 -1473,576 -1488,594 -1504,613 -1519,631 -1534,650 -1548,669 -1562,689 -1576,708 -1591,728 -1605,747 -1619,766 -1634,785 -1648,805 -1662,824 -1676,844 -1687,865 -1696,887 -1704,909 -1710,933 -1715,956 -1718,980 -1720,1004 -1723,1028 -1726,1052 -1729,1075 -1733,1099 -1737,1123 -1741,1146 -1746,1170 -1750,1193 -1755,1217 -1760,1240 -1765,1264 -1770,1287 -1775,1311 -1780,1334 -1785,1358 -1790,1381 -1795,1405 -1800,1428 -1804,1452 -1809,1475 -1814,1499 -1820,1522 -1828,1545 -1838,1566 -1849,1587 -1862,1608 -1875,1628 -1888,1648 -1900,1669 -1911,1690 -1919,1712 -1926,1735 -1931,1759 -1936,1782 -1940,1806 -1944,1830 -1947,1853 -1947,1877 -1943,1901 -1936,1924 -1928,1946 -1918,1968 -1908,1990 -1897,2011 -1887,2033 -1876,2054 -1864,2075 -1851,2095 -1836,2114 -1817,2128 -1796,2139 -1773,2145 -1750,2149 -1726,2153 -1702,2156 -1678,2159 -1654,2163 -1631,2166 -1607,2169 -1583,2174 -1560,2180 -1537,2187 -1514,2194 -1492,2202 -1469,2209 -1445,2214 -1422,2218 -1398,2221 -1374,2224 -1350,2226 -1326,2229 -1302,2231 -1279,2234 -1255,2236 -1231,2239 -1207,2241 -1183,2244 -1159,2248 -1136,2254 -1115,2264 -1095,2278 -1078,2294 -1063,2313 -1049,2332 -1034,2351 -1018,2369 -1000,2385 -980,2397 -958,2406 -935,2412 -911,2417 -888,2420 -864,2424 -840,2427 -816,2430 -792,2429 -769,2426 -746,2419 -724,2409 -703,2397 -682,2386 -660,2377 -637,2371 -613,2370 -590,2372 -566,2377 -542,2382 -519,2387 -495,2392 -472,2397 -449,2402 -425,2406 -401,2411 -378,2416 -354,2420 -331,2424 -307,2427 -283,2430 -259,2433 -235,2435 -211,2438 -188,2441 -164,2443 -140,2446 -116,2448 -92,2450 -68,2453 -44,2454 -20,2455 4,2455 28,2455 52,2456 76,2456 100,2455 123,2451 145,2442 162,2427 175,2407 181,2384 184,2360 184,2336 185,2312 186,2288 187,2264 188,2240 189,2216 189,2192 189,2168 189,2144 189,2120 189,2096 189,2072 189,2048 189,2024 189,2000 189,1976 189,1952 187,1929 183,1905 175,1883 165,1861 153,1840 143,1819 134,1796 131,1773 133,1749 140,1727 151,1705 163,1685 177,1665 190,1645 204,1625 217,1606 231,1586 244,1566 258,1546 271,1526 284,1506 297,1486 310,1466 324,1446 337,1426 350,1406 363,1386 376,1366 389,1345 403,1326 417,1306 434,1289 453,1275 474,1263 496,1255 519,1247 541,1238 563,1228 583,1216".split(" ").map(q => q.split(",").map(Number)), C1L = 13796;
const C1F = { pas: [["宝町PA", "たからちょうパーキングエリア", 2150], ["飯倉PA", "いいくらパーキングエリア", 9320]], tun: [[5309, 5496, "北の丸トンネル"], [5973, 7086, "千代田トンネル"], [7403, 8204, "霞が関トンネル"], [13542, 13780, "汐留トンネル"]], cut: [[60, 1860]],
  places: [[430, "銀座"], [1763, "京橋"], [2865, "江戸橋"], [3950, "神田橋"], [5039, "北の丸"], [6450, "三宅坂"], [7800, "霞が関"], [8900, "谷町"], [9500, "飯倉"], [10480, "一ノ橋"], [11300, "芝公園"], [12136, "浜崎橋"], [13175, "汐留"]],
  sights: [[1000, "銀座の掘割", "銀座の、掘割の道を走ります。"], [3050, "日本橋", "日本橋の上を通ります。"], [5150, "皇居と北の丸", "皇居のお堀のそばを通ります。"], [7403, "霞が関トンネル", "霞が関トンネルに入ります。", 8204], [10260, "東京タワー", "東京タワーが見えます。", 11150], [13200, "汐留のビル街", "汐留の、高層ビル街です。"]] };
const c1 = rev => { const L = C1L, f = s => rev ? L - s : s, r2 = a => a.map(([p, q, ...n]) => rev ? [L - q, L - p, ...n] : [p, q, ...n]).sort((a, b) => a[0] - b[0]);
  return { name: rev ? "首都高 C1 外回り" : "首都高 C1 内回り", say: rev ? "都心環状線、そとまわり" : "都心環状線、うちまわり", dir: rev ? "時計回り" : "反時計回り", km: 13.8, lim: 200, hy: [60, 135], sm: 25, cars: 1.7, toll: [1320, 2140], gy: -14, pts: () => rev ? C1P.slice().reverse() : C1P, pas: C1F.pas.map(p => [p[0], p[1], f(p[2])]).sort((a, b) => a[2] - b[2]), tun: r2(C1F.tun), cut: r2(C1F.cut), brg: [],
    sights: C1F.sights.map(q => [rev ? L - (q[3] || q[0]) : q[0], q[1], q[2]]), signs: (() => { const P = C1F.places.map(p => [f(p[0]), p[1]]).sort((a, b) => a[0] - b[0]), n = P.length; return P.map(([s, a], i) => [((s - 260) % L + L) % L, "↑ " + a, P[(i + 1) % n][1] + " " + P[(i + 2) % n][1]]).concat(C1F.pas.map(p => [f(p[2]) - 250, "P " + p[0] + "  250m", ""])); })(),
    tower: [-1139, 1820, 1.34], seas: [[260, 1950, 3600, 4600]], park: [[-470, -1040, 640, 500, 1], [-640, -1960, 330, 230, 0]], budo: [-732, -2041], river: rev ? [L - 4900, L - 2900] : [2900, 4900], nb: 1500, land: [-3400, -3300, 3300, 4600],
    low: (s, o, x, z) => Math.hypot(x + 1139, z - 1820) < 420, hi: (x, z) => Math.max(1 - Math.hypot(x - 300, z - 1500) / 900, 1 - Math.hypot(x - 1100, z + 700) / 1100, 1 - Math.hypot(x + 1700, z - 700) / 900, 0.12) }; };
const COURSES = {
  shuto: { name: "首都高 湾岸ツアー", say: "首都高、湾岸ツアー", dir: "時計回り", km: 6.3, lim: 200, hy: [60, 135], sm: 120, cars: 1, toll: [1320, 2140], gy: -14,
    pts: () => [[-40, 1000], [-60, 760], [40, 560], [0, 350], [90, 130], [320, 10], [560, 70], [790, -20], [1010, -90], [1240, -20], [1340, 190], [1400, 400], [1590, 540], [1800, 640], [2010, 740], [2190, 900], [2210, 1130], [2050, 1290], [1800, 1340], [1450, 1350], [1100, 1350], [750, 1350], [400, 1350], [120, 1240]],
    pas: [["箱崎PA", "はこざきパーキングエリア", 1690], ["芝浦PA", "しばうらパーキングエリア", 5330]], tun: [[1190, 1500, "霞が関トンネル"]], cut: [], brg: [[2960, 3340]],
    sights: [[640, "東京タワー", "左に、東京タワーが見えます。"], [1180, "霞が関トンネル", "霞が関トンネルに入ります。"], [2350, "高層ビル街", "高層ビルの間を走ります。"], [2960, "レインボーブリッジ", "レインボーブリッジを渡ります。"], [4460, "湾岸線の観覧車", "左に、海と観覧車が見えます。"]],
    signs: [[250, "都心環状線 外回り", "芝公園 / 銀座"], [980, "霞が関  出口 500m", "↑ 箱崎 銀座"], [1420, "P 箱崎PA  250m", ""], [2020, "↑ 銀座 汐留", "湾岸線 2km"], [2760, "↑ レインボーブリッジ", "お台場 有明"], [3480, "湾岸線", "↑ 芝浦 羽田"], [4300, "↑ 芝浦", "制限速度 200"], [5060, "P 芝浦PA  250m", ""], [5980, "↑ 都心環状線", "東京タワー 芝公園"]],
    tower: [760, -120, 1, 1], wheel: 4640, cranes: [3950, 4180, 5650, 5820], seas: [[-1400, 1500, 3700, 3200], [1500, 700, 2110, 1230], [1640, 420, 2700, 700]], nb: 760, land: [-1400, -1300, 3700, 2600],
    no: (x, z) => z > 1420 || (x > 1600 && z > 380 && z < 720), low: (s, o) => o < 0 && ((s > 430 && s < 860 && o > -190) || (s > 4350 && s < 4700)), hi: (x, z) => clamp((x - 700) / 700, 0, 1) * (z < 620 ? 1 : 0.3) },
  c1o: Object.assign(c1(true), {}), c1i: c1(false),
  kogen: { name: "高原スカイライン", say: "高原スカイライン", dir: "時計回り", km: 4.9, lim: 100, hy: [35, 75], sm: 40, cars: 0.45, toll: [520, 1040], gy: -0.5, hill: true,
    pts: () => [[0, 900], [-60, 720], [30, 560], [-70, 400], [20, 230], [150, 90], [330, 130], [450, 20], [620, -40], [730, 90], [880, 130], [1010, 10], [1180, 0], [1290, 130], [1230, 290], [1330, 420], [1480, 470], [1520, 640], [1400, 770], [1260, 850], [1240, 1010], [1100, 1130], [900, 1150], [650, 1150], [420, 1150], [190, 1110]],
    pas: [["展望台", "てんぼうだい", 765], ["みずうみ広場", "みずうみひろば", 4480]], tun: [], cut: [], brg: [], sights: [[1050, "白樺の林", "しらかばの林を、走ります。"], [1700, "山なみの景色", "山なみが、きれいに見えます。"], [2350, "連続カーブ", "ここから、カーブが続きます。"], [3750, "湖", "湖のそばを、走ります。"]],
    signs: [[495, "P 展望台  270m", ""], [900, "高原スカイライン", "みずうみ 3.5km"], [2300, "カーブ 連続", "速度注意"], [4210, "P みずうみ広場  270m", ""]], seas: [], lake: [620, 640, 300, 210], nb: 0, land: [-2600, -2600, 4200, 3800] } };
function mkSC(P, sm) {
  const n = P.length, raw = [], nq = n > 100 ? 10 : 60;
  for (let i = 0; i < n; i++) { const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; for (let q = 0; q < nq; q++) { const t = q / nq; raw.push([0, 1].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); } }
  const even = (R, st) => { const D = [0]; let L = 0; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); D.push(L); } const N = Math.round(L / st), o = []; let j = 0; for (let k = 0; k < N; k++) { const s = k * L / N; while (D[j + 1] < s) j++; const a = R[j], b = R[(j + 1) % R.length], t = (s - D[j]) / (D[j + 1] - D[j]); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } return [o, L]; };
  let c = even(raw, 2)[0]; for (let r = 0; r < sm; r++) c = c.map((p, i) => { const a = c[(i - 1 + c.length) % c.length], b = c[(i + 1) % c.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  const [p, L] = even(c, 1), N = p.length, at = i => p[((i % N) + N) % N], bb = [1e9, 1e9, -1e9, -1e9]; for (const q of p) { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); q[1] += SHZ; }
  const th = p.map((_, i) => { const a = at(i - 2), b = at(i + 2); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }), k = p.map((_, i) => { const d = th[(i + 5) % N] - th[(i - 5 + N) % N]; return Math.atan2(Math.sin(d), Math.cos(d)) / 10; });   // 曲がり具合 (右が正)
  const grid = new Map(); p.forEach(([x, z], i) => { const g = Math.floor(x / 32) + "," + Math.floor(z / 32); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(i); });
  return { p, N, L, th, k, grid, bb };
}
// コースを選ぶ: 前のコースの形を捨てて、新しく組み立てる
function useCourse(key) {
  if (CO && CO.key === key) return; if (SHG) { city.remove(SHG); SHG.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.keep && o.material !== plain) { if (o.material.map && !o.material.map.keep) o.material.map.dispose(); o.material.dispose(); } }); nightMats.splice(SHG.nm0, SHG.nm1 - SHG.nm0); SHG = null; }
  CO = COURSES[key]; CO.key = key; SC = mkSC(CO.pts(), CO.sm); SHL.length = 0; SHP = null; JAM = null; SIGHTS = CO.sights; TUN = CO.tun; BRG = CO.brg; CUT = CO.cut;
  PAS = CO.pas.map(([name, yomi, s]) => ({ name, yomi, s0: s, wait: [], n: 0 })); for (const p of PAS) { const w = scW(p.s0), t = scT(p.s0), [x, z] = scP(p.s0, -w); Object.assign(p, { x, z, th: t, d: [Math.sin(t), -Math.cos(t)], l: [-Math.cos(t), -Math.sin(t)] }); }
  buildShuto(...SHB);
}
const scP = (s, o) => { const i = ((Math.round(s) % SC.N) + SC.N) % SC.N, [x, z] = SC.p[i], t = SC.th[i]; return [x + Math.cos(t) * o, z + Math.sin(t) * o]; }, scT = s => SC.th[((Math.round(s) % SC.N) + SC.N) % SC.N];
function scNear(x, z) { const gx = Math.floor(x / 32), gz = Math.floor(z / 32); let b = -1, bd = 1e9; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) { const l = SC.grid.get((gx + a) + "," + (gz + c)); if (l) for (const i of l) { const d = (SC.p[i][0] - x) ** 2 + (SC.p[i][1] - z) ** 2; if (d < bd) { bd = d; b = i; } } } if (b < 0) return null; const t = SC.th[b]; return { i: b, th: t, o: (x - SC.p[b][0]) * Math.cos(t) + (z - SC.p[b][1]) * Math.sin(t) }; }
const scW = s => { let w = SHW; for (const p of PAS) { const u = ((s - p.s0) % SC.N + SC.N * 1.5) % SC.N - SC.N / 2; if (u > -160 && u < 160) w = SHW + 5.4 * (u < 0 ? smooth((u + 155) / 55) : 1 - smooth((u - 65) / 85)); } return w; };   // 左の壁まで。PA のところだけ広い
function shRoad(x, z) { const q = scNear(x, z); return q ? Math.min(scW(q.i) + q.o, -q.o - SHM) : -99; }   // 壁までの距離 (道の中なら正)
// 車線に沿った道筋。laps 周ぶん。off(s) = 中心線からの距離 (右が正)
function shPath(off, rev, laps) {
  const raw = [], N = SC.N; for (let q = 0; q <= N * laps; q++) { const s = rev ? N * laps - q : q; raw.push(scP(s, off(s % N))); }
  const pts = [], sm = []; let rest = 0; for (let q = 0; q + 1 < raw.length; q++) { const a = raw[q], b = raw[q + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = rest; for (; t < l; t += STEP) { pts.push([lerp(a[0], b[0], t / l), lerp(a[1], b[1], t / l)]); sm.push(rev ? N * laps - q : q); } rest = t - l; }
  const m = pts.length, cl = laps === 1, th = pts.map((_, i) => { const a = pts[cl ? (i - 2 + m) % m : Math.max(i - 2, 0)], b = pts[cl ? (i + 2) % m : Math.min(i + 2, m - 1)]; return Math.atan2(b[0] - a[0], -(b[1] - a[1])); });
  return { pts, th, k: sm.map(s => { const k = SC.k[s % N], o = off(s % N); return Math.abs(k / (1 - k * o)); }), closed: cl, gates: [], sigs: [], stops: [], len: m * STEP, sm, rev };
}
// ---------- 高速の渋滞: 決まった区間だけ、車が詰まってのろのろ進む。しばらくすると解消して、別の場所にできる ----------
let JAM = null, JT = 0;
const jamIn = (p, s) => { const i = pathAt(p, s); if (JAM.city) { const x = p.pts[i][0]; return x > JAM.a && x < JAM.b && Math.sign(Math.sin(p.th[i])) === JAM.dir; } if (!p.sm || p.rev) return false; return (((p.sm[i] - JAM.a) % SC.N) + SC.N) % SC.N < JAM.len; };
function jamAhead() { if (!JAM || !run) return null; for (let d = 0; d < 1000; d += 20) if ((run.s + d < run.path.len - 2 || run.path.closed) && jamIn(run.path, run.s + d)) return d; return null; }
function startJam() {
  const heavy = cfg.jam === "heavy", len = heavy ? 650 : 380;
  if (SHU) { const s0 = run.path.sm[pathAt(run.path, run.s)], a = (s0 + 800 + Math.random() * Math.min(1800, SC.N - 2600)) % SC.N; if (PAS.some(p => { const u = ((p.s0 - a) % SC.N + SC.N) % SC.N; return u < len + 250 || u > SC.N - 250; })) return false; JAM = { a, len }; }
  else { const a = HX0 + 450 + Math.random() * (HX1 - HX0 - 900 - len); if (bus.x > a - 600 && bus.x < a + len + 600) return false; const sn = Math.sin(bus.th); JAM = { city: true, a, b: a + len, dir: bus.x > HX0 && Math.abs(sn) > 0.5 ? Math.sign(sn) : Math.random() < 0.6 ? 1 : -1 }; }
  JAM.t = heavy ? 260 : 170;
  for (const p of SHU ? SHL.slice(0, 2) : LOOPS) for (let s = 0; s < p.len && cars.length < 170; s += 11.5 + Math.random() * 5) { if (!jamIn(p, s)) continue; const i = pathAt(p, s), [x, z] = p.pts[i]; if (cars.some(c => Math.hypot(c.x - x, c.z - z) < 8.5 && Math.abs(Math.sin(c.th - p.th[i])) < 0.5 && (c.p === p || Math.hypot(c.x - x, c.z - z) < 1.9))) continue; cars.push({ p, s, v: 2, x, z, th: p.th[i], col: C(CARCOL[Math.floor(Math.random() * CARCOL.length)]), tall: Math.random() < 0.35 ? 1.22 : 1, vm: 13.6 + Math.random() * 2.4, jz: true }); }
  return true;
}
function stepJam(dt) {
  if (BT.taxi && !run.open && Math.abs(bus.v) < 2.8) for (const p of run.onb) p.jt = (p.jt || 0) + dt;   // タクシーは、のろのろの間も時間で上がる
  if (cfg.jam === "none") return; const heavy = cfg.jam === "heavy";
  if (!JAM) { JT -= dt; if (JT <= 0) { JT = startJam() ? 0 : 3; if (JAM) return; } if (cars.length > 120 || run.jz) { const n = cars.length; cars = cars.filter(c => !c.jz || Math.hypot(c.x - bus.x, c.z - bus.z) < 600); run.jz = cars.some(c => c.jz) && n > 0; } return; }
  JAM.t -= dt; const d = jamAhead(); if (d !== null && d > 60 && d < 800 && !JAM.told) { JAM.told = true; say("この先 渋滞。早めに減速", "bad"); announce("この先、渋滞しています。"); }
  if (JAM.t <= 0) { if (d !== null && d < 500) { say("渋滞が解消した", "good"); } JAM = null; run.jz = true; JT = heavy ? 35 + Math.random() * 40 : 110 + Math.random() * 90; }
}
let SHP = null, shKey = null;
function shutoPath() {   // 自分の走る道筋: 左車線を 2 周ぶん。PA では左へ寄る
  const key = BW; if (SHP && shKey === key) return SHP; shKey = key; const off = s => { let o = -SLA; for (const p of PAS) { const u = ((s - p.s0) % SC.N + SC.N * 1.5) % SC.N - SC.N / 2; if (u > -160 && u < 160) o = lerp(-SLA, -(scW(p.s0) - 0.4 - BW), u < 0 ? smooth((u + 125) / 85) : 1 - smooth((u - 18) / 105)); } return o; };
  const P = shPath(off, false, 2), at = s => P.sm.findIndex(q => q >= s) * STEP; P.lap = at(SC.N); P.sights = [];
  for (const lap of [0, 1]) { for (const f of PAS) P.stops.push(Object.assign({}, f, { fs: f, s: at(f.s0 + lap * SC.N), wait: f.wait })); for (const g of SIGHTS) P.sights.push([at(g[0] + lap * SC.N), g[1], g[2]]); }
  P.off = off; return SHP = P;
}
const shCnt = () => run.lap * PAS.length + run.idx;
function startShuto() {
  SHU = true; useCourse(cfg.start); setDims(cfg.bus); for (const f of PAS) { f.wait.length = 0; f.ann = false; } buildBus(cfg.bus); buildStops({ stops: PAS }); drawLed(BT.taxi ? { num: "", dest: "空車" } : { num: "自由", dest: CO.name }); people.length = 0; walkers = []; toasts = []; simT = Math.random() * CYC;
  run = Object.assign(NEWRUN(), { free: true, shuto: true, lap: 0, route: { name: CO.name }, path: shutoPath() }); for (const s of run.path.stops) { s.tgt = s.s - DF; s.r = null; }
  for (const f of PAS) for (let q = 0, n = 3 + Math.floor(Math.random() * 3); q < n; q++) f.wait.push(waiter(f, q));
  run.idx = 1; run.s = run.path.stops[1].tgt; bus.kn = 0; wheel.angle = 0; placeBus(run.s); run.ps = run.s; JAM = null; JT = cfg.jam === "heavy" ? 6 : 40; spawnCars(TOD[cfg.tod].cars * CO.cars, [bus.x, bus.z]); applyLook(); view = 0; setDoor(true);
  const t = CO.toll[BT.small ? 0 : 1]; run.toll = t; rec("cost", t); ST.yen = Math.max(0, ST.yen - t); announce(CO.say + "へ、ようこそ。"); say("通行料 −" + yen(t), "");
}
// お客さんのテンション (0〜1): 60 km/h から上がりはじめ、200 km/h 近くで最高 (コースごとに CO.hy)。高いほど、1 m ごとの運賃が増える
function stepHype(dt) {
  const on = run.onb.length > 0 && !run.open, v = Math.abs(bus.v), tg = on ? clamp((v * 3.6 - CO.hy[0]) / CO.hy[1], 0, 1) : 0; run.hype = run.hype || 0; run.hype += clamp(tg - run.hype, -dt * 0.05, dt * (0.06 + 0.1 * tg)); if (!on) return;
  for (const p of run.onb) if (run.dist - p.d0 < SC.L * 1.05) p.hy = (p.hy || 0) + v * dt * run.hype * (BT.tour ? 5 : BT.taxi ? 1.6 : 0.1 * (BT.fun || 1));
}
function stepShuto(dt) {
  stepHype(dt);
  const P = run.path; for (const [s, n, v] of P.sights) if (run.ps < s && run.s >= s) { if (!run.onb.length) say(n, ""); else { announce(v); if (BT.tour) earn(1500 * wx() * (0.6 + run.comfort / 100) * (1 + (run.hype || 0)), n); else say(n, "good"); } }
  if (run.idx >= PAS.length && run.s > P.lap + 20) { run.s -= P.lap; run.idx -= PAS.length; run.at = run.at === undefined ? -1 : run.at - PAS.length; run.lap++; }
  run.ps = run.s;
  run.gT = (run.gT || 0) - dt; if (run.gT <= 0) { run.gT = 9 / paxK(); const q = PAS[Math.floor(Math.random() * PAS.length)]; if (q.wait.length < 8 && Math.hypot(q.x - bus.x, q.z - bus.z) > 60) q.wait.push(waiter(q, q.wait.length)); }
}
// 壁: 正面から止まるのではなく、こすって減速しながら道に沿う
function shWall(b, dt) {
  let pen = 0, side = 0; const q = scNear(b.x, b.z); if (!q) return recover(); for (const [f, x] of [[FR, -BW], [FR, BW], [RE, -BW], [RE, BW]]) { const n = scNear(...local(f, x)); if (!n) continue; const l = -scW(n.i) - n.o, r = n.o + SHM; if (l > pen) { pen = l; side = 1; } if (r > pen) { pen = r; side = -1; } }
  if (!pen) return; b.x += Math.cos(q.th) * side * (pen + 0.02); b.z += Math.sin(q.th) * side * (pen + 0.02); let d = Math.atan2(Math.sin(b.th - q.th), Math.cos(b.th - q.th)); const rv = Math.abs(d) > Math.PI / 2; if (rv) d = Math.atan2(Math.sin(d + Math.PI), Math.cos(d + Math.PI));
  if (d * side * (rv ? -1 : 1) < 0) b.th -= d * Math.min(1, dt * 9); if (Math.abs(b.v) > 1) { if (ding("wall", 1.2)) { b.v *= 1 - Math.min(0.5, 0.06 + Math.abs(d) * 1.6); fx("bump", 0.9, 0.7); b.rv += side * 0.15; run.hype = (run.hype || 0) * 0.5; lose("safe", 10, "壁に接触", 3); } b.v -= Math.sign(b.v) * 4 * dt; }
}
const scI = (x, z) => { let m = 1e12, k = 0; for (let i = 0; i < SC.N; i += 10) { const d = (SC.p[i][0] - x) ** 2 + (SC.p[i][1] - z) ** 2; if (d < m) { m = d; k = i; } } return k; };
function buildShuto(facade, sign0, asph, white) {
  const shg = new T3.Group(); shg.name = "shuto"; city.add(shg); SHG = shg; shg.nm0 = nightMats.length; let ck = 0; const HL = !!CO.hill;
  // 700 m ごとに分けて、見えない所は描かない
  const cg = () => { const a = [], q = () => a[ck] || (a[ck] = new Geo()); return { quad: (...v) => q().quad(...v), tri: (...v) => q().tri(...v), flat: (...v) => q().flat(...v), box: (...v) => q().box(...v), out: (mat, sh, f) => a.forEach(g => { const m = g.mesh(mat, sh); if (f) f(m); shg.add(m); }) }; }, at0 = s => { ck = Math.floor((((s % SC.N) + SC.N) % SC.N) / 700); };
  const sign = (...v) => { const n = city.children.length; sign0(...v); while (city.children.length > n) shg.add(city.children[n]); };
  const G = cg(), LN = cg(), RD = cg(), GW = cg(), LG = cg(), PG = cg(), N = SC.N, cw = C("#b9bdbd"), cd = C("#8f9596"), wh = C("#f1f1ec");
  const qd = (g, a, b, c, d, n, col, uv) => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]; w >= 0 ? g.quad(a, b, c, d, n, uv, col) : g.quad(a, d, c, b, n, uv && [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]], col); };
  const P3 = (s, o, y) => { const [x, z] = scP(s, o); return [x, y, z]; }, fo = (o, s) => typeof o === "function" ? o(s) : o;
  // 道に沿った帯: 断面の 2 点 (o0,y0)-(o1,y1) を s0 から s1 まで伸ばす。sn = 断面での面の向き [右, 上]
  const rib = (g, s0, s1, st, o0, y0, o1, y1, sn, col, uv) => { for (let s = s0; s < s1 - 0.01; s += st) { at0(s); const e = Math.min(s + st, s1), t = scT((s + e) / 2), a = P3(s, fo(o0, s), y0), b = P3(s, fo(o1, s), y1), c = P3(e, fo(o1, e), y1), d = P3(e, fo(o0, e), y0); qd(g, a, b, c, d, [Math.cos(t) * sn[0], sn[1], Math.sin(t) * sn[0]], col, uv ? [a, b, c, d].flatMap(p => [p[0] / 6.6, p[2] / 6.6]) : null); } };
  const ob = (g, s, o, w, l, y0, y1, col, ds) => { at0(s); const [x, z] = scP(s, o), t = scT(s), c = Math.cos(t), n = Math.sin(t), p = (a, b, y) => [x + c * a + n * (b + (ds || 0)), y, z + n * a - c * (b + (ds || 0))], A = w / 2, B = l / 2; for (const [k, m] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nn = [c * k + n * m, 0, n * k - c * m]; k ? qd(g, p(k * A, -B, y0), p(k * A, B, y0), p(k * A, B, y1), p(k * A, -B, y1), nn, col, [0, 0, l / 13, 0, l / 13, (y1 - y0) / 13, 0, (y1 - y0) / 13]) : qd(g, p(-A, m * B, y0), p(A, m * B, y0), p(A, m * B, y1), p(-A, m * B, y1), nn, col, [0, 0, w / 13, 0, w / 13, (y1 - y0) / 13, 0, (y1 - y0) / 13]); } qd(g === G || g === GW || g === LG ? g : G, p(-A, -B, y1), p(A, -B, y1), p(A, B, y1), p(-A, B, y1), [0, 1, 0], g === G || g === GW || g === LG ? col : C("#8d9093")); };
  const strut = (g, a, b, t, col) => { const A = new T3.Vector3(...a), D = new T3.Vector3(...b).sub(A).normalize(), U = new T3.Vector3(0, 1, 0); if (Math.abs(D.y) > 0.9) U.set(1, 0, 0); const V = new T3.Vector3().crossVectors(D, U).normalize(), W = new T3.Vector3().crossVectors(V, D).normalize(), q = (p, i, j) => [p[0] + (V.x * i + W.x * j) * t / 2, p[1] + (V.y * i + W.y * j) * t / 2, p[2] + (V.z * i + W.z * j) * t / 2]; for (const [n, i0, j0, i1, j1] of [[V, 1, -1, 1, 1], [V, -1, -1, -1, 1], [W, -1, 1, 1, 1], [W, -1, -1, 1, -1]]) { const s = n === V ? i0 : j0; qd(g, q(a, i0, j0), q(a, i1, j1), q(b, i1, j1), q(b, i0, j0), [n.x * s, n.y * s, n.z * s], col); } };
  const wl = s => -scW(s), GY = CO.gy, inC = s => CUT.some(q => inR2(s, q)), inR2 = (s, r) => { s = ((s % N) + N) % N; return s >= r[0] && s <= r[1]; }, nearPA = s => PAS.some(p => Math.abs(((s - p.s0) % N + N * 1.5) % N - N / 2) < 150);
  // 路面・壁・桁
  rib(RD, 0, N, 5, wl, 0, SHW, 0, [0, 1], white, true);
  for (const o of [-0.95, -SHW + 0.55, 0.95, SHW - 0.55]) rib(LN, 0, N, 5, o - 0.08, 0.012, o + 0.08, 0.012, [0, 1], wh);
  for (const o of [-(SLA + SLI) / 2, (SLA + SLI) / 2]) for (let s = 0; s < N; s += 20) rib(LN, s, s + 8, 4, o - 0.08, 0.012, o + 0.08, 0.012, [0, 1], wh);
  rib(G, 0, N, 5, -0.28, 0, -0.18, 0.9, [-1, 0], cw); rib(G, 0, N, 5, 0.28, 0, 0.18, 0.9, [1, 0], cw); rib(G, 0, N, 5, -0.18, 0.9, 0.18, 0.9, [0, 1], cw);
  const wall = (o, k, a, b) => { const i = s => fo(o, s), e = s => fo(o, s) + k * 0.35; rib(G, a, b, 5, i, 0, i, 1.05, [-k, 0], cw); rib(G, a, b, 5, i, 1.05, e, 1.05, [0, 1], cw); rib(G, a, b, 5, e, -2, e, 1.05, [k, 0], cd); };
  wall(SHW, 1, 0, N); const cut = PAS.map(p => [p.s0 - 70, p.s0 + 50]); cut.concat([[N]]).reduce((p, q) => { wall(wl, -1, p, q[0]); return q[1]; }, 0); if (!HL) rib(G, 0, N, 10, s => wl(s) - 0.35, -2, SHW + 0.35, -2, [0, -1], cd);
  if (!HL) for (let s = 20; s < N; s += 40) if (!inC(s) && !BRG.some(q => inR2(s, q)) && !TUN.some(q => inR2(s, q))) { ob(G, s, 0, 3.2, 2.4, GY, -2, cd); ob(G, s, 0, 15, 2, -3.4, -2, cd); }
  // PA: ホーム・売店・自動販売機
  for (const p of PAS) { const w = scW(p.s0), a = p.s0 - 70, b = p.s0 + 50, pv = C("#a9a69c"); rib(G, a, b, 5, s => wl(s) - 13, 0.15, wl, 0.15, [0, 1], pv); rib(G, a, b, 5, wl, 0, wl, 0.15, [1, 0], C("#d3d2cc")); for (const s of [a, b]) ob(G, s, -scW(s) - 6.5, 13, 0.3, -2, 1.05, cw); rib(G, a, b, 5, s => wl(s) - 13, 0, s => wl(s) - 13, 1.05, [1, 0], cw); rib(G, a, b, 5, s => wl(s) - 13, -2, s => wl(s) - 13, 1.05, [-1, 0], cd);
    ob(G, p.s0 - 32, -w - 9, 6, 24, 0.15, 4.4, C("#e9e6dc")); ob(G, p.s0 - 32, -w - 8.4, 8, 26, 4.4, 4.8, C("#1d6b4c")); ob(GW, p.s0 - 32, -w - 5.95, 0.1, 20, 0.9, 3.2, C("#ffe9b8")); for (let q = 0; q < 4; q++) ob(GW, p.s0 - 14 + q * 1.4, -w - 11, 0.8, 1.1, 0.15, 2, C(["#d8322a", "#e9f3ee", "#1f63b5", "#e9f3ee"][q]));
    const [x, z] = scP(p.s0 - 32, -w - 4.35); sign(p.name, x, 4.9, z, 9, 1.6, Math.PI / 2 - scT(p.s0 - 32), "#1d6b4c", "#ffffff"); }
  // トンネル
  // 掘割: 両側の高い壁と、上を渡る道
  for (const [a, b] of CUT) { const c1 = C("#a7a39a"), c2 = C("#8b8f8c"); for (const k of [-1, 1]) { const o = s => k < 0 ? wl(s) - 0.35 : SHW + 0.35, o2 = s => o(s) + k * 8; rib(G, a, b, 5, o, 1.05, o, 5.4, [-k, 0], c1); rib(G, a, b, 5, o, 5.4, o2, 5.4, [0, 1], c2); rib(G, a, b, 5, o2, GY, o2, 5.4, [k, 0], c1); rib(G, a, b, 5, s => o(s) + k * 0.3, 5.4, s => o(s) + k * 0.3, 6.5, [-k, 0], C("#dfe3e2")); } for (let s = a + 90; s < b - 20; s += 170) if (!CO.signs.some(q => Math.abs(q[0] - s) < 25)) { ob(G, s, 0, SHW * 2 + 1.6, 13, 5.5, 6.7, C("#9aa19f")); for (const d of [-6.4, 6.4]) ob(G, s, 0, SHW * 2 + 1.6, 0.2, 6.7, 7.7, C("#5c8f6f"), d); } }
  for (const [a, b, tn] of TUN) { const tl = C("#e4dfd2"), y = 5.6, ys = !HL ? 8 : 8; for (const [o, k] of [[-SHW - 0.35, 1], [SHW + 0.35, -1]]) { rib(G, a, b, 5, o, 0, o, 1.2, [k, 0], C("#6d6a62")); rib(G, a, b, 5, o, 1.2, o, 1.5, [k, 0], C("#d9772e")); rib(G, a, b, 5, o, 1.5, o, y, [k, 0], tl);  rib(G, a, b, 5, o - k * 1.2, GY, o - k * 1.2, 8, [-k, 0], cd); } rib(G, a, b, 5, -SHW - 0.35, y, SHW + 0.35, y, [0, -1], C("#8a8880")); rib(G, a, b, 5, -SHW - 1.55, 8, SHW + 1.55, 8, [0, 1], C("#6f8f55"));
    for (const o of [-7.2, -1.2, 1.2, 7.2]) for (let s = a + 3; s < b; s += 8) ob(LG, s, o, 0.7, 4.5, y - 0.4, y - 0.1, C("#ffd9a0")); for (const [s, r] of [[a, -1], [b, 1]]) { for (const o of [-SHW - 0.95, SHW + 0.95]) ob(G, s, o, 1.2, 0.5, GY, 8, cw); ob(G, s, 0, 19, 0.5, y, 8, cw); const [x, z] = scP(s + r * 0.35, r * 4.2); sign(tn, x, 6.8, z, 7.6, 1.3, -scT(s) + (r > 0 ? Math.PI : 0), "#0f5a8a", "#ffffff"); } }
  // レインボーブリッジ: 主塔とケーブル
  for (const [a, b] of BRG) { const ta = a + 70, tb = b - 70, w = C("#eef2f2"), Y = 58, cy = s => s < ta ? lerp(4, Y, ((s - a) / 70) ** 1.4) : s > tb ? lerp(4, Y, ((b - s) / 70) ** 1.4) : 5 + (Y - 5) * ((s - (ta + tb) / 2) / ((tb - ta) / 2)) ** 2;
    for (const t of [ta, tb]) { for (const o of [-10.4, 10.4]) ob(GW, t, o, 2.4, 3.4, GY, Y + 2, w); for (const y of [9, 34, 54]) ob(GW, t, 0, 20, 2, y, y + 3, w); }
    for (const o of [-9.6, 9.6]) for (let s = a; s < b; s += 10) { strut(GW, P3(s, o, cy(s)), P3(Math.min(s + 10, b), o, cy(Math.min(s + 10, b))), 0.45, w); strut(G, P3(s, o, -1), P3(s, o, cy(s)), 0.12, w); } }
  // 東京タワー
  if (CO.tower) { const TW = CO.tower, tk = TW[2], [x, z] = TW[3] ? scP(TW[0], TW[1]) : [TW[0], TW[1] + SHZ], R = C("#f0551f"), W1 = C("#f4f1ea"), H1 = 215 * tk, hw = t => (24 * Math.pow(1 - t, 2.1) + 1.5) * tk, n = 15, c4 = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; const pt = (k, q) => { const t = k / n, [a, b] = c4[q % 4]; return [x + a * hw(t), GY + H1 * t, z + b * hw(t)]; };
    at0(SC.p.reduce((m, q, i) => { const d = Math.hypot(q[0] - x, q[1] - z); return d < m[0] ? [d, i] : m; }, [1e9, 0])[1]); for (let k = 0; k < n; k++) { const col = k % 4 === 3 ? W1 : R, t = lerp(2, 0.7, k / n) * tk; for (let q = 0; q < 4; q++) { strut(GW, pt(k, q), pt(k + 1, q), t, col); strut(GW, pt(k + 1, q), pt(k + 1, q + 1), t * 0.6, col); if (k > 1) { strut(GW, pt(k, q), pt(k + 1, q + 1), t * 0.4, col); strut(GW, pt(k, q + 1), pt(k + 1, q), t * 0.4, col); } } }
    for (const [y, w, h] of [[GY + 92 * tk, 11 * tk, 9], [GY + 160 * tk, 5 * tk, 5]]) GW.box(x - w, y, z - w, x + w, y + h, z + w, W1); GW.box(x - 0.5, GY + H1, z - 0.5, x + 0.5, GY + H1 + 34 * tk, z + 0.5, W1); G.box(x - 20, GY, z - 20, x + 20, GY + 14, z + 20, C("#d9d2c4")); }
  // 観覧車とガントリークレーン (湾岸)
  const [fx0, fz0] = CO.wheel ? scP(CO.wheel, -95) : [1e6, 1e6]; if (CO.wheel) { at0(CO.wheel); const cl = ["#ff5a7a", "#ffc52e", "#4fe39a", "#59c9ff", "#c79bff"], R = 46, cy = 42, p = a => [fx0 + Math.cos(a) * R, cy + Math.sin(a) * R, fz0]; for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2, b = (k + 1) / 30 * Math.PI * 2, col = C(cl[k % 5]); strut(GW, p(a), p(b), 1.1, col); if (k % 2) strut(GW, [fx0, cy, fz0], p(a), 0.3, C("#e8eef0")); const q = p(a); GW.box(q[0] - 1.5, q[1] - 3.6, q[2] - 1.5, q[0] + 1.5, q[1] - 0.6, q[2] + 1.5, col); } for (const s of [-1, 1]) for (const v of [-1, 1]) strut(G, [fx0 + s * 22, GY, fz0 + v * 8], [fx0, cy, fz0 + v * 2], 1.6, C("#e8eef0")); }
  for (const s of CO.cranes || []) { at0(s); const [x, z] = scP(s, -150), r = C("#d8422e"), w = C("#eef0ee"); for (const a of [-9, 9]) for (const b of [-7, 7]) strut(G, [x + a, GY, z + b], [x + a, 34, z + b], 1.4, r); strut(G, [x, 36, z - 24], [x, 36, z + 40], 2.4, w); strut(G, [x, 58, z - 4], [x, 36, z + 38], 0.6, w); strut(G, [x, 34, z - 4], [x, 58, z - 4], 1.4, r); for (let q = 0; q < 14; q++) { const X0 = x - 40 + (q % 7) * 13, c = C(["#b3261e", "#24508f", "#e08a1e", "#3d7d3a", "#8d989c"][(q * 3 + s) % 5]); G.box(X0, GY, z - 34, X0 + 12, GY + 5.2 * (1 + q % 3), z - 29, c); } }
  // 案内標識: 門型の柱と緑の板
  for (const [s, a, b] of CO.signs) if (!TUN.some(q => inR2(s, q))) { for (const o of [-scW(s) - 0.6, 0]) ob(G, s, o, 0.35, 0.35, 0, 8.2, cd); const w = scW(s) + 0.6; ob(G, s, -w / 2, w, 0.3, 7.9, 8.2, cd); [a, b].forEach((t, k) => { if (!t) return; const [x, z] = scP(s - 0.3, k ? -2.4 : -6.3); sign(t, x, 6.6, z, 3.7, 1.9, -scT(s), "#0f7a45", "#ffffff"); }); }
  for (let s = 60; s < N; s += 1230) { if (nearPA(s)) continue; const [x, z] = scP(s, -scW(s) - 0.5), m = new T3.Mesh(new T3.CircleGeometry(0.75, 28), glow({ map: canvasTex(128, 128, c => { c.fillStyle = "#fff"; c.fillRect(0, 0, 128, 128); c.strokeStyle = "#d8322a"; c.lineWidth = 16; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.stroke(); c.fillStyle = "#1d4f91"; c.font = "bold 52px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(CO.lim, 64, 68); }), emissive: 0x666666, emissiveIntensity: 0 }, 0.6)); m.position.set(x, 3.2, z); m.rotation.y = -scT(s); shg.add(m); ob(G, s, -scW(s) - 0.5, 0.12, 0.12, 0, 2.6, cd, 0.1); }
  // 急なカーブの矢印板 (外側の壁)
  for (let s = 0; s < N; s += 14) { const k = SC.k[s]; if (Math.abs(k) < 1 / 230 || TUN.some(q => inR2(s, q)) || nearPA(s)) continue; const o = k > 0 ? -scW(s) - 0.1 : 0; { ob(GW, s, o, 0.12, 1.6, 1.05, 1.95, C("#ffcf2e")); ob(G, s, o + (k > 0 ? 0.09 : -0.09), 0.06, 0.35, 1.15, 1.85, C("#15181a")); } }
  // 街灯
  for (let s = 0; s < N; s += HL ? 84 : 42) { if (TUN.some(q => inR2(s, q)) || (nearPA(s) && s % 84)) continue; const w = scW(s); ob(G, s, -w - 0.2, 0.16, 0.16, 0, 9, cd); ob(G, s, -w + 1, 2.4, 0.12, 8.9, 9, cd); ob(LG, s, -w + 2, 0.9, 0.35, 8.75, 8.9, C("#fff2d0")); const [x, z] = scP(s, -w + 3.4); PG.flat(x, z, 17, 17, scT(s), 0.03, white); if (s % 84 === 0) { ob(G, s, SHW + 0.2, 0.16, 0.16, 0, 9, cd); ob(LG, s, SHW - 1.6, 0.9, 0.35, 8.75, 8.9, C("#fff2d0")); ob(G, s, SHW - 0.7, 2.2, 0.12, 8.9, 9, cd); } }
  // 地面と海
  const land = (x0, z0, x1, z1, y, col, shin) => { const m = new T3.Mesh(new T3.PlaneGeometry(x1 - x0, z1 - z0), shin ? new T3.MeshPhongMaterial({ color: col, shininess: 90, specular: 0x99bbcc }) : new T3.MeshLambertMaterial({ color: col })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, SHZ + (z0 + z1) / 2); shg.add(m); };
  { const q = CO.land; land(q[0], q[1], q[2], q[3], GY, HL ? "#7fa05a" : "#7d8278"); } const sea = (x, z) => CO.seas.some(q => x > q[0] - 40 && z > q[1] - 45 && x < q[2] + 40 && z < q[3] + 40); for (const q of CO.seas) land(...q, GY + 0.3, "#3f7f9c", 1);
  // 楕円の池・公園、木
  const oval = (x, z, a, b, y, col, shin) => { const m = new T3.Mesh(new T3.CircleGeometry(1, 48), shin ? new T3.MeshPhongMaterial({ color: col, shininess: 90, specular: 0x99bbcc }) : new T3.MeshLambertMaterial({ color: col })); m.rotation.x = -Math.PI / 2; m.scale.set(a, b, 1); m.position.set(x, y, SHZ + z); shg.add(m); }, inO = (x, z, q, m) => ((x - q[0]) / (q[2] + m)) ** 2 + ((z - q[1]) / (q[3] + m)) ** 2 < 1;
  const TR = cg(), cone = (x, z, y0, y1, r0, n, col) => { for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832, m = (a + b) / 2, h = y1 - y0, l = Math.hypot(h, r0); TR.tri([x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0], [x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0], [x, y1, z], [Math.cos(m) * h / l, r0 / l, Math.sin(m) * h / l], col); } };
  const tree = (x, z, h, birch) => { const gc = C(["#2f6a35", "#3b7a3c", "#4b8a3f", "#5f9a45"][Math.floor(rnd() * 4)]); TR.box(x - 0.18, GY, z - 0.18, x + 0.18, GY + h * 0.35, z + 0.18, C(birch ? "#e4e2d6" : "#5a4632"), 0, 0, false); if (birch) { TR.box(x - 0.14, GY, z - 0.14, x + 0.14, GY + h * 0.7, z + 0.14, C("#e4e2d6"), 0, 0, false); cone(x, z, GY + h * 0.4, GY + h, h * 0.2, 6, C("#86b356")); } else { cone(x, z, GY + h * 0.22, GY + h * 0.7, h * 0.27, 7, gc); cone(x, z, GY + h * 0.5, GY + h, h * 0.2, 7, gc); } };
  const freeP = (x, z, m) => { const q = scNear(x, z); return !q || Math.abs(q.o) > (nearPA(q.i) && q.o < 0 ? 34 : m); };
  for (const q of CO.park || []) { if (q[4]) oval(q[0], q[1], q[2] + 34, q[3] + 34, GY + 0.25, "#4f7f86", 1); oval(q[0], q[1], q[2], q[3], GY + 0.5, "#5f8a4a"); for (let k = 0; k < 420; k++) { const a = rnd() * 6.2832, t = 0.55 + rnd() * 0.42, x = q[0] + Math.cos(a) * q[2] * t, z = SHZ + q[1] + Math.sin(a) * q[3] * t; if (!freeP(x, z, 16)) continue; const w = scNear(x, z); if (w) at0(w.i); else at0(CO.key === "c1o" ? C1L - 5300 : 5300); tree(x, z, 9 + rnd() * 8); } }
  if (CO.budo) { const [x, z0] = CO.budo, z = z0 + SHZ; at0(CO.key === "c1o" ? C1L - 5300 : 5300); for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4, b = a + Math.PI / 4, m = a + Math.PI / 8, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r]; qd(G, P(a, 46, GY), P(b, 46, GY), P(b, 46, GY + 17), P(a, 46, GY + 17), [Math.cos(m), 0, Math.sin(m)], C("#e8e4d6")); } cone(x, z, GY + 17, GY + 40, 58, 8, C("#3f7f6c")); TR.box(x - 2, GY + 38, z - 2, x + 2, GY + 44, z + 2, C("#d8b13a")); }
  if (CO.river) rib(LN, CO.river[0], CO.river[1], 10, -19, GY + 0.35, 19, GY + 0.35, [0, 1], C("#4a7c86"));
  if (CO.lake) oval(CO.lake[0], CO.lake[1], CO.lake[2], CO.lake[3], GY + 0.12, "#3f86a8", 1);
  if (HL) {   // 山と林
    const far = (x, z) => { let m = 1e9; for (let i = 0; i < N; i += 12) m = Math.min(m, (SC.p[i][0] - x) ** 2 + (SC.p[i][1] - z) ** 2); return Math.sqrt(m); };
    for (let k = 0, n = 0; k < 700 && n < 74; k++) { const x = -1100 + rnd() * 3700, z = SHZ - 1000 + rnd() * 3200, R = 70 + rnd() * 230, d = far(x, z); if (d < R + 16 || (CO.lake && inO(x, z - SHZ, CO.lake, R * 0.9))) continue; n++; at0(scI(x, z)); const h = R * (0.42 + rnd() * 0.35), m = 11, P = []; for (let q = 0; q < m; q++) { const a = q / m * 6.2832, e = 0.42 + rnd() * 0.16; P.push([[x + Math.cos(a) * R, GY, z + Math.sin(a) * R], [x + Math.cos(a) * R * e, GY + h * (0.52 + rnd() * 0.2), z + Math.sin(a) * R * e]]); } const top = [x, GY + h, z], c1 = C(["#6c9150", "#5d8547", "#7a9a58"][k % 3]), c2 = C(["#5a7c48", "#6b8a54", "#4f7442"][k % 3]), nn = (a, b, c) => { const v = new T3.Vector3(...b).sub(new T3.Vector3(...a)).cross(new T3.Vector3(...c).sub(new T3.Vector3(...a))).normalize(); return v; }; for (let q = 0; q < m; q++) { const [a0, a1] = P[q], [b0, b1] = P[(q + 1) % m], T = (a, b, c, col) => { const v = nn(a, b, c); v.y > 0 ? TR.tri(a, b, c, [v.x, v.y, v.z], col) : TR.tri(a, c, b, [-v.x, -v.y, -v.z], col); }; T(a0, b0, b1, c1); T(a0, b1, a1, c1); T(a1, b1, top, c2); } }
    for (let k = 0, n = 0; k < 6000 && n < 1700; k++) { const s = rnd() * N, o = (rnd() < 0.5 ? -1 : 1) * (12.5 + rnd() ** 1.7 * 95), [x, z] = scP(s, o); if (!freeP(x, z, 12) || (CO.lake && inO(x, z - SHZ, CO.lake, 3)) || (rnd() < 0.55 && (s % 900) > 520)) continue; n++; at0(s); tree(x, z, 6 + rnd() * 7, s > 950 && s < 1600); }
  }
  // ビル: 道から離して並べる。東側 (銀座・汐留) ほど高い
  if (!FFM) { FFM = [["#c9ccce", "#4d6f86", "glass"], ["#77808a", "#3f5f78", "glass"], ["#5d7482", "#35566e", "glass"], ["#cfc8ba", "#50626e"], ["#a8725a", "#495863"]].map(a => facade(...a)); for (const f of FFM) { f.mat.keep = true; } } const FF = FFM.map(f => ({ mat: f.mat, geo: cg() })), used = [], [tx, tz] = !CO.tower ? [1e6, 1e6] : CO.tower[3] ? scP(CO.tower[0], CO.tower[1]) : [CO.tower[0], CO.tower[1] + SHZ];
  for (let n = 0; n < CO.nb * 6 && used.length < CO.nb; n++) { const s = rnd() * N, sd = rnd() < 0.5 ? -1 : 1, o = sd * (26 + rnd() ** 1.6 * 300), [x, z] = scP(s, o), w = 16 + rnd() * 20, d = 16 + rnd() * 20, lz = z - SHZ, r = Math.hypot(w, d) / 2; if (sea(x, lz) || (CO.no && CO.no(x, lz)) || (CO.park || []).some(q => inO(x, lz, q, 50)) || (CO.river && inR2(s, CO.river) && Math.abs(o) < 34) || Math.hypot(x - tx, z - tz) < 75 || Math.hypot(x - fx0, z - fz0) < 70) continue;
    let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1; b++) { const q = scNear(x + a * w / 2, z + b * d / 2); if (q && Math.abs(q.o) < (nearPA(q.i) && q.o < 0 ? 36 : 17)) { ok = false; break; } } if (!ok || used.some(u => Math.abs(u[0] - x) < u[2] + w / 2 + 2 && Math.abs(u[1] - z) < u[3] + d / 2 + 2)) continue; used.push([x, z, w / 2, d / 2]);
    at0(s); const hi = CO.hi(x, lz), low = CO.low(s, o, x, lz), h = low ? 9.75 : 13 + Math.floor((2 + rnd() * 9 + hi * rnd() * 26)) * 3.25, t = 0.86 + rnd() * 0.14, f = h > 60 ? FF[Math.floor(rnd() * 3)] : FF[Math.floor(rnd() * 5)]; f.geo.box(x - w / 2, GY, z - d / 2, x + w / 2, GY + h, z + d / 2, new T3.Color(t, t, t), 13, 13, G); if (h > 40) G.box(x - 3, GY + h, z - 3, x + 3, GY + h + 4, z + 3, cd); }
  const at = asph.clone(); at.repeat.set(1, 1); at.needsUpdate = true; RD.out(new T3.MeshLambertMaterial({ map: at })); LN.out(new T3.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); TR.out(plain);
  const gw = glow({ vertexColors: true, emissive: 0xff9a50, emissiveIntensity: 0 }, 0.55); G.out(plain, true); GW.out(gw, true); LG.out(new T3.MeshBasicMaterial({ vertexColors: true })); for (const f of FF) f.geo.out(f.mat);
  const PM = [], pt = canvasTex(64, 64, c => { const r = c.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, "rgba(255,205,130,.7)"); r.addColorStop(1, "rgba(255,205,130,0)"); c.fillStyle = r; c.fillRect(0, 0, 64, 64); }), pg2 = new T3.Group(); pg2.name = "pools2"; shg.add(pg2); PG.out(new T3.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, fog: false }), false, m => { m.receiveShadow = false; PM.push(m); }); pg2.add(...PM); shg.nm1 = nightMats.length;
}
// 首都高の大きい地図
function shMap(L) {
  const u = L.u, w = Math.min(W - SA.l - SA.r, L.port ? 1e9 : u * 96), h = Math.min(H - SA.t - SA.b, w * 1.05), x0 = (W - w) / 2, y0 = (H - h) / 2, q0 = SC.bb, mx0 = (q0[0] + q0[2]) / 2, mz0 = (q0[1] + q0[3]) / 2, k = Math.min((w - u * 14) / (q0[2] - q0[0]), (h - u * 12) / (q0[3] - q0[1])), T = (x, z) => [W / 2 + (x - mx0) * k, H / 2 + (z - SHZ - mz0) * k], sz = u * 1.9;
  glass(x0, y0, w, h, u * 2, "rgba(8,30,24,.95)"); g.lineJoin = "round"; g.strokeStyle = "#2fae6c"; g.lineWidth = u * 1.8; g.beginPath(); for (let i = 0; i <= SC.N; i += 12) g.lineTo(...T(...scP(i, 0))); g.closePath(); g.stroke();
  g.strokeStyle = "#ffc52e"; g.lineWidth = u * 0.7; g.beginPath(); for (let q = run.s; q < run.s + 1200; q += 12) g.lineTo(...T(...run.path.pts[pathAt(run.path, q)])); g.stroke(); const [mx, mz] = [W / 2, H / 2]; if (JAM && !JAM.city) { g.strokeStyle = "#ff4f38"; g.lineWidth = u * 1.8; g.beginPath(); for (let q = 0; q <= JAM.len; q += 12) g.lineTo(...T(...scP(JAM.a + q, 0))); g.stroke(); } txt(CO.name, mx, mz - sz, sz * 1.2, "#7fe3ae", "center", 800); txt(`1周 ${CO.km} km  ${CO.dir}`, mx, mz + sz * 0.8, sz, "#7fe3ae", "center", 600);
  const lab = (s, t, col, r, sd) => { const [x, y] = T(...scP(s, 0)), [ix, iy] = T(...scP(s, (sd || 90) * (CO.dir === "時計回り" ? 1 : -1) * (q0[2] - q0[0]) / 2300)), a = ix > x + u ? "left" : ix < x - u ? "right" : "center"; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); txt(t, a === "center" ? x : x + Math.sign(ix - x) * u * 2, a === "center" ? y + Math.sign(iy - y) * u * 2.6 : y + (iy - y) * 0.4, sz, "#fff", a, 600); };
  for (const q of SIGHTS) lab(q[0] + 60, q[1], "#59c9ff", u * 0.7); for (const p of PAS) { const n = run.onb.filter(q => q.to === p.name).length; lab(p.s0, p.name + "  待" + p.wait.length, n ? "#d8322a" : "#fff", u * 1.1, -90); }
  const [bx, by] = T(bus.x, bus.z); g.save(); g.translate(bx, by); g.rotate(bus.th); g.fillStyle = "#59c9ff"; g.strokeStyle = "#fff"; g.lineWidth = DPR; g.beginPath(); g.moveTo(0, -u * 1.8); g.lineTo(u * 1.2, u * 1.3); g.lineTo(-u * 1.2, u * 1.3); g.closePath(); g.fill(); g.stroke(); g.restore(); txt("押すと閉じる", x0 + w - u * 1.5, y0 + h - u * 2, u * 1.7, "#bfe0d2", "right", 600);
}

const ROUTES = [
  { key: "short", name: "桜11 市役所線", note: "停留所 5・約5分", dest: "青葉病院", num: "桜11", start: 90,
    nodes: [[1, 1], [2, 1], [2, 2], [3, 2], [3, 1], [3, 0], [2, 0]],
    stops: [["桜台駅前", "さくらだいえきまえ", 0, 0.5], ["中央商店街", "ちゅうおうしょうてんがい", 1, 0.52], ["市役所前", "しやくしょまえ", 2, 0.5], ["東町三丁目", "ひがしまちさんちょうめ", 3, 0.55], ["青葉病院", "あおばびょういん", 5, 0.55]] },
  { key: "loop", name: "桜01 循環線", note: "停留所 11・約17分", dest: "桜台駅南口", num: "桜01", start: 90,
    nodes: [[1, 1], [2, 1], [2, 2], [3, 2], [3, 1], [3, 0], [2, 0], [1, 0], [1, 1], [1, 2], [0, 2], [0, 3], [1, 3], [2, 3], [2, 2], [2, 1], [1, 1]],
    stops: [["桜台駅前", "さくらだいえきまえ", 0, 0.5], ["中央商店街", "ちゅうおうしょうてんがい", 1, 0.52], ["市役所前", "しやくしょまえ", 2, 0.5], ["東町三丁目", "ひがしまちさんちょうめ", 3, 0.55], ["青葉病院", "あおばびょういん", 5, 0.55],
      ["北町", "きたまち", 6, 0.5], ["さくら公園", "さくらこうえん", 8, 0.5], ["桜台小学校", "さくらだいしょうがっこう", 10, 0.3], ["若葉団地", "わかばだんち", 12, 0.5], ["図書館前", "としょかんまえ", 14, 0.5], ["桜台駅南口", "さくらだいえきみなみぐち", 15, 0.5]] },
  { key: "west", name: "桜02 けやき線", note: "停留所 7・約7分", dest: "若葉町", num: "桜02",
    nodes: [[2, 1], [1, 1], [1, 0], [0, 0], [0, 1], [0, 2], [0, 3], [1, 3]],
    stops: [["桜台駅南口", "さくらだいえきみなみぐち", 0, 0.5], ["さくら坂", "さくらざか", 1, 0.3], ["北町一丁目", "きたまちいっちょうめ", 2, 0.4], ["けやき通り", "けやきどおり", 3, 0.75], ["さくら公園西", "さくらこうえんにし", 4, 0.55], ["桜台小学校", "さくらだいしょうがっこう", 5, 0.3], ["若葉町", "わかばちょう", 6, 0.55]] },
  { key: "hosp", name: "桜12 病院線", note: "停留所 7・約7分", dest: "市役所東", num: "桜12",
    nodes: [[0, 2], [0, 1], [0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2]],
    stops: [["さくら公園西", "さくらこうえんにし", 0, 0.45], ["けやき通り", "けやきどおり", 1, 0.25], ["北町一丁目", "きたまちいっちょうめ", 2, 0.6], ["北町", "きたまち", 3, 0.5], ["青葉病院", "あおばびょういん", 4, 0.45], ["東町一丁目", "ひがしまちいっちょうめ", 5, 0.75], ["市役所東", "しやくしょひがし", 6, 0.5]] },
  { key: "east", name: "桜20 東西線", note: "停留所 7・約7分", dest: "若葉団地", num: "桜20",
    nodes: [[0, 1], [1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3]],
    stops: [["公園北口", "こうえんきたぐち", 0, 0.45], ["桜台駅前", "さくらだいえきまえ", 1, 0.5], ["駅東口", "えきひがしぐち", 2, 0.5], ["市役所東", "しやくしょひがし", 3, 0.5], ["南東町", "みなみひがしちょう", 4, 0.4], ["南町", "みなみちょう", 5, 0.55], ["若葉団地", "わかばだんち", 6, 0.5]] },
  { key: "south", name: "桜31 団地線", note: "停留所 8・約9分", dest: "桜台駅南口", num: "桜31",
    nodes: [[1, 1], [1, 2], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [2, 1], [1, 1]],
    stops: [["さくら公園", "さくらこうえん", 0, 0.5], ["団地北", "だんちきた", 1, 0.45], ["若葉団地", "わかばだんち", 2, 0.5], ["南町", "みなみちょう", 3, 0.45], ["南東町", "みなみひがしちょう", 4, 0.6], ["東町三丁目", "ひがしまちさんちょうめ", 5, 0.45], ["駅東口", "えきひがしぐち", 6, 0.5], ["桜台駅南口", "さくらだいえきみなみぐち", 7, 0.5]] },
  { key: "ave", name: "桜40 中央大通り線", note: "停留所 6・約7分", dest: "みなみ浜", num: "桜40",
    nodes: [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [1, 5]],
    stops: [["病院通り", "びょういんどおり", 0, 0.75], ["中央商店街", "ちゅうおうしょうてんがい", 1, 0.52], ["中町", "なかまち", 2, 0.5], ["南大通り", "みなみおおどおり", 3, 0.5], ["総合体育館", "そうごうたいいくかん", 4, 0.5], ["みなみ浜", "みなみはま", 5, 0.5]] },
  { key: "mall", name: "桜50 南大通り線", note: "停留所 7・約9分", dest: "総合体育館前", num: "桜50",
    nodes: [[0, 2], [0, 3], [1, 3], [2, 3], [3, 3], [3, 4], [3, 5], [2, 5], [2, 4], [2, 3]],
    stops: [["桜台小学校", "さくらだいしょうがっこう", 0, 0.3], ["みなみモール", "みなみモール", 2, 0.45], ["南町", "みなみちょう", 3, 0.5], ["青葉台", "あおばだい", 4, 0.5], ["みなみ団地", "みなみだんち", 5, 0.42], ["海岸通り", "かいがんどおり", 6, 0.55], ["総合体育館前", "そうごうたいいくかんまえ", 7, 0.5]] },
  { key: "air", name: "空港1 空港連絡", note: "停留所 3・高速・約4分", dest: "みなと空港", num: "空港1",
    nodes: [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2]], stops: [["桜台駅前", "さくらだいえきまえ", 0, 0.5], ["駅東口", "えきひがしぐち", 1, 0.5], ["みなと空港", "みなとくうこう", 2, 0.9127]] },
  { key: "air2", name: "空港2 市内行き", note: "停留所 4・高速・約6分", dest: "桜台駅南口", num: "空港2",
    nodes: [[4, 2], [3, 2], [2, 2], [2, 1], [1, 1]], stops: [["みなと空港", "みなとくうこう", 0, 0.0873], ["市役所前", "しやくしょまえ", 1, 0.5], ["図書館前", "としょかんまえ", 2, 0.5], ["桜台駅南口", "さくらだいえきみなみぐち", 3, 0.5]] },
];
for (const r of ROUTES) r.stops = r.stops.map(([name, yomi, e, t]) => ({ name, yomi, e, t }));

// フリーモードの停留所: すべての道の両側に 1 つずつ。名前は路線の停留所と同じ
const FS = [];
function buildFreeStops() {
  const dn = {}, un = {}, extra = [["市場前", "いちばまえ"], ["神社前", "じんじゃまえ"], ["郵便局前", "ゆうびんきょくまえ"], ["中町", "なかまち"], ["西町", "にしまち"], ["緑が丘", "みどりがおか"], ["体育館前", "たいいくかんまえ"], ["東公園", "ひがしこうえん"], ["南台", "みなみだい"], ["つばき通り", "つばきどおり"], ["南中学校", "みなみちゅうがっこう"], ["あじさい公園", "あじさいこうえん"], ["浜町", "はまちょう"], ["灯台前", "とうだいまえ"], ["ひまわり通り", "ひまわりどおり"], ["南図書館", "みなみとしょかん"], ["かもめ橋", "かもめばし"], ["旭町", "あさひちょう"], ["栄町", "さかえちょう"], ["泉町", "いずみちょう"]];
  const K = (a, b) => a + ">" + b; for (const r of ROUTES) for (const st of r.stops) { const a = r.nodes[st.e], b = r.nodes[st.e + 1]; if (!dn[K(a, b)]) dn[K(a, b)] = st; if (!un[K(a, b)]) un[K(a, b)] = un[K(b, a)] = [st.name, st.yomi]; }
  for (let i = 0; i < 5; i++) for (let j = 0; j <= JM; j++) for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const a = [i, j], b = [i + di, j + dj]; if (!nodeAt(...a) || !nodeAt(...b) || (i === 4 && di === 0)) continue; const k = K(a, b); if (!un[k]) un[k] = un[K(b, a)] = extra.shift() || ["中通り", "なかどおり"];
    let t = 0.5; if (isCorner(...a)) t = 0.58; if (isCorner(...b)) t = 0.42; if (dj && Math.min(j, b[1]) === 0) t = dj > 0 ? 0.75 : 0.25; if (i === 4) t = 0.0873; else if (b[0] === 4) t = 0.9127;
    const st = dn[k], q = buildPath([a, b], false, [{ e: 0, t: st ? st.t : t, name: "" }]).stops[0]; FS.push({ key: k, a, b, t: st ? st.t : t, name: st ? st.name : un[k][0], yomi: st ? st.yomi : un[k][1], x: q.x, z: q.z, d: q.d, l: q.l, th: q.th, wait: [], n: 0 });
  }
}
// ---------- お金と記録 (このブラウザに保存) ----------
let ST = { by: {}, yen: 0, km: {}, pax: 0, trips: 0, up: {}, best: 0 };
try { Object.assign(ST, JSON.parse(localStorage.getItem("bus_stat") || "{}")); } catch (e) {}
// 車種ごと・モードごとの記録: 売上, 経費 (燃料代と罰金), 距離, 輸送人数, 営業回数
const recOf = (bus, mode) => { const b = ST.by[bus] || (ST.by[bus] = {}); return b[mode] || (b[mode] = { fare: 0, cost: 0, km: 0, pax: 0, trips: 0 }); };
const rec = (k, v) => { recOf(cfg.bus, run.free ? "free" : "route")[k] += v; };
const saveST = () => save("bus_stat", ST), yen = v => (Math.round(v) || 0).toLocaleString() + " 円", odo = () => Object.values(ST.km).reduce((a, b) => a + b, 0);
const UPS = [["power", "パワーアップ", "加速が 1 段ごとに 12% 強く", 6000], ["susp", "やわらかサスペンション", "乗り心地が下がりにくい", 5000], ["door", "すばやい乗り降り", "乗り降りの時間が短く", 4000], ["ad", "広告ラッピング", "運賃収入が 1 段ごとに 10% 増える", 8000], ["seat", "座席の改良", "待っているお客さんが増える", 7000]];
const up = k => ST.up[k] || 0, upCost = (k, c) => c * (up(k) + 1) * (up(k) + 1);
const FUEL = { micro: 150, taxi: 170, cvt: 170, gc8: 185, r32: 185, eg6: 185, diesel: 150, dmt: 150, poncho: 150, hyb: 150, coach: 150, cmt: 150, deck: 150, ev: 30, fc: 1650 };   // 1 L / 1 kWh / 1 kg の値段 (目安)
function earn(v, why) { if (!run || run.demo) return; if (run.auto) v *= 0.5; v = Math.round(v / 10) * 10; run.fare += v; ST.yen += v; rec("fare", v); if (why) say(why + " +" + yen(v), "good"); }

// ---------- 設定 ----------
// 車両: ディーゼルは data.json の ERGA のトルクカーブ・ギア比、EV と燃料電池はモーターの力 (低速は一定の力、上は出力で頭打ち)
const BUSES = {
  diesel: { name: "いすゞ エルガ 7速AT", note: "路線バス・7.8L ディーゼルターボ", main: "#1c7d56", sub: "#8fc93a", dl: 7.8, ax: 9, empty: 7500, unit: "L", tank: 160, dec: 2 },
  dmt: { name: "いすゞ エルガ 6速MT", note: "路線バス・7.8L ディーゼルターボ", main: "#b3342b", sub: "#f0b73a", dl: 7.8, ax: 9, empty: 7300, unit: "L", tank: 160, dec: 2, mt: [6.1, 3.7, 2.25, 1.45, 1, 0.76] },
  micro: { name: "マイクロバス 6速AT", note: "いすゞ 3.0L ディーゼルターボ", main: "#e08a1e", sub: "#7a3f12", dl: 3, ax: 3.5, empty: 3700, unit: "L", tank: 95, dec: 2, small: "micro", card: "elf_truck", r: 0.37, cap: 14, one: true, fk: 1.7, lo: 600, cd: 3.2, fmax: 9000, dm: 0.68, dims: [3.94, 5.1, -1.9, 1.04, 3.2, 3.2], eye: [0.5, 1.98, 3.62], cab: [0.1, 2.0, -0.9], sc: 0.78 },
  poncho: { name: "日野 ポンチョ 5速AT", note: "小型コミュニティバス・4.7L ディーゼルターボ", main: "#d23c3c", sub: "#ffd34d", dl: 4.7, ax: 5, tqk: 1.25, empty: 5100, unit: "L", tank: 100, dec: 2, small: "micro", look: "poncho", gr: [5.2, 2.7, 1.6, 1.05, 0.77], card: "elf_truck", r: 0.38, cap: 26, one: true, fk: 1.5, lo: 800, cd: 3.6, fmax: 11500, dm: 0.7, dims: [3.94, 5.1, -1.9, 1.04, 3.2, 3.2], eye: [0.5, 1.98, 3.62], cab: [0.1, 2.0, -0.9], sc: 0.8 },
  taxi: { name: "タクシー ハイブリッド", note: "ガソリン+モーター・電気式無段変速", grip: 1.35, main: "#f0b61c", sub: "#1d2226", empty: 1410, unit: "L", tank: 52, dec: 2, small: "taxi", taxi: true, r: 0.32, cap: 3, one: true, lo: 150, cd: 0.85, kw: 74, f: 4700, ratio: 9, regen: 30, eff: 0.31, kwhU: 9, aux: 1.2, dm: 0.56, dims: [2.75, 3.55, -0.85, 0.85, 0.75, 0.75], eye: [0.37, 1.4, 1.08], cab: [0, 1.42, -0.1], sc: 0.55 },
  cvt: { name: "日産 ティーダ タクシー CVT", note: "1.5L ガソリン・無段変速", grip: 1.35, main: "#e9eef0", sub: "#1c8a55", empty: 1230, unit: "L", tank: 42, dec: 2, small: "taxi", taxi: true, card: "tiida", cc: 1.5, cvt: true, r: 0.32, cap: 3, one: true, lo: 150, cd: 0.85, fmax: 4300, ef: 2.7, dm: 0.56, dims: [2.75, 3.55, -0.85, 0.85, 0.75, 0.75], eye: [0.37, 1.4, 1.08], cab: [0, 1.42, -0.1], sc: 0.55 },
  gc8: { name: "スバル インプレッサ WRX STi (GC8) 5速MT", note: "2.0L 水平対向ターボ・4WD", main: "#1f47a8", sub: "#e6c14a", wc: 0xd0a336, empty: 1270, unit: "L", tank: 60, dec: 2, small: "taxi", taxi: true, tour: true, cap: 2, one: true, lo: 150, ef: 2.6, vmax: 66, dm: 0.6, sc: 0.52, card: "gc8", cc: 2.0, mt: [3.083, 2.062, 1.545, 1.151, 0.825], r: 0.31, cd: 0.7, fmax: 10200, grip: 1.95, shape: "sedan", dims: [2.52, 3.38, -0.97, 0.86, 0.95, 0.95], eye: [0.36, 1.26, 0.86], cab: [0, 1.24, -0.3] },
  r32: { name: "日産 スカイライン GT-R (R32) 5速MT", note: "2.6L 直6ツインターボ・4WD", main: "#565c66", sub: "#23262a", wc: 0x8e949a, empty: 1430, unit: "L", tank: 72, dec: 2, small: "taxi", taxi: true, tour: true, cap: 2, one: true, lo: 150, ef: 2.6, vmax: 66, dm: 0.6, sc: 0.52, card: "r32", cc: 2.6, mt: [3.214, 1.925, 1.302, 1.0, 0.752], r: 0.315, cd: 0.72, fmax: 11600, grip: 2.0, shape: "coupe", dims: [2.62, 3.47, -1.03, 0.88, 0.95, 0.95], eye: [0.36, 1.2, 0.83], cab: [0, 1.18, -0.35] },
  eg6: { name: "ホンダ シビック SiR (EG6) 5速MT", note: "1.6L VTEC 自然吸気・FF", main: "#c4202b", sub: "#1a1d20", wc: 0xe4e7e9, empty: 1050, unit: "L", tank: 45, dec: 2, small: "taxi", taxi: true, tour: true, cap: 2, one: true, lo: 150, ef: 2.6, vmax: 66, dm: 0.6, sc: 0.52, card: "eg6", cc: 1.6, mt: [3.23, 2.105, 1.458, 1.107, 0.848], r: 0.295, cd: 0.62, fmax: 6300, grip: 1.85, shape: "hatch", dims: [2.57, 3.36, -0.68, 0.85, 0.95, 0.95], eye: [0.36, 1.2, 0.88], cab: [0, 1.18, -0.2] },
  hyb: { name: "日野 ブルーリボン ハイブリッド", note: "ディーゼル+モーター・6速AMT", main: "#2a8fd0", sub: "#bfe34a", look: "hyb", gr: [4.6, 2.75, 1.75, 1.2, 0.9, 0.68], dl: 5.1, ax: 9, tqk: 1.12, hv: 150, empty: 8300, unit: "L", tank: 160, dec: 2 },
  coach: { name: "三菱ふそう エアロエース 8速AMT", note: "高速バス・7.7L ディーゼルターボ", main: "#e9edf0", sub: "#1f4fa8", look: "coach", gr: [5.6, 3.6, 2.4, 1.7, 1.28, 1, 0.8, 0.66], dl: 7.7, ax: 11, tqk: 1.25, dims: [5.3, 7.6, -4.2, 1.25, 6.7, 6.7], one: true, cap: 45, fk: 1.9, cd: 4.6, vmax: 38, fmax: 19000, empty: 11800, unit: "L", tank: 400, dec: 2 },
  cmt: { name: "日野 セレガ 6速MT", note: "観光バス・12.9L ディーゼルターボ", main: "#7a1f3a", sub: "#e6c46a", look: "coach", dl: 12.9, ax: 11, tqk: 1.6, mt: [6.1, 3.7, 2.25, 1.45, 1, 0.72], dims: [5.3, 7.6, -4.2, 1.25, 6.7, 6.7], one: true, cap: 45, fk: 2, cd: 4.6, vmax: 40, fmax: 21000, empty: 12800, unit: "L", tank: 400, dec: 2 },
  deck: { name: "2階建て オープンバス 7速AT", note: "屋根なしの観光バス・10.5L ディーゼルターボ", main: "#c81e2b", sub: "#f7f3e6", look: "deck", cab: [0, 4.75, -2.5], dl: 10.5, ax: 8, tqk: 1.4, fun: 3, one: true, dims: [5.3, 7.6, -2.9, 1.25, 6.7, 6.7], cap: 50, fk: 2.2, cd: 6.4, vmax: 33, fmax: 20000, empty: 11500, unit: "L", tank: 300, dec: 2 },
  ev: { name: "EV 路線バス", note: "モーター 250kW・変速なし", main: "#1f63b5", sub: "#46c3e8", empty: 9000, eff: 0.82, kwhU: 1, aux: 8, kw: 250, f: 21000, ratio: 14, unit: "kWh", tank: 245, dec: 2, regen: 160 },
  fc: { name: "燃料電池バス (水素)", note: "モーター 226kW・変速なし", main: "#0f8f9c", sub: "#b9e3e6", empty: 9200, eff: 0.45, kwhU: 33.3, aux: 9, kw: 226, f: 19500, ratio: 12, unit: "kg", tank: 24, dec: 3, regen: 110 },
};
const OPTS = {
  bus: Object.keys(BUSES).map(k => [k, BUSES[k].name, BUSES[k].note]),
  game: [["route", "路線モード", "時刻表どおりに走って採点"], ["free", "フリーモード", "好きな道を走って運賃を稼ぐ"]],
  route: ROUTES.map(r => [r.key, r.name, r.note]),
  start: [["hw", "高速の入口"], ["st", "桜台駅前"], ["ap", "みなと空港"], ["shuto", "首都高 湾岸ツアー", "1周 6.3km・時計回り"], ["c1o", "首都高 C1 外回り", "1周 13.8km・実際の道の形"], ["c1i", "首都高 C1 内回り", "1周 13.8km・反時計回り"], ["kogen", "高原スカイライン", "1周 4.9km・山道のカーブ"]],
  jam: [["none", "なし"], ["some", "ときどき"], ["heavy", "多い"]],
  blip: [["auto", "自動", "下げると勝手にあおる"], ["man", "手動", "自分であおる・決まると加点"]],
  mode: [["easy", "かんたん", "ハンドル自動"], ["norm", "標準", "全部自分で"]],
  tod: [["am", "朝"], ["noon", "昼"], ["pm", "夕方"], ["night", "夜", "運賃 +25%"]],
  rain: [["0", "晴れ"], ["1", "雨", "運賃 +25%"]], gfx: [["1", "きれい"], ["0", "軽い"]],
};
let cfg = { game: "route", bus: "diesel", route: "short", mode: "norm", tod: "noon", rain: "0", gfx: "1", start: "hw", blip: "auto", jam: "some" };
try { Object.assign(cfg, JSON.parse(localStorage.getItem("bus_cfg") || "{}")); } catch (e) {}
if (cfg.bus === "sport") cfg.bus = "gc8";
for (const k in OPTS) if (!OPTS[k].some(o => o[0] === cfg[k])) cfg[k] = OPTS[k][0][0];
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const bests = () => { try { return JSON.parse(localStorage.getItem("bus_best") || "{}"); } catch (e) { return {}; } };
const TOD = {
  am: { t0: 7 * 3600 + 30 * 60, top: "#3f86cf", hor: "#f6e3c4", sun: 0xfff0d2, si: 2.8, hs: 0xcfe4ff, hg: 0x9b9282, hi: 1.7, dir: [0.75, 0.55, 0.35], pax: 1.35, cars: 1 },
  noon: { t0: 13 * 3600, top: "#2f7fd6", hor: "#d3e9f7", sun: 0xffffff, si: 3.0, hs: 0xd6eaff, hg: 0x9c9a8c, hi: 1.9, dir: [0.45, 1, 0.55], pax: 0.9, cars: 0.75 },
  pm: { t0: 17 * 3600, top: "#4a5fa5", hor: "#ffb070", sun: 0xffb46e, si: 2.7, hs: 0xc9b8d8, hg: 0x8a7466, hi: 1.4, dir: [-0.85, 0.38, 0.3], pax: 1.2, cars: 1 },
  night: { t0: 20 * 3600 + 15 * 60, top: "#070c1c", hor: "#27304c", sun: 0x9fb4e8, si: 0.6, hs: 0x7f90c4, hg: 0x55525a, hi: 1.7, dir: [0.4, 0.9, -0.3], pax: 0.8, cars: 0.55 },
};

// ---------- 3D: 準備 ----------
const T3 = THREE, renderer = new T3.WebGLRenderer({ canvas: $("gl"), antialias: true, powerPreference: "high-performance" });
renderer.shadowMap.type = T3.PCFSoftShadowMap;
const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(60, 2, 0.12, 1400);
scene.fog = new T3.Fog(0xffffff, 120, 620);
const sun = new T3.DirectionalLight(0xffffff, 3), hemi = new T3.HemisphereLight(0xffffff, 0x888888, 1.6);
sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 220 });
scene.add(sun, sun.target, hemi);
const HUD = $("hud"), g = HUD.getContext("2d");
let W = 0, H = 0, DPR = 1, SA = { l: 0, r: 0, t: 0, b: 0 };
function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  const vv = window.visualViewport, cw = Math.round(Math.min(vv ? vv.width : 1e9, innerWidth)), ch = Math.round(Math.min(vv ? vv.height : 1e9, innerHeight));
  renderer.setPixelRatio(cfg.gfx === "1" ? DPR : Math.min(DPR, 1.25)); renderer.setSize(cw, ch);
  HUD.style.width = cw + "px"; HUD.style.height = ch + "px"; W = HUD.width = Math.round(cw * DPR); H = HUD.height = Math.round(ch * DPR);
  const cs = getComputedStyle($("sa")), m = Math.min(W, H) * 0.02, px = k => parseFloat(cs[k]) * DPR || 0;
  SA = { l: px("paddingLeft") + m, r: px("paddingRight") + m, t: px("paddingTop") + m * 0.6, b: px("paddingBottom") + m };
  cam.aspect = cw / ch; cam.updateProjectionMatrix();
}
addEventListener("resize", resize); addEventListener("orientationchange", () => setTimeout(resize, 300));
if (window.visualViewport) visualViewport.addEventListener("resize", resize);

function canvasTex(w, h, draw, rep) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = T3.RepeatWrapping; return t;
}
const JP = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",Meiryo,sans-serif';
// 動かないものは 1 つの形にまとめて描く (描画の回数を減らす)
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  quad(a, b, c, d, nrm, uv, col) {   // a b c d は反時計回り
    const k = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { this.n.push(...nrm); this.c.push(col.r, col.g, col.b); }
    this.u.push(...(uv || [0, 0, 1, 0, 1, 1, 0, 1])); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  tri(a, b, c, nrm, col) { const k = this.p.length / 3; this.p.push(...a, ...b, ...c); for (let q = 0; q < 3; q++) { this.n.push(...nrm); this.c.push(col.r, col.g, col.b); this.u.push(0, 0); } this.i.push(k, k + 1, k + 2); }
  box(x0, y0, z0, x1, y1, z1, col, us, vs, top) {   // us/vs: 壁の模様 1 枚の大きさ (m)
    const w = us ? (x1 - x0) / us : 1, d = us ? (z1 - z0) / us : 1, h = vs ? (y1 - y0) / vs : 1, f = (a, b) => [0, 0, a, 0, a, b, 0, b];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], f(w, h), col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], f(w, h), col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], f(d, h), col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], f(d, h), col);
    if (top !== false) (top || this).quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], null, top ? C("#8d9093") : col);
  }
  flat(x, z, w, l, th, y, col, uv) {   // 地面の四角 (w = 横, l = 進行方向)
    const s = Math.sin(th), c = Math.cos(th), q = (a, b) => [x + c * a + s * b, y, z + s * a - c * b];
    this.quad(q(-w / 2, -l / 2), q(w / 2, -l / 2), q(w / 2, l / 2), q(-w / 2, l / 2), [0, 1, 0], uv, col);
  }
  mesh(mat, sh) {
    const b = new T3.BufferGeometry(); b.setAttribute("position", new T3.Float32BufferAttribute(this.p, 3)); b.setAttribute("normal", new T3.Float32BufferAttribute(this.n, 3));
    b.setAttribute("uv", new T3.Float32BufferAttribute(this.u, 2)); b.setAttribute("color", new T3.Float32BufferAttribute(this.c, 3)); b.setIndex(this.i);
    const m = new T3.Mesh(b, mat); m.castShadow = !!sh; m.receiveShadow = true; return m;
  }
}
const isD = () => !BUSES[cfg.bus].kw; const _cc = {}; const C = h => _cc[h] || (_cc[h] = new T3.Color(h));
const plain = new T3.MeshLambertMaterial({ vertexColors: true });
const nightMats = [];    // 夜に光る材料 [材料, 夜の明るさ]
const glow = (o, k) => { const m = new T3.MeshLambertMaterial(o); nightMats.push([m, k]); return m; };

// ---------- 街を作る ----------
const VIA = 125;                       // 鉄道の高架 (z = 125 を東西に走る)
const lamps = [], trees = [], poles = [], city = new T3.Group(); scene.add(city);
let train, plane, sigHeads = []; const mkHwy = [];
function rrShape(b, inset, hole) {
  const s = hole ? new T3.Path() : new T3.Shape(), x0 = b.x0 + inset, x1 = b.x1 - inset, z0 = b.z0 + inset, z1 = b.z1 - inset, r = b.r.map(v => Math.max(v - inset, 0.5));
  // 形は (x, -z) の平面に描き、あとで寝かせる
  s.moveTo(x0 + r[0], -z0); s.lineTo(x1 - r[1], -z0); s.absarc(x1 - r[1], -(z0 + r[1]), r[1], Math.PI / 2, 0, true);
  s.lineTo(x1, -(z1 - r[2])); s.absarc(x1 - r[2], -(z1 - r[2]), r[2], 0, -Math.PI / 2, true);
  s.lineTo(x0 + r[3], -z1); s.absarc(x0 + r[3], -(z1 - r[3]), r[3], -Math.PI / 2, -Math.PI, true);
  s.lineTo(x0, -(z0 + r[0])); s.absarc(x0 + r[0], -(z0 + r[0]), r[0], Math.PI, Math.PI / 2, true); return s;
}
function outline(e) {   // 道の外側の縁 (市街地 + 高速道路)。e だけ外へ広げる
  const a = -HW - e, b = OUT.x1 + e, c = HR.x1 + e, V = [[a, a, RBIG + HW + e], [b, a, RBIG + HW + e], [b, HR.z0 - e, RC - e], [c, HR.z0 - e, RH + HA + e], [c, HR.z1 + e, RH + HA + e], [b, HR.z1 + e, RC - e], [b, OUT.z1 + e, RBIG + HW + e], [a, OUT.z1 + e, RBIG + HW + e]], P = new T3.Path(), n = V.length, pts = [];
  V.forEach(([x, z, r], k) => { const p = V[(k + n - 1) % n], q = V[(k + 1) % n], d1 = [Math.sign(x - p[0]), Math.sign(z - p[1])], d2 = [Math.sign(q[0] - x), Math.sign(q[1] - z)], cx = x - d1[0] * r + d2[0] * r, cz = z - d1[1] * r + d2[1] * r; for (let m = 0; m <= 16; m++) { const t = m / 16 * Math.PI / 2; pts.push(new T3.Vector2(cx - d2[0] * r * Math.cos(t) + d1[0] * r * Math.sin(t), -(cz - d2[1] * r * Math.cos(t) + d1[1] * r * Math.sin(t)))); } });
  P.setFromPoints(pts); return P;
}
function buildCity() {
  // 地面: 全部アスファルト → その上に街区 (歩道の高さ 15cm) を置く
  const asph = canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#6a6d72"; c.fillRect(0, 0, w, h); for (let k = 0; k < 5200; k++) { const v = 84 + Math.random() * 46; c.fillStyle = `rgba(${v},${v + 2},${v + 5},.5)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, true);
  asph.repeat.set(570, 234);
  const road = new T3.Mesh(new T3.PlaneGeometry(3800, 1560), new T3.MeshLambertMaterial({ map: asph })); road.rotation.x = -Math.PI / 2; road.position.set(1790, 0, 600); road.receiveShadow = true; city.add(road);
  const pave = canvasTex(128, 128, (c, w, h) => { c.fillStyle = "#b9b4aa"; c.fillRect(0, 0, w, h); c.strokeStyle = "#a29d94"; c.lineWidth = 2; for (let k = 0; k < 4; k++) for (let q = 0; q < 4; q++) { { const v = Math.random() * 50; c.fillStyle = `rgba(${155 + v},${150 + v},${140 + v},.3)`; } c.fillRect(q * 32, k * 32, 32, 32); c.strokeRect(q * 32, k * 32, 32, 32); } }, true);
  pave.repeat.set(0.5, 0.5);
  const paveM = new T3.MeshLambertMaterial({ map: pave }), curbM = new T3.MeshLambertMaterial({ color: "#d3d2cc" });
  const lay = (shape, y, h, mats) => { const e = h ? new T3.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 14 }) : new T3.ShapeGeometry(shape, 14); const m = new T3.Mesh(e, mats); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; city.add(m); };
  const grounds = ["#8f9a6b", "#9a9a92", "#8b9566"].map(c => new T3.MeshLambertMaterial({ color: c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })), grass = new T3.MeshLambertMaterial({ color: "#6f9a4c", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  for (const b of BLOCKS) { lay(rrShape(b, 0), 0, 0.15, [paveM, curbM]); lay(rrShape(b, 3.3), 0.17, 0, (b.i === 0 && b.j === 1) || b.i === 3 ? grass : grounds[(b.i + b.j) % 3]); }
  const big = new T3.Shape([[-900, 900], [4500, 900], [4500, -1700], [-900, -1700]].map(p => new T3.Vector2(...p)));
  big.holes.push(outline(0)); lay(big, 0, 0.15, [paveM, curbM]);
  const big2 = new T3.Shape([[-900, 900], [4500, 900], [4500, -1700], [-900, -1700]].map(p => new T3.Vector2(...p)));
  big2.holes.push(outline(3.3)); lay(big2, 0.17, 0, grass);

  // 白線・横断歩道・停止線
  const mk = new Geo(), wh = C("#f1f1ec"), ye = C("#f2b632");
  const edge = (a, b) => {   // 交差点 a から b までの線
    const d = [Math.sign(X[b[0]] - X[a[0]]), Math.sign(Z[b[1]] - Z[a[1]])], hw = hwD(d, ...a), end = q => isCorner(...q) ? RBIG : LINE + offD(d, ...q), ea = end(a), eb = end(b);
    const x0 = X[a[0]], z0 = Z[a[1]], x1 = X[b[0]], z1 = Z[b[1]], l = Math.hypot(x1 - x0, z1 - z0), th = Math.atan2(x1 - x0, -(z1 - z0)), at = (d, o) => [lerp(x0, x1, d / l) + Math.cos(th) * (o || 0), lerp(z0, z1, d / l) + Math.sin(th) * (o || 0)], solid = 30, mid = (ea + l - eb) / 2, L = l - ea - eb;
    if (hw > HW) { for (const o of [-0.16, 0.16]) mk.flat(...at(mid, o), 0.13, L, th, 0.012, ye); for (const s of [-1, 1]) { const o = s * (LA + LI) / 2; for (let d = ea + solid; d < l - eb - solid; d += 9) mk.flat(...at(d + 2.5, o), 0.15, 5, th, 0.012, wh); for (const d of [ea + solid / 2, l - eb - solid / 2]) mk.flat(...at(d, o), 0.15, solid, th, 0.012, wh); } }
    else { for (let d = ea + solid; d < l - eb - solid; d += 9) mk.flat(...at(d + 2.5), 0.15, 5, th, 0.012, wh); for (const d of [ea + solid / 2, l - eb - solid / 2]) mk.flat(...at(d), 0.16, solid, th, 0.012, ye); }
    for (const o of [-1, 1]) mk.flat(...at(mid, o * (hw - 0.45)), 0.14, L, th, 0.012, wh);
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j <= JM; j++) {
    if (i < 3) edge([i, j], [i + 1, j]); if (j < JM) edge([i, j], [i, j + 1]);
    if (i === 3 && (j === 1 || j === 2)) { const z = Z[j], x0 = X[3] + LINE, x1 = X[4] - RH, m = (x0 + x1) / 2; for (const o of [-0.16, 0.16]) mk.flat(m, z + o, x1 - x0, 0.13, 0, 0.012, ye); for (const o of [-1, 1]) { mk.flat(m, z + o * (HA - 0.45), x1 - x0, 0.15, 0, 0.012, wh); for (let x = x0 + 10; x < x1; x += 20) mk.flat(x, z + o * (LA + LI) / 2, 8, 0.16, 0, 0.012, wh); }
      const cz = z + (j === 1 ? RH : -RH), sz = j === 1 ? -1 : 1; for (const [r, w] of [[RH, 0.3], [RH - HA + 0.45, 0.15], [RH + HA - 0.45, 0.15], [RH - (LA + LI) / 2, 0.15], [RH + (LA + LI) / 2, 0.15]]) for (let k = 0; k < 60; k++) { if (r === RH - (LA + LI) / 2 || r === RH + (LA + LI) / 2) if (k % 3) continue; const a = (k + 0.5) / 60 * Math.PI / 2; mk.flat(X[4] - RH + Math.cos(a) * r, cz + sz * Math.sin(a) * r, w, r * Math.PI / 120 + 0.05, Math.atan2(-Math.sin(a), -sz * Math.cos(a)), 0.012, r === RH ? ye : wh); }
      if (j === 1) mk.flat(X[4], (Z[1] + Z[2]) / 2, 0.3, Z[2] - Z[1] - RH * 2, 0, 0.012, ye); }
    if (isCorner(i, j)) { const cx = X[i] + (i ? -RBIG : RBIG), cz = Z[j] + (j ? -RBIG : RBIG), a0 = Math.atan2(Z[j] - cz, 0) , sx = i ? 1 : -1, sz = j ? 1 : -1;
      for (const [r, w, st] of [[RBIG, 0.16, 1], [RBIG - HW + 0.45, 0.14, 1], [RBIG + HW - 0.45, 0.14, 1]]) for (let k = 0; k < 45; k++) { const a = (k + 0.5) / 45 * Math.PI / 2; mk.flat(cx + sx * Math.cos(a) * r, cz + sz * Math.sin(a) * r, w, r * Math.PI / 90 + 0.05, Math.atan2(-sx * Math.sin(a), -sz * Math.cos(a)), 0.012, w > 0.15 ? ye : wh); }
      continue; }
    for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (!nodeAt(i + dx, j + dz)) continue;
      const th = Math.atan2(dx, -dz), rx = -dz, rz = dx, hw = hwD([dx, dz], i, j), of = offD([dx, dz], i, j), XW = (XW0 + XW1) / 2 + of, SL = LINE - 0.2 + of;   // 交差点から外へ向かう向き。入ってくる車線はその右側
      for (let q = -Math.floor(hw - 0.6); q <= hw - 0.6; q++) mk.flat(X[i] + dx * XW + rx * q, Z[j] + dz * XW + rz * q, 0.5, XW1 - XW0, th, 0.012, wh);
      mk.flat(X[i] + dx * SL + rx * hw / 2, Z[j] + dz * SL + rz * hw / 2, hw - 0.5, 0.45, th, 0.012, wh);
    }
  }
  const mm = mk.mesh(new T3.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); city.add(mm);

  // ---- 建物 ----
  const facade = (wall, win, opt) => {   // 4 列 x 4 階で 1 枚。夜の窓明かりも作る
    const lit = []; for (let k = 0; k < 16; k++) lit.push(Math.random());
    const map = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = wall; c.fillRect(0, 0, w, h); for (let k = 0; k < 300; k++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 8, 14); }
      for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
        const x = q * 64, y = r * 64;
        if (opt === "glass") { const gr = c.createLinearGradient(0, y, 0, y + 64); gr.addColorStop(0, win); gr.addColorStop(1, "#9fc0d2"); c.fillStyle = gr; c.fillRect(x + 1, y + 4, 62, 48); c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(x + 6, y + 6, 12, 44); }
        else if (opt === "balc") { c.fillStyle = "#3b4650"; c.fillRect(x + 6, y + 10, 52, 40); c.fillStyle = win; c.fillRect(x + 9, y + 13, 22, 36); c.fillRect(x + 34, y + 13, 21, 36); c.fillStyle = "rgba(255,255,255,.88)"; c.fillRect(x, y + 34, 64, 20); c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(x, y + 54, 64, 4); if (Math.random() < 0.35) { c.fillStyle = pick2(["#d66", "#69c", "#eee", "#cb7"]); c.fillRect(x + 14, y + 24, 14, 12); } }
        else { c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(x + 12, y + 12, 40, 36); c.fillStyle = win; c.fillRect(x + 14, y + 14, 36, 32); c.fillStyle = "rgba(255,255,255,.7)"; c.fillRect(x + 31, y + 14, 2, 32); c.fillStyle = "rgba(255,255,255,.25)"; c.fillRect(x + 14, y + 14, 36, 8); }
      } }, true);
    const em = canvasTex(256, 256, (c, w, h) => { c.fillStyle = "#000"; c.fillRect(0, 0, w, h); for (let k = 0; k < 16; k++) if (lit[k] < 0.5) { c.fillStyle = lit[k] < 0.15 ? "#dfe9ff" : "#ffd58f"; const x = (k % 4) * 64, y = (k >> 2) * 64; opt === "glass" ? c.fillRect(x + 2, y + 6, 60, 44) : opt === "balc" ? c.fillRect(x + 9, y + 13, 46, 20) : c.fillRect(x + 14, y + 14, 36, 32); } }, true);
    return { mat: glow({ map, vertexColors: true, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0 }, 0.85), geo: new Geo() };
  };
  const pick2 = a => a[Math.floor(Math.random() * a.length)];
  const F = { office: facade("#c9ccce", "#4d6f86", "glass"), dark: facade("#77808a", "#3f5f78", "glass"), conc: facade("#cfc8ba", "#50626e"), brick: facade("#a8725a", "#495863"), apt: facade("#e3ddcf", "#5b6e78", "balc"), apt2: facade("#d9c6ae", "#566872", "balc"), house: facade("#ffffff", "#5a6d79") };
  const misc = new Geo(), shops = new Geo(), used = [];
  const names = [["喫茶こもれび", "#6b4226"], ["さくらベーカリー", "#c9824a"], ["いろは薬局", "#1f8a4c"], ["まる福食堂", "#b3261e"], ["青木書店", "#23457a"], ["ヤマダ生花店", "#3d7d3a"], ["24 マルシェ", "#0f7c8a"], ["北川クリニック", "#3b7fb5"]];
  const shopDraw = em => (c, w, h) => names.forEach(([n, col], k) => {
    const x = (k % 4) * 256, y = (k >> 2) * 128; c.fillStyle = em ? "#6a5a3a" : "#8b9aa3"; c.fillRect(x, y, 256, 128); c.fillStyle = col; c.fillRect(x, y, 256, 40);
    c.fillStyle = "#fff"; c.font = "bold 26px " + JP; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, x + 128, y + 21, 236);
    if (!em) { c.fillStyle = "#35424b"; c.fillRect(x + 8, y + 46, 240, 78); c.fillStyle = "#c8d6d8"; for (let q = 0; q < 4; q++) c.fillRect(x + 12 + q * 60, y + 50, 54, 70); c.fillStyle = "rgba(90,70,50,.55)"; for (let q = 0; q < 9; q++) c.fillRect(x + 14 + q * 26, y + 88 + (q % 3) * 6, 18, 30); } else { c.fillStyle = "#ffe2a8"; c.fillRect(x + 12, y + 50, 232, 70); }
  });
  const shopM = glow({ map: canvasTex(1024, 256, shopDraw(false)), emissiveMap: canvasTex(1024, 256, shopDraw(true)), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true }, 0.8);
  const free = (x0, z0, x1, z1) => { for (const u of used) if (x0 < u[2] && x1 > u[0] && z0 < u[3] && z1 > u[1]) return false; return true; };
  const okIn = (b, x0, z0, x1, z1, gap) => { const s = b ? 1 : -1, B = b || OUT; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) if (sdB(B, x, z) * s > -gap || (!b && sdB(HR, x, z) < gap)) return false; return z1 < VIA - 11 || z0 > VIA + 11; };
  const white = C("#ffffff");
  const tower = (f, x0, z0, x1, z1, h, face, shop) => {
    used.push([x0 - 1, z0 - 1, x1 + 1, z1 + 1]); const t = 0.92 + rnd() * 0.08, col = new T3.Color(t, t, t);
    f.geo.box(x0, 0.1, z0, x1, h, z1, col, 13, 13, misc);
    misc.box(x0 - 0.15, h, z0 - 0.15, x1 + 0.15, h + 0.7, z0 + 0.15, C("#a9aaa8")); misc.box(x0 - 0.15, h, z1 - 0.15, x1 + 0.15, h + 0.7, z1 + 0.15, C("#a9aaa8")); misc.box(x0 - 0.15, h, z0, x0 + 0.15, h + 0.7, z1, C("#a9aaa8")); misc.box(x1 - 0.15, h, z0, x1 + 0.15, h + 0.7, z1, C("#a9aaa8"));
    if (h > 14) misc.box((x0 + x1) / 2 - 2, h, (z0 + z1) / 2 - 2, (x0 + x1) / 2 + 2, h + 2.8, (z0 + z1) / 2 + 2, C("#b8b8b4"));
    if (shop) { // 1 階のお店: 道に面した側
      const k = Math.floor(rnd() * 8), u0 = (k % 4) / 4, v1 = 1 - (k >> 2) / 2, uv = [u0, v1 - 0.5, u0 + 0.25, v1 - 0.5, u0 + 0.25, v1, u0, v1], y0 = 0.1, y1 = 3.7, e = 0.25;
      if (face === 0) shops.quad([x1, y0, z0 - e], [x0, y0, z0 - e], [x0, y1, z0 - e], [x1, y1, z0 - e], [0, 0, -1], uv, white);
      if (face === 1) shops.quad([x1 + e, y0, z1], [x1 + e, y0, z0], [x1 + e, y1, z0], [x1 + e, y1, z1], [1, 0, 0], uv, white);
      if (face === 2) shops.quad([x0, y0, z1 + e], [x1, y0, z1 + e], [x1, y1, z1 + e], [x0, y1, z1 + e], [0, 0, 1], uv, white);
      if (face === 3) shops.quad([x0 - e, y0, z0], [x0 - e, y0, z1], [x0 - e, y1, z1], [x0 - e, y1, z0], [-1, 0, 0], uv, white);
      const q = 0.9, cc = C(names[k][1]); if (face === 0) misc.box(x0, 3.6, z0 - q, x1, 3.75, z0, cc); if (face === 1) misc.box(x1, 3.6, z0, x1 + q, 3.75, z1, cc); if (face === 2) misc.box(x0, 3.6, z1, x1, 3.75, z1 + q, cc); if (face === 3) misc.box(x0 - q, 3.6, z0, x0, 3.75, z1, cc);
    }
  };
  const house = (x0, z0, x1, z1) => {
    used.push([x0 - 1, z0 - 1, x1 + 1, z1 + 1]); const h = 5.4 + rnd() * 0.8, w = C(pick(["#f2ead9", "#e5ddd0", "#d8dcdc", "#e9d3b8", "#c9b79c", "#f5f3ee"])), r = C(pick(["#4a4f58", "#6b3f34", "#3c4a5c", "#58483a", "#7a4a3a"])), o = 0.5, top = h + 2.2;
    F.house.geo.box(x0, 0.1, z0, x1, h, z1, w, 11, 11.6);
    const zm = (z0 + z1) / 2, xm = (x0 + x1) / 2, a = Math.hypot((z1 - z0) / 2 + o, 2.2);
    if (x1 - x0 > z1 - z0) { misc.quad([x0 - o, h - 0.1, z1 + o], [x1 + o, h - 0.1, z1 + o], [x1 + o, top, zm], [x0 - o, top, zm], [0, 0.85, 0.5], null, r); misc.quad([x1 + o, h - 0.1, z0 - o], [x0 - o, h - 0.1, z0 - o], [x0 - o, top, zm], [x1 + o, top, zm], [0, 0.85, -0.5], null, r); misc.tri([x1, h, z1], [x1, h, z0], [x1, top - 0.2, zm], [1, 0, 0], w); misc.tri([x0, h, z0], [x0, h, z1], [x0, top - 0.2, zm], [-1, 0, 0], w); }
    else { misc.quad([x1 + o, h - 0.1, z1 + o], [x1 + o, h - 0.1, z0 - o], [xm, top, z0 - o], [xm, top, z1 + o], [0.5, 0.85, 0], null, r); misc.quad([x0 - o, h - 0.1, z0 - o], [x0 - o, h - 0.1, z1 + o], [xm, top, z1 + o], [xm, top, z0 - o], [-0.5, 0.85, 0], null, r); misc.tri([x0, h, z1], [x1, h, z1], [xm, top - 0.2, z1], [0, 0, 1], w); misc.tri([x1, h, z0], [x0, h, z0], [xm, top - 0.2, z0], [0, 0, -1], w); }
  };
  // 目印になる建物を先に置く
  const sign = (text, x, y, z, w, h, ry, bg, fg) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, h), glow({ map: canvasTex(512, Math.round(512 * h / w), (c, a, b) => { c.fillStyle = bg; c.fillRect(0, 0, a, b); c.fillStyle = fg; c.font = `bold ${b * 0.62}px ${JP}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, a / 2, b * 0.53, a * 0.92); }), emissive: 0xffffff, emissiveIntensity: 0 }, 0)); m.material.emissiveMap = m.material.map; nightMats[nightMats.length - 1][1] = 0.7; m.position.set(x, y, z); m.rotation.y = ry; city.add(m); };
  used.push([325, 100, 445, 246]);   // 駅前広場
  F.office.geo.box(335, 0.1, VIA + 9, 435, 13, VIA + 30, white, 13, 13, misc); misc.box(330, 5, VIA + 30, 440, 5.5, VIA + 37, C("#e8e8e4")); for (let x = 336; x < 440; x += 17) misc.box(x, 0.1, VIA + 35.4, x + 0.6, 5, VIA + 36, C("#9aa0a4")); sign("桜 台 駅", 385, 9.4, VIA + 30.2, 26, 5, 0, "#1f6b4f", "#ffffff");
  used.push([600, 440, 700, 512]); F.dark.geo.box(618, 0.1, 470, 682, 26, 500, white, 13, 13, misc); F.office.geo.box(604, 0.1, 476, 618, 12, 500, white, 13, 13, misc); F.office.geo.box(682, 0.1, 476, 696, 12, 500, white, 13, 13, misc); sign("市 役 所", 650, 23, 500.2, 24, 4.4, 0, "#77808a", "#ffffff");
  used.push([590, 8, 700, 70]); F.conc.geo.box(600, 0.1, 26, 690, 24, 50, white, 13, 13, misc); F.conc.geo.box(630, 0.1, 18, 660, 9, 26, white, 13, 13, misc); sign("青葉病院", 645, 20.5, 25.8, 22, 4.4, Math.PI, "#ffffff", "#1c5fa8"); sign("＋", 645, 6.4, 17.8, 4, 4, Math.PI, "#ffffff", "#d22a2a");
  used.push([8, 545, 130, 700]); F.conc.geo.box(60, 0.1, 560, 74, 13, 670, white, 13, 13, misc); misc.box(18, 0.1, 566, 54, 0.22, 664, C("#cdb78c")); misc.box(66, 13, 600, 74, 17, 612, C("#e8e4da")); sign("桜台小", 59.8, 10.5, 606, 12, 3, -Math.PI / 2, "#cfc8ba", "#333333");
  used.push([290, 690, 480, 752]); for (let k = 0; k < 3; k++) F.apt.geo.box(296 + k * 62, 0.1, 722, 346 + k * 62, 19.5, 736, white, 13, 13, misc);
  used.push([430, 300, 512, 420]); F.brick.geo.box(462, 0.1, 340, 505, 13, 386, white, 13, 13, misc); sign("市立図書館", 505.2, 10, 363, 18, 2.8, Math.PI / 2, "#5a3426", "#fff4dd");
  // 南の街: ショッピングモールと体育館
  used.push([255, 765, 512, 1005]); F.office.geo.box(300, 0.1, 812, 470, 17, 930, white, 13, 13, misc); F.conc.geo.box(330, 17, 850, 440, 23, 920, white, 13, 13, misc); misc.box(296, 4.6, 803, 474, 5.2, 813, C("#e8553a")); sign("みなみモール", 385, 11.5, 811.7, 60, 8, Math.PI, "#d8442c", "#ffffff"); sign("みなみモール", 470.3, 11.5, 870, 44, 6, Math.PI / 2, "#d8442c", "#ffffff");
  misc.flat(385, 787, 190, 30, 0, 0.19, C("#77797c")); for (let x = 295; x <= 475; x += 6) misc.flat(x, 780, 0.14, 11, 0, 0.2, C("#f1f1ec")); for (let n = 0; n < 24; n++) { const x = 298 + Math.floor(rnd() * 29) * 6, c = C(pick(["#f2f2f0", "#aeb4b9", "#b3261e", "#24508f", "#1e2124"])); if (!free(x - 0.1, 0, x + 0.1, 1)) continue; used.push([x - 1, 0, x + 1, 1]); misc.box(x - 0.85, 0.45, 778, x + 0.85, 1.05, 782.2, c); misc.box(x - 0.75, 1.05, 779, x + 0.75, 1.6, 781.6, C("#26323a")); }
  for (let x = 268; x < 510; x += 15) for (const z of [955, 985]) trees.push([x, z, 0.9 + rnd() * 0.3, 0]);
  used.push([530, 1075, 640, 1200]); { const g = F.conc.geo; g.box(552, 0.1, 1090, 630, 9, 1185, white, 13, 13, misc); for (let k = 0; k < 6; k++) { const t0 = k / 6 * Math.PI, t1 = (k + 1) / 6 * Math.PI, P = (t, z) => [591 - Math.cos(t) * 40, 9 + Math.sin(t) * 9, z]; misc.quad(P(t0, 1186), P(t0, 1089), P(t1, 1089), P(t1, 1186), [-Math.cos((t0 + t1) / 2), Math.sin((t0 + t1) / 2), 0], null, C("#5f8fa8")); for (const [z, s] of [[1186, 1], [1089, -1]]) { const a = P(t0, z), b = P(t1, z), o = [591, 9, z]; misc.tri(...(s > 0 ? [o, b, a] : [o, a, b]), [0, 0, s], C("#e8ecec")); } } sign("総合体育館", 551.7, 6.2, 1135, 30, 4, -Math.PI / 2, "#2d5f86", "#ffffff"); }
  // 高架と電車
  const cg = C("#b5b5af"); misc.box(-500, 7.2, VIA - 5, 1300, 8.6, VIA + 5, cg); misc.box(-500, 8.6, VIA - 5, 1300, 9.6, VIA - 4.7, cg); misc.box(-500, 8.6, VIA + 4.7, 1300, 9.6, VIA + 5, cg);
  for (let x = -490; x < 1300; x += 20) if (!X.some(v => Math.abs(v - x - 1) < 9)) misc.box(x, 0, VIA - 3, x + 2, 7.2, VIA + 3, cg);
  { const tg = new Geo(); for (let k = 0; k < 6; k++) { const x = k * 20.3; tg.box(x, 9.2, -1.45, x + 19.8, 12.7, 1.45, C("#d9dde0")); for (const s of [-1, 1]) { const z = s * 1.47, a = Math.min(z, z * 1.001), q = (y0, y1, c, x0, x1) => tg.box(x0, y0, z - 0.02, x1, y1, z + 0.02, c); q(9.9, 10.3, C("#1f8a5a"), x, x + 19.8); for (let w = 0; w < 6; w++) q(10.7, 11.9, C("#26343e"), x + 0.8 + w * 3.2, x + 3 + w * 3.2); } } train = tg.mesh(plain); train.position.set(-600, 0, VIA); city.add(train); }
  // 街区ごとに道沿いへ建物を並べる
  const KIND = [["home", "shop", "tall"], ["park", "tall", "tall"], ["home", "home", "tall"], ["shop", "mall", "tall"], ["home", "apt", "home"]];
  const lot = (b, kind, along, side, x0, x1, z0, z1) => {
    // side: 0 北側の道に面する, 1 東, 2 南, 3 西
    const hor = side === 0 || side === 2, a0 = hor ? x0 : z0, a1 = hor ? x1 : z1; let a = a0 + 9 + rnd() * 3;
    while (a < a1 - 9) {
      const homeish = kind === "home" || (kind === "apt" && rnd() < 0.3), w = homeish ? 9 + rnd() * 4 : 12 + rnd() * 10, d = homeish ? 8 + rnd() * 2 : 13 + rnd() * 7, set = 3.5 + (homeish ? 1.2 + rnd() * 1.5 : 0.2);
      if (a + w > a1 - 8) break;
      let r; const o = b ? 1 : -1;
      if (side === 0) r = [a, z0 + (b ? set : -set - d), a + w, z0 + (b ? set + d : -set)];
      if (side === 2) r = [a, z1 - (b ? set + d : -set), a + w, z1 - (b ? set : -set - d)];
      if (side === 1) r = [x1 - (b ? set + d : -set), a, x1 - (b ? set : -set - d), a + w];
      if (side === 3) r = [x0 + (b ? set : -set - d), a, x0 + (b ? set + d : -set), a + w];
      if (okIn(b, ...r, 3.4) && free(...r)) {
        const face = b ? side : (side + 2) % 4;
        if (homeish) house(...r);
        else if (kind === "apt") tower(pick([F.apt, F.apt2]), ...r, 13 + Math.floor(rnd() * 3) * 3.25, face, rnd() < 0.3);
        else if (kind === "shop") tower(pick([F.conc, F.brick, F.apt2, F.apt]), ...r, 6.5 + Math.floor(rnd() * 4) * 3.25, face, rnd() < 0.85);
        else tower(pick([F.office, F.dark, F.conc, F.brick, F.apt]), ...r, 13 + Math.floor(rnd() * 7) * 3.25, face, rnd() < 0.8);
      }
      a += w + (homeish ? 2 + rnd() * 4 : 0.8 + rnd() * 2);
    }
  };
  for (const b of BLOCKS) { const k = (KIND[b.j] || [])[b.i]; if (!k || k === "park" || k === "mall") continue; for (let s = 0; s < 4; s++) lot(b, k, 0, s, b.x0, b.x1, b.z0, b.z1); 
    for (let n = 0; n < 16; n++) { const x = lerp(b.x0 + 34, b.x1 - 50, rnd()), z = lerp(b.z0 + 34, b.z1 - 50, rnd()), w = 12 + rnd() * 10, d = 12 + rnd() * 8; if (okIn(b, x, z, x + w, z + d, 24) && free(x, z, x + w, z + d)) k === "home" ? house(x, z, x + 10, z + 8.5) : tower(pick([F.apt, F.conc, F.office]), x, z, x + w, z + d, 9.75 + Math.floor(rnd() * 6) * 3.25, 0, false); } }
  for (let s = 0; s < 4; s++) lot(null, s === 1 ? "shop" : "home", 0, s, OUT.x0, OUT.x1, OUT.z0, OUT.z1);
  for (let n = 0; n < 230; n++) { const s = Math.floor(rnd() * 4), t = rnd() * (OUT.z1 + 90) - 40, o = 24 + rnd() * 60, x = s === 1 ? 785 + o : s === 3 ? -5 - o - 10 : t, z = s === 0 ? -5 - o - 9 : s === 2 ? OUT.z1 + o : t; if ((s === 0 || s === 2) && t > 840) continue; if (okIn(null, x, z, x + 10, z + 8.5, 14) && free(x, z, x + 10, z + 8.5)) house(x, z, x + 10, z + 8.5); }
  // 公園: 池・小道・桜
  { const pond = new T3.Mesh(new T3.CircleGeometry(30, 40), new T3.MeshPhongMaterial({ color: "#4f8ea6", shininess: 90, specular: 0x99bbcc })); pond.rotation.x = -Math.PI / 2; pond.scale.set(1.5, 1, 1); pond.position.set(110, 0.2, 400); city.add(pond);
    const rim = new T3.Mesh(new T3.RingGeometry(30, 32.5, 40), new T3.MeshLambertMaterial({ color: "#c9b994" })); rim.rotation.x = -Math.PI / 2; rim.scale.set(1.5, 1, 1); rim.position.set(110, 0.19, 400); rim.receiveShadow = true; city.add(rim);
    for (let n = 0; n < 130; n++) { const x = 12 + rnd() * 226, z = 262 + rnd() * 246; if (((x - 110) / 1.5) ** 2 + (z - 400) ** 2 > 36 ** 2) trees.push([x, z, 0.9 + rnd() * 0.5, rnd() < 0.45 ? 1 : 0]); } }
  // 街路樹・街灯・電柱
  const viaClear = z => Math.abs(z - VIA) > 9;
  const along = (x0, z0, x1, z1, fn, st, off0) => { const l = Math.hypot(x1 - x0, z1 - z0); for (let d = off0; d < l - off0 + 1; d += st) fn(lerp(x0, x1, d / l), lerp(z0, z1, d / l), Math.atan2(x1 - x0, -(z1 - z0))); };
  for (let i = 0; i < 4; i++) for (let j = 0; j <= JM; j++) for (const [di, dj] of [[1, 0], [0, 1]]) {
    if (i + di > 3 || j + dj > JM) continue; const hw = di ? hwJ(j) : hwI(i); const x0 = X[i], z0 = Z[j], x1 = X[i + di], z1 = Z[j + dj], ox = dj, oz = di, per = (di ? j === 0 || j === JM : i === 0 || i === 3), pink = (i + j) % 2 === 0 ? 1 : 0;
    const off = per ? RBIG + 6 : 30 + (hw - HW);
    for (const s of [-1, 1]) along(x0 + ox * s * (hw + 0.9), z0 + oz * s * (hw + 0.9), x1 + ox * s * (hw + 0.9), z1 + oz * s * (hw + 0.9), (x, z) => { if (!viaClear(z) || roadDist(x, z) > -0.4) return; if (!nearStop(x, z)) trees.push([x, z, 0.72 + rnd() * 0.18, per ? 1 : pink]); }, 17, off);
    along(x0 + ox * (hw + 0.6), z0 + oz * (hw + 0.6), x1 + ox * (hw + 0.6), z1 + oz * (hw + 0.6), (x, z, th) => { if (viaClear(z) && !nearStop(x, z) && roadDist(x, z) < -0.2) lamps.push([x, z, th, 1]); }, 34, off + 8);
    along(x0 - ox * (hw + 0.6), z0 - oz * (hw + 0.6), x1 - ox * (hw + 0.6), z1 - oz * (hw + 0.6), (x, z, th) => { if (viaClear(z) && !nearStop(x, z) && roadDist(x, z) < -0.2) lamps.push([x, z, th, -1]); }, 34, off + 25);
    if (per) along(x0 - ox * (i || j ? -1 : 1) * 7.4, z0 - oz * (i || j ? -1 : 1) * 7.4, x1 - ox * (i || j ? -1 : 1) * 7.4, z1 - oz * (i || j ? -1 : 1) * 7.4, (x, z, th) => { if (viaClear(z) && roadDist(x, z) < -0.5) poles.push([x, z, th]); }, 32, RBIG + 6);
  }
  // ---- 高速道路と空港 ----
  { const cw = C("#c3c6c5"), gr = C("#1c7a4c"), org = C("#f0672a"), wl = C("#9fb0a8");
    for (const z of [Z[1], Z[2]]) {
      for (const s of [-1, 1]) for (let x = HX0; x < HX1; x += 10) { const e = z + s * (HA + 0.5); misc.box(x, 0.1, e - 0.12, x + 9.9, 1.0, e + 0.12, cw); if (Math.floor(x / 150) % 3 === 0) misc.box(x, 1, e - 0.05, x + 9.8, 3.8, e + 0.05, wl); }
      for (let x = HX0 + 5; x < HX1; x += 10) { misc.box(x - 0.06, 0, z - 0.06, x + 0.06, 0.8, z + 0.06, org); misc.box(x - 5, 0.5, z - 0.03, x + 5, 0.68, z + 0.03, C("#e4e8ea")); }   // 中央のガードレール
      for (let x = HX0 + 20; x < HX1; x += 45) lamps.push([x, z - HA - 0.8, Math.PI / 2, -1]);
      // 料金所
      misc.box(GATE - 6, 5.4, z - 12, GATE + 6, 6.3, z + 12, C("#6b2f9a")); for (const s of [-1, 1]) { misc.box(GATE - 3, 0.1, z + s * 9.6 - 0.9, GATE + 3, 3, z + s * 9.6 + 0.9, C("#cfd6d8")); misc.box(GATE - 0.2, 3, z + s * 9.6 - 0.2, GATE + 0.2, 5.4, z + s * 9.6 + 0.2, cw); }
      for (const q of [-1, 1]) sign("ETC 高速入口・出口  20km/h", GATE + q * 6.1, 5.85, z, 20, 0.85, q * Math.PI / 2, "#6b2f9a", "#ffffff");
      // 緑の案内標識
      for (const [x, t, ry] of [[965, "みなと空港  2km", -1], [HX1 - 700, "みなと空港  700m", -1], [HX1 - 160, "みなと空港  出口", -1], [HX1 - 110, "桜台市街  2km", 1], [1600, "桜台市街  700m", 1], [1080, "桜台  出口", 1]]) { for (const s of [-1, 1]) misc.box(x - 0.18, 0, z + s * 9.4 - 0.18, x + 0.18, 9.4, z + s * 9.4 + 0.18, C("#8b9296")); misc.box(x - 0.12, 9.1, z - 9.4, x + 0.12, 9.4, z + 9.4, C("#8b9296")); sign(t, x + ry * 0.25, 7.6, z + ry * 3.9, 7.4, 2.5, ry * Math.PI / 2, "#0f7a45", "#ffffff"); }
      // 街の中から入口への案内
      for (const x of [X[1] + 95, X[2] + 60, X[3] - 45]) { misc.box(x - 0.1, 0, z - HA - 1.5, x + 0.1, 7.4, z - HA - 1.3, C("#8b9296")); misc.box(x - 0.08, 7.1, z - HA - 1.4, x + 0.08, 7.3, z - 2.2, C("#8b9296")); sign("↑ 高速道路 空港", x - 0.2, 6.1, z - 5, 6, 1.9, -Math.PI / 2, "#0f7a45", "#ffffff"); }
    }
    for (let n = 0; n < 800; n++) { const x = 830 + rnd() * (960 + AP), z = 130 + rnd() * 520; if (roadDist(x, z) < -6 && Math.abs(z - VIA) > 12 && free(x - 2, z - 2, x + 2, z + 2)) trees.push([x, z, 0.8 + rnd() * 0.7, 0]); }
    for (let n = 0; n < 130; n++) { const x = 900 + rnd() * (800 + AP), z = rnd() < 0.5 ? 150 + rnd() * 60 : 545 + rnd() * 90; if (okIn(null, x, z, x + 10, z + 8.5, 14) && free(x, z, x + 10, z + 8.5)) house(x, z, x + 10, z + 8.5); }
    F.office.geo.box(3000, 0.1, 300, 3160, 16, 470, white, 13, 13, misc); for (const [z, s] of [[300, -1], [470, 1]]) { misc.box(2995, 5.2, Math.min(z, z + s * 24), 3165, 5.8, Math.max(z, z + s * 24), C("#eef0ee")); for (let x = 3000; x < 3165; x += 20) misc.box(x, 0.1, z + s * 22, x + 0.6, 5.2, z + s * 22 + 0.6, cw); sign("みなと空港", 3080, 11.5, z + s * 0.3, 34, 6, s < 0 ? Math.PI : 0, "#1d4f91", "#ffffff"); }
    F.conc.geo.box(3185, 0.1, 375, 3195, 34, 385, white, 13, 13, misc); misc.box(3181, 34, 371, 3199, 39, 389, C("#48606e")); misc.box(3180, 39, 370, 3200, 40, 390, C("#e8e8e4"));
    misc.flat(3080, 40, 900, 60, 0, 0.2, C("#77797c")); misc.flat(3080, 130, 420, 90, 0, 0.19, C("#9b9d9c"));   // 滑走路と駐機場
    const jet = (g, x, z) => { const w = C("#f4f5f5"), b = C("#1d63b0"), y = 3.6; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832, c = (k + 1) / 10 * 6.2832, P = (t, f, q) => [x + f, y + Math.sin(t) * 2 * q, z + Math.cos(t) * 2 * q], nn = [0, Math.sin(a), Math.cos(a)]; g.quad(P(a, -15, 1), P(a, 13, 1), P(c, 13, 1), P(c, -15, 1), nn, null, w); g.quad(P(a, 13, 1), P(a, 17, 0.1), P(c, 17, 0.1), P(c, 13, 1), nn, null, w); g.quad(P(a, -21, 0.3), P(a, -15, 1), P(c, -15, 1), P(c, -21, 0.3), nn, null, w); }
      g.box(x - 3, y - 0.9, z - 17, x + 3, y - 0.5, z + 17, w); g.box(x - 20, y + 1, z - 6, x - 17, y + 1.3, z + 6, w); g.box(x - 21, y + 1, z - 0.2, x - 16.5, y + 7, z + 0.2, b); for (const s of [-1, 1]) g.box(x - 1, y - 2.6, z + s * 6 - 0.8, x + 4, y - 1, z + s * 6 + 0.8, b); g.box(x - 2, 0.1, z - 2.4, x - 1, 2, z + 2.4, C("#33383b")); g.box(x + 11, 0.1, z - 0.3, x + 11.6, 2, z + 0.3, C("#33383b")); };
    for (const x of [2970, 3050, 3130]) jet(misc, x, 135); const jg = new Geo(); jet(jg, 0, 0); plane = jg.mesh(new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide }), true); city.add(plane);
    const hm = new Geo(); for (const [x, z] of mkHwy) hm.flat(x, z, HX1 - HX0, 0.15, 0, 0.013, wh); city.add(hm.mesh(mm.material)); }
  for (const f of Object.values(F)) city.add(f.geo.mesh(f.mat, true));
  // 電柱と電線
  const wires = []; for (let k = 0; k < poles.length; k++) { const [x, z, th] = poles[k]; misc.box(x - 0.14, 0, z - 0.14, x + 0.14, 9, z + 0.14, C("#8e8b85")); const c = Math.cos(th), s = Math.sin(th); misc.box(x - Math.abs(c) * 0.9 - 0.06, 8.2, z - Math.abs(s) * 0.9 - 0.06, x + Math.abs(c) * 0.9 + 0.06, 8.32, z + Math.abs(s) * 0.9 + 0.06, C("#6c6a66"));
    const n = poles[k + 1]; if (n && Math.hypot(n[0] - x, n[1] - z) < 40) for (const o of [-0.8, 0, 0.8]) for (let q = 0; q < 6; q++) { const sag = t => 8.35 - 0.7 * 4 * t * (1 - t); wires.push(lerp(x, n[0], q / 6) + c * o, sag(q / 6), lerp(z, n[1], q / 6) + s * o, lerp(x, n[0], (q + 1) / 6) + c * o, sag((q + 1) / 6), lerp(z, n[1], (q + 1) / 6) + s * o); } }
  const wg = new T3.BufferGeometry(); wg.setAttribute("position", new T3.Float32BufferAttribute(wires, 3)); city.add(new T3.LineSegments(wg, new T3.LineBasicMaterial({ color: 0x33363a })));
  // 街灯
  const lg = new Geo(); for (const [x, z, th, s] of lamps) { misc.box(x - 0.07, 0, z - 0.07, x + 0.07, 6.6, z + 0.07, C("#5f666b")); const ix = -Math.cos(th) * s, iz = -Math.sin(th) * s, ax = x + ix * 1.6, az = z + iz * 1.6; misc.box(Math.min(x, ax) - 0.05, 6.5, Math.min(z, az) - 0.05, Math.max(x, ax) + 0.05, 6.62, Math.max(z, az) + 0.05, C("#5f666b")); lg.box(ax - 0.3, 6.4, az - 0.3, ax + 0.3, 6.5, az + 0.3, C("#fff2d0")); }
  city.add(lg.mesh(glow({ vertexColors: true, emissive: 0xffdf9e, emissiveIntensity: 0 }, 1.6)));
  // 街灯の下の明るい輪 (夜だけ見せる)
  const poolT = canvasTex(64, 64, (c) => { const r = c.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, "rgba(255,214,140,.8)"); r.addColorStop(1, "rgba(255,214,140,0)"); c.fillStyle = r; c.fillRect(0, 0, 64, 64); });
  const pg = new Geo(); for (const [x, z, th, s] of lamps) pg.flat(x - Math.cos(th) * s * 2.6, z - Math.sin(th) * s * 2.6, 15, 15, th, 0.18, white);
  const pools = pg.mesh(new T3.MeshBasicMaterial({ map: poolT, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, fog: false })); pools.receiveShadow = false; pools.name = "pools"; city.add(pools);
  city.add(misc.mesh(plain, true), shops.mesh(shopM));
  // 木: 幹と葉 (緑と桜)
  const trunk = new T3.InstancedMesh(new T3.CylinderGeometry(0.11, 0.17, 2.6, 6), new T3.MeshLambertMaterial({ color: "#6a5240" }), trees.length);
  const leafG = new T3.IcosahedronGeometry(1, 1), leaf = new T3.InstancedMesh(leafG, new T3.MeshLambertMaterial({ flatShading: true }), trees.length * 3), M = new T3.Matrix4(), Q = new T3.Quaternion(), V = new T3.Vector3(), S = new T3.Vector3();
  trees.forEach(([x, z, k, pink], n) => { M.compose(V.set(x, 1.3 * k + 0.1, z), Q.identity(), S.set(k, k, k)); trunk.setMatrixAt(n, M);
    for (let q = 0; q < 3; q++) { const a = q * 2.1 + rnd() * 2, r = q ? 0.75 : 0; Q.setFromAxisAngle(V.set(0, 1, 0), rnd() * 6); M.compose(V.set(x + Math.cos(a) * r * k, (3.5 + (q ? -0.1 : 0.75) + rnd() * 0.3) * k, z + Math.sin(a) * r * k), Q, S.set(1.35 * k, 1.15 * k, 1.35 * k)); leaf.setMatrixAt(n * 3 + q, M);
      leaf.setColorAt(n * 3 + q, new T3.Color(pink ? pick(["#f4b9cb", "#f8c9d7", "#eea6bd"]) : pick(["#4f8a3d", "#5c9945", "#437a37"]))); } });
  trunk.castShadow = leaf.castShadow = true; city.add(trunk, leaf);
  // 遠くの山
  const hg = new Geo(); for (const [R, hh, col] of [[950, 120, "#7f9db0"], [800, 60, "#6d8f7c"]]) { let py = 0; for (let k = 0; k <= 72; k++) { const a = k / 72 * Math.PI * 2, y = hh * (0.45 + 0.3 * Math.sin(a * 5 + R) + 0.25 * Math.sin(a * 11 + 1)); if (k) { const b = (k - 1) / 72 * Math.PI * 2, p = (t, q) => [390 + Math.sin(t) * R, q, 380 - Math.cos(t) * R]; hg.quad(p(b, -5), p(a, -5), p(a, y), p(b, py), [0, 1, 0], null, C(col)); } py = y; } }
  const hm = hg.mesh(new T3.MeshBasicMaterial({ vertexColors: true, side: T3.DoubleSide, fog: false })); hm.name = "hills"; hillsM = hm; hm.receiveShadow = false; city.add(hm);
  buildSignals(); SHB = [facade, sign, asph, white];
}
let allStops = [];
const nearStop = (x, z) => allStops.some(s => { const u = (x - s.x) * s.d[0] + (z - s.z) * s.d[1], v = (x - s.x) * s.l[0] + (z - s.z) * s.l[1]; return u > -13 && u < 3 && Math.abs(v) < 6; });
function buildSignals() {   // 信号機: 交差点の向こう側に、入ってくる車から見えるように
  const pg = new Geo(), dk = C("#4c5359"), box = C("#e6e8e6"), lampG = new T3.CircleGeometry(0.19, 16), mats = {};
  const n = []; for (let i = 0; i < 4; i++) for (let j = 0; j <= JM; j++) if (!isCorner(i, j)) for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) if (nodeAt(i - dx, j - dz)) n.push([i, j, dx, dz]);
  const inst = new T3.InstancedMesh(lampG, new T3.MeshBasicMaterial({ fog: false, toneMapped: false }), n.length * 4), M = new T3.Matrix4(), Q = new T3.Quaternion(), S = new T3.Vector3(1, 1, 1), Y = new T3.Vector3(0, 1, 0);
  n.forEach(([i, j, dx, dz], k) => {   // (dx,dz) = 車の進む向き
    const lx = dz, lz = -dx, hw = hwD([dx, dz], i, j), ff = 18.8 + offD([dx, dz], i, j), arm = hw > HW ? 5.2 : 3.4, px = X[i] + dx * ff + lx * (hw + 0.8), pz = Z[j] + dz * ff + lz * (hw + 0.8), hx = px - lx * arm, hz = pz - lz * arm;
    pg.box(px - 0.1, 0, pz - 0.1, px + 0.1, 6.2, pz + 0.1, dk); pg.box(Math.min(px, hx) - 0.05, 5.95, Math.min(pz, hz) - 0.05, Math.max(px, hx) + 0.05, 6.05, Math.max(pz, hz) + 0.05, dk);
    const wx = Math.abs(lx) * 0.8 + 0.12, wz = Math.abs(lz) * 0.8 + 0.12; pg.box(hx - wx, 5.2, hz - wz, hx + wx, 5.75, hz + wz, box); pg.box(hx - Math.abs(lx) * 0.3 - 0.12, 4.7, hz - Math.abs(lz) * 0.3 - 0.12, hx + Math.abs(lx) * 0.3 + 0.12, 5.18, hz + Math.abs(lz) * 0.3 + 0.12, box);
    const ry = Math.atan2(-dx, -dz); Q.setFromAxisAngle(Y, ry);
    for (let q = 0; q < 4; q++) { const o = q < 3 ? (1 - q) * 0.52 : 0; M.compose(new T3.Vector3(hx + lx * o - dx * 0.16, q < 3 ? 5.475 : 4.94, hz + lz * o - dz * 0.16), Q, S); inst.setMatrixAt(k * 4 + q, M); inst.setColorAt(k * 4 + q, C("#222222")); }   // 左から 青 黄 赤、下に右折矢印
    sigHeads.push({ i, j, axis: dx ? 1 : 0, k: k * 4, st: "" });
  });
  sigHeads.mesh = inst; inst.frustumCulled = false; city.add(pg.mesh(plain, true), inst);
}
function updateSignals() {
  const m = sigHeads.mesh; let ch = false;
  for (const h of sigHeads) { const s = sig(h.i, h.j, h.axis); if (s === h.st) continue; h.st = s; ch = true;
    m.setColorAt(h.k, C(s === "g" ? "#19e6b0" : "#0c3b33")); m.setColorAt(h.k + 1, C(s === "y" ? "#ffc21a" : "#4a3a10")); m.setColorAt(h.k + 2, C(s === "r" || s === "a" ? "#ff3524" : "#46120e")); m.setColorAt(h.k + 3, C(s === "a" ? "#19e6b0" : "#1a2422")); }
  if (ch) m.instanceColor.needsUpdate = true;
}

// ---------- 停留所 ----------
let stopGrp = null, boxMesh = null, beacon = null;
function buildStops(path) {
  if (stopGrp) { scene.remove(stopGrp); stopGrp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); } }); }
  stopGrp = new T3.Group(); scene.add(stopGrp); const G = new Geo();
  const tx = {}; for (const s of path.stops) {
    const P = (f, l) => [s.x + s.d[0] * f + s.l[0] * l, s.z + s.d[1] * f + s.l[1] * l], [x, z] = P(0.3, 0.7);
    G.box(x - 0.04, 0.1, z - 0.04, x + 0.04, 2.6, z + 0.04, C("#d8dadb")); G.box(x - 0.22, 0.14, z - 0.22, x + 0.22, 0.26, z + 0.22, C("#77797a"));
    const t = tx[s.name] || (tx[s.name] = canvasTex(256, 384, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = "#1f8a5a"; c.beginPath(); c.arc(128, 112, 108, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(128, 112, 92, 0, 7); c.fill(); c.fillStyle = "#1f8a5a"; c.fillRect(20, 84, 216, 56); c.fillStyle = "#fff"; c.font = "bold 40px " + JP; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(s.name, 128, 113, 204); c.fillStyle = "#1f8a5a"; c.font = "bold 24px " + JP; c.fillText("桜台バス", 128, 60); c.fillStyle = "#f6f6f0"; c.fillRect(30, 232, 196, 146); c.fillStyle = "#555"; for (let k = 0; k < 9; k++) c.fillRect(42, 246 + k * 14, 60 + ((k * 37) % 100), 5); }));
    const sg = new T3.Mesh(new T3.PlaneGeometry(0.9, 1.35), new T3.MeshLambertMaterial({ map: t, side: T3.DoubleSide, alphaTest: 0.4, emissive: 0x333333 })); sg.position.set(x, 2.15, z); sg.rotation.y = -s.th; stopGrp.add(sg);
    // 屋根とベンチ
    const a = P(-9.5, 2.6), b = P(-4.5, 2.7), c1 = P(-9.5, 1.1), mn = (p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
    let r = mn(c1, b); G.box(r[0], 2.65, r[1], r[2], 2.78, r[3], C("#3f7d68")); r = mn(P(-9.4, 2.55), P(-4.6, 2.62)); G.box(r[0], 0.5, r[1], r[2], 2.3, r[3], C("#bcd3d6")); r = mn(P(-9, 2.05), P(-5, 2.45)); G.box(r[0], 0.5, r[1], r[2], 0.6, r[3], C("#a8764a"));
    for (const [f, l] of [[-9.4, 2.6], [-4.6, 2.6], [-9.4, 1.2], [-4.6, 1.2]]) { const p = P(f, l); G.box(p[0] - 0.04, 0.1, p[1] - 0.04, p[0] + 0.04, 2.7, p[1] + 0.04, C("#5a6a66")); }
    // 路面の「バス停」
    const rp = P(-13.5, -1.65), rt = tx._r || (tx._r = canvasTex(128, 256, (c) => { c.fillStyle = "#f2c230"; c.font = "bold 104px " + JP; c.textAlign = "center"; c.textBaseline = "middle"; c.save(); c.scale(1, 0.8); c.fillText("バ", 64, 52); c.fillText("ス", 64, 160); c.fillText("停", 64, 268); c.restore(); }));
    const rm = new T3.Mesh(new T3.PlaneGeometry(1.9, 5), new T3.MeshLambertMaterial({ map: rt, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); rm.position.set(rp[0], 0.014, rp[1]); rm.rotation.set(-Math.PI / 2, 0, -s.th, "YXZ"); rm.rotation.order = "YXZ"; rm.rotation.y = -s.th; rm.rotation.z = 0; rm.receiveShadow = true; stopGrp.add(rm);
  }
  stopGrp.add(G.mesh(plain, true));
  // 次の停留所の停車枠
  const bg = new Geo(), y = C("#ffcc1f"), F0 = RE - DF - 0.1, F1 = FR - DF, L0 = 0.35, L1 = 0.45 + BW * 2;   // 枠: 前ドアが標柱に合う位置
  for (const [a, b, w, l] of [[(F0 + F1) / 2, L0, 0.14, F1 - F0], [(F0 + F1) / 2, L1, 0.14, F1 - F0], [F0, (L0 + L1) / 2, L1 - L0, 0.14], [F1, (L0 + L1) / 2, L1 - L0, 0.3]]) bg.flat(b, -a, w, l, 0, 0.03, y);
  boxMesh = bg.mesh(new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); boxMesh.receiveShadow = false; stopGrp.add(boxMesh);
}

// ---------- バスの 3D モデル。局所座標: 後ろの車軸の真下が原点、前 = -z ----------
let BL = 5.3, FR = 7.6, RE = -2.9, BW = 1.25;    // ホイールベース / 前端 / 後端 / 半幅
let DF = 6.7, DM = 2.7, CAP = 60; const DOOR_F = [6.15, 7.25], DOOR_M = [2.0, 3.4];   // 前ドア / 中ドアの位置
const busG = new T3.Group(), body = new T3.Group(); busG.add(body); scene.add(busG); busG.rotation.order = "YXZ";
let BT = BUSES.diesel, wheels = [], leaves = [], indL = [], indR = [], brakeM, headM, revM, swheel, dashC, dashT, ledT = [], cockpit, wipers = [], mirrors = [], spot;
const SEATS = [];
// 車種の寸法と設定を切り替える。道筋を作る前に呼ぶ (車幅で停車位置が変わる)
function setDims(kind) {
  BT = BUSES[kind]; [BL, FR, RE, BW, DF, DM] = BT.dims || [5.3, 7.6, -2.9, 1.25, 6.7, 2.7]; CAP = BT.cap || 60; WR = BT.r || 0.48; PULL = HW - 0.4 - BW - LANE; DMAX = BT.dm || 0.82; TU = tuneOf(kind); if (CARDS) CARD = CARDS.find(c => c.key === (BT.card || "erga_bus"));
}
let WR = 0.48, CARDS = null;
function buildBus(kind) {
  setDims(kind); for (const m of mirrors) m.rt.dispose(); body.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  body.clear(); busG.clear(); busG.add(body); SEATS.length = 0; wheels = []; leaves = []; indL = []; indR = []; ledT = []; wipers = []; mirrors = [];
  if (BT.small) { BT.small === "taxi" ? buildTaxi() : buildMicro(); return finishBus(); }
  const white = C("#f4f3ec"), green = C(PAINT[TU.col] || BT.main), lime = C(BT.sub), blk = C("#1d2226"), grey = C("#8c9296"), G = new Geo(), IN = new Geo(), bx = (ge, f0, f1, x0, x1, y0, y1, c) => ge.box(x0, y0, -f1, x1, y1, -f0, c);
  const side = (x, f0, f1, y0, y1, c, ge) => bx(ge || G, f0, f1, x < 0 ? -BW : BW - 0.06, x < 0 ? -BW + 0.06 : BW, y0, y1, c);
  const LK = BT.look, CH = LK === "coach", panels = BT.one ? [[-1, RE, DOOR_F[0]], [-1, DOOR_F[1], FR], [1, RE, FR]] : [[-1, RE, DOOR_M[0]], [-1, DOOR_M[1], DOOR_F[0]], [-1, DOOR_F[1], FR], [1, RE, FR]];
  for (const [x, a, b] of panels) { side(x, a, b, 0.32, 0.72, green); side(x, a, b, 0.72, 0.82, lime); side(x, a, b, 0.82, 1.28, CH || LK === "deck" ? green : white); if (CH) side(x, a, Math.min(b, 5.6), 1.28, 1.52, lime); }
  for (const x of [-1, 1]) side(x, RE, FR, 2.42, 2.95, white);
  for (const x of [-1, 1]) for (const f of [RE, -1.3, 0.35, 1.9, 3.4, 4.75, 6.05, 7.22]) side(x, f, f + 0.12, 1.28, 2.42, blk);
  bx(G, RE, FR, -BW, BW, 2.95, 3.02, white); 
  if (RE < -4) for (const x of [-1, 1]) side(x, -2.9, -2.78, 1.28, 2.42, blk);
  if (CH) { bx(G, RE + 0.1, FR - 0.5, -BW + 0.08, BW - 0.08, 3.02, 3.34, white); bx(G, RE + 0.4, 5.4, -BW + 0.07, BW - 0.07, 3.1, 3.2, green); for (const x of [-1, 1]) for (const f of [1.2, 2.5, 3.8]) bx(G, f, f + 1.2, x < 0 ? -BW - 0.012 : BW, x < 0 ? -BW : BW + 0.012, 0.42, 0.98, C("#cfd4d6")); }   // 高速バス: 高い屋根と床下のトランク
  else if (LK === "deck") {   // 2 階建て: 2 階の床・手すり壁・座席・前の風よけ
    bx(G, RE, FR, -BW, BW, 3.02, 3.08, C("#6f7a80")); for (const x of [-1, 1]) { side(x, RE, FR, 3.08, 3.72, green); side(x, RE, FR, 3.72, 3.8, lime); side(x, RE + 0.1, FR - 0.1, 4.05, 4.1, grey); for (let f = RE + 0.1; f < FR; f += 1.45) side(x, f, f + 0.06, 3.8, 4.1, grey); } bx(G, RE, RE + 0.06, -BW, BW, 3.08, 3.8, green); bx(G, FR - 0.07, FR, -BW, BW, 3.08, 3.8, green);
    for (let f = -2.2; f < 6.4; f += 0.85) for (const x of [-0.9, -0.45, 0.45, 0.9]) { bx(G, f, f + 0.42, x - 0.2, x + 0.2, 3.4, 3.5, C("#2f6fb0")); bx(G, f - 0.08, f + 0.02, x - 0.2, x + 0.2, 3.45, 4.0, C("#2b639c")); } }
  else if (LK === "hyb") { bx(G, 1.2, 4.6, -1.05, 1.05, 3.02, 3.36, C("#e6e8e6")); bx(G, 1.2, 4.6, -1.06, 1.06, 3.1, 3.18, green); bx(G, -2.2, -0.4, -0.8, 0.8, 3.02, 3.22, C("#dfe0dc")); }
  else if (!BT.kw) { bx(G, -1.6, 1.2, -0.8, 0.8, 3.02, 3.24, C("#dfe0dc")); bx(G, 3.4, 5, -0.7, 0.7, 3.02, 3.2, C("#dfe0dc")); }
  else if (kind === "ev") { bx(G, -2.4, 0.6, -1.05, 1.05, 3.02, 3.32, C("#e6e8e6")); bx(G, 1.2, 5.6, -1.05, 1.05, 3.02, 3.32, C("#e6e8e6")); bx(G, -2.4, 5.6, -1.06, 1.06, 3.06, 3.12, green); }   // 屋根の電池
  else { bx(G, -2.6, 6.4, -1.15, 1.15, 3.02, 3.46, white); bx(G, -2.6, 6.4, -1.16, 1.16, 3.1, 3.18, green); bx(G, 6.4, 6.9, -1.1, 1.1, 3.02, 3.26, white); }   // 屋根の水素タンク

  bx(G, FR - 0.07, FR, -BW, BW, 0.32, 0.8, green); bx(G, FR - 0.07, FR, -BW, BW, 0.8, 1.18, white); bx(G, FR - 0.07, FR, -BW, BW, 2.42, 2.95, blk);
  for (const x of [-1, 1]) bx(G, FR - 0.1, FR + 0.005, x < 0 ? -BW : BW - 0.1, x < 0 ? -BW + 0.1 : BW, 1.18, 2.42, blk);
  bx(G, FR - 0.02, FR + 0.05, -BW, BW, 0.28, 0.42, C("#2a2f33")); bx(G, FR, FR + 0.03, -0.3, 0.3, 0.5, 0.72, white);
  bx(G, RE, RE + 0.07, -BW, BW, 0.32, 0.8, green); bx(G, RE, RE + 0.07, -BW, BW, 0.8, 1.55, white); bx(G, RE, RE + 0.07, -BW, BW, 2.42, 2.95, blk); bx(G, RE, RE + 0.07, -BW, -0.95, 1.55, 2.42, white); bx(G, RE, RE + 0.07, 0.95, BW, 1.55, 2.42, white);
  bx(G, RE - 0.02, RE, -0.8, 0.8, 0.85, 1.3, C("#3a4146")); bx(G, RE - 0.04, RE + 0.02, -BW, BW, 0.28, 0.44, C("#2a2f33"));
  bx(G, RE + 0.1, FR - 0.1, -1.1, 1.1, 0.25, 0.34, blk);
  const m = G.mesh(new T3.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x333333 }), true); body.add(m);
  // 車輪の収まる黒い部分
  for (const f of [0, BL]) for (const s of [-1, 1]) { const a = new T3.Mesh(new T3.CircleGeometry(0.6, 24), new T3.MeshBasicMaterial({ color: 0x0d0f11 })); a.position.set(s * (BW + 0.006), 0.5, -f); a.rotation.y = s * Math.PI / 2; body.add(a); }
  // 窓ガラス
  const gm = new T3.MeshPhongMaterial({ color: 0x33474f, transparent: true, opacity: 0.38, shininess: 120, specular: 0x8899a0, depthWrite: false }), GL = new Geo();
  for (const [x, a, b] of panels) side(x, a, b, 1.28, 2.42, white, GL); bx(GL, RE, RE + 0.05, -0.95, 0.95, 1.55, 2.42, white); const gl = GL.mesh(gm); gl.receiveShadow = false; body.add(gl);
  const ws = new T3.Mesh(new T3.PlaneGeometry(2.3, 1.24), new T3.MeshPhongMaterial({ color: 0x9fc0cc, transparent: true, opacity: 0.16, shininess: 140, specular: 0xaabbcc, depthWrite: false })); ws.position.set(0, 1.8, -FR + 0.02); ws.rotation.y = Math.PI; body.add(ws);
  // 車内
  bx(IN, RE + 0.1, FR - 0.1, -1.19, 1.19, 0.34, 0.38, C("#6f7a80")); bx(IN, RE + 0.1, FR - 0.1, -1.19, 1.19, 2.9, 2.94, C("#e9e7df")); bx(IN, RE + 0.07, 1.4, -1.19, 1.19, 0.38, 0.6, C("#6f7a80"));
  const seat = (f, x, y, back) => { bx(IN, f, f + 0.42, x - 0.21, x + 0.21, y + 0.36, y + 0.46, C("#2f7fa0")); bx(IN, f - 0.08, f + 0.02, x - 0.21, x + 0.21, y + 0.4, y + 1.05, C("#2b7592")); bx(IN, f + 0.05, f + 0.35, x - 0.05, x + 0.05, y, y + 0.36, grey); SEATS.push([f + 0.18, x, y + 0.46]); };
  for (const f of [-2.55, -1.75, -0.95, -0.15, 0.65]) for (const x of [-0.95, -0.5, 0.5, 0.95]) seat(f, x, 0.6); if (RE < -4) for (const f of [-4.0, -3.3]) for (const x of [-0.95, -0.5, 0.5, 0.95]) seat(f, x, 0.6); if (BT.one) for (const f of [1.55, 2.3, 3.05, 3.8, 4.6]) for (const x of [-0.95, -0.5]) seat(f, x, 0.38); if (CH) for (const f of [2.3, 3.15, 4.0, 4.9]) seat(f, 0.5, 0.38);
  for (const f of [2.3, 3.15, 4.0, 4.9]) seat(f, 0.95, 0.38); if (!BT.one) for (const f of [3.85, 4.65]) seat(f, -0.95, 0.38);
  for (const [f, x] of [[1.55, -0.72], [1.55, 0.72], [3.55, -0.72], [3.6, 0.7], [5.5, -0.7], [5.5, 0.35]]) bx(IN, f - 0.018, f + 0.018, x - 0.018, x + 0.018, 0.38, 2.9, C("#f2b52a"));
  for (const x of [-0.6, 0.6]) bx(IN, -2.4, 5.4, x - 0.015, x + 0.015, 2.28, 2.31, C("#d6d8d8"));
  body.add(IN.mesh(plain));
  // 運転席
  cockpit = new T3.Group(); body.add(cockpit); const CK = new Geo(), dk = C("#2b3035"), dk2 = C("#3a4147");
  bx(CK, 6.95, FR - 0.08, -0.15, 1.2, 0.4, 1.16, dk); bx(CK, 7.1, FR - 0.08, -1.2, 1.2, 1.08, 1.2, dk2); bx(CK, 6.86, 7.0, 0.12, 1.1, 1.1, 1.24, dk); bx(CK, 5.72, 5.8, 0.15, 1.2, 0.4, 2.05, C("#4b545a")); bx(CK, 5.85, 6.35, 0.38, 0.86, 0.8, 0.92, C("#25292d"));
  bx(CK, 6.5, 6.78, -0.45, -0.18, 0.4, 1.25, C("#c9ced0")); bx(CK, 6.52, 6.76, -0.43, -0.2, 1.25, 1.3, C("#1d5fa8"));   // 運賃箱
  cockpit.add(CK.mesh(plain));
  dashC = document.createElement("canvas"); dashC.width = 512; dashC.height = 192; dashT = new T3.CanvasTexture(dashC); dashT.colorSpace = T3.SRGBColorSpace;
  const dp = new T3.Mesh(new T3.PlaneGeometry(0.72, 0.27), new T3.MeshBasicMaterial({ map: dashT })); dp.position.set(0.62, 1.32, -6.98); dp.rotation.x = -0.42; cockpit.add(dp);
  { const hood = new Geo(); hood.box(0.22, 1.43, -7.12, 1.02, 1.47, -6.94, dk); cockpit.add(hood.mesh(plain)); }
  addDisplay(0.62, 1.56, -7.02, 0.6);
  swheel = new T3.Group(); const tm = new T3.MeshLambertMaterial({ color: 0x24282b }); swheel.add(new T3.Mesh(new T3.TorusGeometry(0.235, 0.017, 8, 36), tm)); for (const a of [0, Math.PI, -Math.PI / 2]) { const s = new T3.Mesh(new T3.BoxGeometry(0.23, 0.035, 0.012), tm); s.position.set(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0); s.rotation.z = a; swheel.add(s); } swheel.add(new T3.Mesh(new T3.CylinderGeometry(0.06, 0.06, 0.03, 20).rotateX(Math.PI / 2), tm));
  const sw = new T3.Group(); sw.position.set(0.62, 1.2, -6.72); sw.rotation.x = -0.95; sw.add(swheel); cockpit.add(sw);
  for (const x of [-0.75, 0.35]) { const w = new T3.Group(), b = new T3.Mesh(new T3.BoxGeometry(0.02, 0.95, 0.015), new T3.MeshBasicMaterial({ color: 0x111315 })); b.position.y = 0.48; w.add(b); w.position.set(x, 1.2, -FR - 0.02); w.rotation.z = 1.45; body.add(w); wipers.push(w); }
  // ドア
  const dm = new T3.MeshPhongMaterial({ color: 0x2c3a40, transparent: true, opacity: 0.55, depthWrite: false }), fm = new T3.MeshLambertMaterial({ color: 0xe9e8e0 });
  for (const [k, [a, b]] of BT.one ? [[1, DOOR_F]] : [[0, DOOR_F], [1, DOOR_M]]) for (const s of [0, 1]) { const w = (b - a) / 2, L = new T3.Group(), p = new T3.Mesh(new T3.BoxGeometry(0.03, 1.98, w - 0.06), dm); L.add(p); for (const [y, h, z, d] of [[-0.99, 0.08, 0, w], [0.99, 0.08, 0, w], [0, 2, -w / 2 + 0.02, 0.05], [0, 2, w / 2 - 0.02, 0.05]]) { const q = new T3.Mesh(new T3.BoxGeometry(0.05, h, d), fm); q.position.set(0, y, z); L.add(q); } L.position.set(-BW + 0.02, 1.4, -(a + w * (s + 0.5))); L.userData = { k, s, w, z: L.position.z }; body.add(L); leaves.push(L); }
  // 灯火
  const lt = (f, x, y, w, h, col, arr) => { const mt = new T3.MeshBasicMaterial({ color: col }), b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.05), mt); b.position.set(x, y, -f); body.add(b); if (arr) arr.push(mt); return mt; };
  headM = [lt(FR + 0.01, -0.95, 0.62, 0.34, 0.2, 0xe8eef0), lt(FR + 0.01, 0.95, 0.62, 0.34, 0.2, 0xe8eef0)]; brakeM = [lt(RE - 0.01, -1.05, 1.0, 0.2, 0.22, 0x5a1010), lt(RE - 0.01, 1.05, 1.0, 0.2, 0.22, 0x5a1010)]; revM = [lt(RE - 0.01, -1.05, 0.62, 0.2, 0.12, 0x99a0a0), lt(RE - 0.01, 1.05, 0.62, 0.2, 0.12, 0x99a0a0)];
  lt(FR + 0.01, -1.16, 0.62, 0.1, 0.2, 0x7a4a10, indL); lt(RE - 0.01, -1.05, 1.24, 0.2, 0.16, 0x7a4a10, indL); lt(FR + 0.01, 1.16, 0.62, 0.1, 0.2, 0x7a4a10, indR); lt(RE - 0.01, 1.05, 1.24, 0.2, 0.16, 0x7a4a10, indR);
  for (const [s, arr] of [[-1, indL], [1, indR]]) { const mt = new T3.MeshBasicMaterial({ color: 0x7a4a10 }), b = new T3.Mesh(new T3.BoxGeometry(0.03, 0.1, 0.18), mt); b.position.set(s * (BW + 0.01), 1.0, -4.5); body.add(b); arr.push(mt); }
  // 行き先表示 (LED)
  for (const [z, w, ry] of [[-FR - 0.012, 1.9, Math.PI], [-RE + 0.012, 1.5, 0]]) { const c = document.createElement("canvas"); c.width = 512; c.height = 100; const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; ledT.push(t); const p = new T3.Mesh(new T3.PlaneGeometry(w, w * 100 / 512), new T3.MeshBasicMaterial({ map: t })); p.position.set(0, 2.7, z); p.rotation.y = ry; body.add(p); }
  for (const s of [-1, 1]) { const p = new T3.Mesh(new T3.PlaneGeometry(1.7, 0.32), new T3.MeshLambertMaterial({ map: canvasTex(512, 96, c => { c.clearRect(0, 0, 512, 96); c.fillStyle = PAINT[TU.col] || BT.main; c.font = "bold 74px " + JP; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(kind === "ev" ? "電気バス" : kind === "fc" ? "水素バス" : CH ? "桜台高速バス" : LK === "deck" ? "SKY BUS" : LK === "hyb" ? "HYBRID" : "桜台バス", 256, 50, 500); }), transparent: true })); p.position.set(s * (BW + 0.008), 1.05, 1.2 - 2.4 * (s < 0 ? 0 : 1)); p.rotation.y = s * Math.PI / 2; body.add(p); }
  finishBus();
}
function finishBus() {   // 車輪・ミラー・ヘッドライト
  const wg = new T3.CylinderGeometry(WR, WR, BT.taxi ? 0.2 : 0.28, 22).rotateZ(Math.PI / 2), hg = new T3.CylinderGeometry(WR * 0.56, WR * 0.56, BT.taxi ? 0.22 : 0.3, 14).rotateZ(Math.PI / 2), wm = new T3.MeshLambertMaterial({ color: 0x191b1d }), hm = new T3.MeshPhongMaterial({ color: BT.wc || 0xb4b9bc, flatShading: true });
  for (const f of [0, BL]) for (const s of [-1, 1]) { const w = new T3.Group(), sp = new T3.Group(); sp.add(new T3.Mesh(wg, wm), new T3.Mesh(hg, hm)); sp.children[0].castShadow = true; w.add(sp); w.position.set(s * (BW - 0.12), WR, -f); w.userData = { front: f > 0, sp }; busG.add(w); wheels.push(w); }
  // ミラー: 実際に後ろを描いて映す
  for (const s of [-1, 1]) {
    const rt = new T3.WebGLRenderTarget(192, 288), geo = new T3.PlaneGeometry(0.34, 0.5), uv = geo.attributes.uv; for (let k = 0; k < 4; k++) uv.setX(k, 1 - uv.getX(k)); rt.texture.colorSpace = T3.SRGBColorSpace;
    const p = new T3.Mesh(geo, new T3.MeshBasicMaterial({ map: rt.texture })), back = new T3.Mesh(new T3.BoxGeometry(0.4, 0.56, 0.06), new T3.MeshLambertMaterial({ color: 0x1b1f22 }));
    const h = new T3.Group(); back.position.z = -0.04; h.add(back, p); const TX = BT.taxi, sm = BT.small; if (TX) h.scale.setScalar(0.42); h.position.set(TX ? s * 0.95 : s < 0 ? -BW - 0.17 : BW + 0.25, TX ? (BT.tour ? 0.98 : 1.1) : sm ? 1.85 : 1.98, TX ? (BT.tour ? -1.95 : -2.35) : s < 0 ? -FR - 0.75 : -FR - 0.05); body.add(h);
    const arm = new T3.Mesh(new T3.BoxGeometry(0.04, 0.04, s < 0 ? 0.75 : 0.2), new T3.MeshLambertMaterial({ color: 0x1b1f22 })); arm.position.set(s * (BW - 0.01), sm ? 2.15 : 2.32, -FR - (s < 0 ? 0.36 : 0)); if (!TX) body.add(arm);
    const mc = new T3.PerspectiveCamera(38, 2 / 3, 0.3, 160); mc.position.set(s * (BW + 0.25), TX ? 1.1 : 2.0, -FR + (TX ? 0.9 : 0.2)); mc.rotation.set(-0.13, Math.PI - s * 0.06, 0, "YXZ"); body.add(mc); mirrors.push({ rt, h, mc, s });
  }
  spot = new T3.SpotLight(0xfff1d0, 0, 70, 0.62, 0.6, 1.1); spot.position.set(0, 0.9, -FR); spot.target.position.set(0, 0, -FR - 22); busG.add(spot, spot.target);
}
// ---- マイクロバスとタクシー ----
const PAINT = [null, "#f0f0ec", "#1a1c1f", "#c22a2a", "#1f55b0", "#e8b818", "#1f7d46", "#8b949a", "#e2711d", "#6a3b98", "#d8a93a"];
function lampOn(f, x, y, w, h, col, arr) { const m = new T3.MeshBasicMaterial({ color: col }), b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.05), m); b.position.set(x, y, -f); body.add(b); if (arr) arr.push(m); }
function lamps4(y, x, w, h) { headM = []; brakeM = []; revM = []; for (const s of [-1, 1]) { const I = s < 0 ? indL : indR; lampOn(FR + 0.01, s * x, y, w, h, 0xe8eef0, headM); lampOn(RE - 0.01, s * x, y + 0.2, w, h, 0x5a1010, brakeM); lampOn(RE - 0.01, s * x, y - 0.02, w, h * 0.5, 0x99a0a0, revM); lampOn(FR + 0.01, s * x, y - h * 0.8, w, h * 0.45, 0x7a4a10, I); lampOn(RE - 0.01, s * x, y + 0.2 + h * 0.75, w, h * 0.45, 0x7a4a10, I); } }
function dash(x, y, f, k, tilt) { dashC = document.createElement("canvas"); dashC.width = 512; dashC.height = 192; dashT = new T3.CanvasTexture(dashC); dashT.colorSpace = T3.SRGBColorSpace; const p = new T3.Mesh(new T3.PlaneGeometry(0.72 * k, 0.27 * k), new T3.MeshBasicMaterial({ map: dashT })); p.position.set(x, y, -f); p.rotation.x = -0.42; cockpit.add(p); BT.taxi ? addDisplay(x - 0.36, y + 0.035, -f - 0.02, 0.34) : addDisplay(x, y + 0.225 * k, -f - 0.03, 0.6 * k);
  swheel = new T3.Group(); const m = new T3.MeshLambertMaterial({ color: 0x24282b }), R = 0.2 * k + 0.02; swheel.add(new T3.Mesh(new T3.TorusGeometry(R, 0.015, 8, 32), m)); for (const a of [0, Math.PI, -Math.PI / 2]) { const s = new T3.Mesh(new T3.BoxGeometry(R, 0.035, 0.012), m); s.position.set(Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0); s.rotation.z = a; swheel.add(s); } const g2 = new T3.Group(); g2.position.set(x, y - 0.1, -f + 0.26 * k); g2.rotation.x = tilt; g2.add(swheel); cockpit.add(g2); }
function oneDoor(a, b, y0, y1, col) { const w = b - a, L = new T3.Group(), h = y1 - y0, win = h * 0.45; const lo = new T3.Mesh(new T3.BoxGeometry(0.05, h - win, w), new T3.MeshPhongMaterial({ color: col })); lo.position.y = -win / 2; const gl = new T3.Mesh(new T3.BoxGeometry(0.03, win, w - 0.08), new T3.MeshPhongMaterial({ color: 0x33474f, transparent: true, opacity: 0.45, depthWrite: false })); gl.position.y = (h - win) / 2; L.add(lo, gl); L.position.set(-BW + 0.01, (y0 + y1) / 2, -(a + w / 2)); L.userData = { k: 1, s: 0, w, z: L.position.z }; body.add(L); leaves.push(L); }
function buildMicro() {
  const G = new Geo(), IN = new Geo(), GL = new Geo(), W1 = C("#f3f1ea"), M = C(PAINT[TU.col] || BT.main), S = C(BT.sub), K = C("#1d2226"), bx = (g, f0, f1, x0, x1, y0, y1, c) => g.box(x0, y0, -f1, x1, y1, -f0, c), D = [2.72, 3.66];
  const side = (g, x, f0, f1, y0, y1, c) => bx(g, f0, f1, x < 0 ? -BW : BW - 0.05, x < 0 ? -BW + 0.05 : BW, y0, y1, c);
  for (const [x, a, b] of [[-1, RE, D[0]], [-1, D[1], FR], [1, RE, FR]]) { side(G, x, a, b, 0.36, 0.95, M); side(G, x, a, b, 0.95, 1.03, S); side(G, x, a, b, 1.03, 1.35, W1); side(GL, x, a, b, 1.35, 2.2, W1); }
  for (const x of [-1, 1]) { side(G, x, RE, FR, 2.2, 2.55, W1); for (const f of [RE, -0.8, 0.4, 1.6, 2.62, 3.66, 4.5]) side(G, x, f, f + 0.09, 1.35, 2.2, K); }
  bx(G, RE, FR - 0.15, -BW, BW, 2.55, 2.63, W1); bx(G, 0, 1.6, -0.6, 0.6, 2.63, 2.82, C("#dcdcd8")); bx(G, FR - 0.06, FR, -BW, BW, 0.36, 0.85, M); bx(G, FR - 0.06, FR, -BW, BW, 0.85, 1.25, W1); bx(G, FR - 0.12, FR - 0.02, -BW, BW, 2.2, 2.55, K); for (const s of [-1, 1]) bx(G, FR - 0.08, FR, s < 0 ? -BW : BW - 0.08, s < 0 ? -BW + 0.08 : BW, 1.25, 2.2, K);
  bx(G, RE, RE + 0.06, -BW, BW, 0.36, 0.95, M); bx(G, RE, RE + 0.06, -BW, BW, 0.95, 1.4, W1); bx(G, RE, RE + 0.06, -BW, BW, 2.2, 2.55, W1); bx(GL, RE, RE + 0.05, -BW, BW, 1.4, 2.2, W1); for (const f of [RE - 0.05, FR]) bx(G, f, f + 0.06, -BW, BW, 0.3, 0.46, C("#33383b"));
  body.add(G.mesh(new T3.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x333333 }), true)); const gl = GL.mesh(new T3.MeshPhongMaterial({ color: 0x33474f, transparent: true, opacity: 0.38, depthWrite: false })); gl.receiveShadow = false; body.add(gl);
  for (const f of [0, BL]) for (const s of [-1, 1]) { const a = new T3.Mesh(new T3.CircleGeometry(0.47, 22), new T3.MeshBasicMaterial({ color: 0x0d0f11 })); a.position.set(s * (BW + 0.006), 0.4, -f); a.rotation.y = s * Math.PI / 2; body.add(a); }
  bx(IN, RE + 0.06, FR - 0.1, -0.98, 0.98, 0.55, 0.6, C("#6f655a")); bx(IN, RE + 0.06, FR - 0.2, -0.98, 0.98, 2.48, 2.52, C("#ece7db"));
  for (const f of [-1.6, -0.85, -0.1, 0.65, 1.4]) for (const x of [-0.75, -0.32, 0.72]) { bx(IN, f, f + 0.42, x - 0.2, x + 0.2, 0.9, 1.02, C("#a5542c")); bx(IN, f - 0.08, f + 0.02, x - 0.2, x + 0.2, 0.95, 1.62, C("#95481f")); if (!(f > 1 && x < -0.7)) SEATS.push([f + 0.18, x, 1.02]); }
  body.add(IN.mesh(plain)); cockpit = new T3.Group(); body.add(cockpit); const CK = new Geo(); bx(CK, 4.35, FR - 0.08, -0.98, 0.98, 0.6, 1.2, C("#3a3f42")); bx(CK, 4.25, 4.45, 0.15, 0.9, 1.15, 1.27, C("#2b3035")); bx(CK, 3.25, 3.75, 0.28, 0.72, 0.9, 1.0, C("#25292d")); bx(CK, 3.18, 3.28, 0.28, 0.72, 0.95, 1.7, C("#25292d")); cockpit.add(CK.mesh(plain)); dash(0.5, 1.36, 4.42, 0.85, -0.7);
  if (BT.look === "poncho") { const Q = new Geo(); bx(Q, RE + 0.2, FR - 0.5, -BW + 0.1, BW - 0.1, 2.63, 2.86, M); for (const s of [-1, 1]) { bx(Q, FR - 0.02, FR + 0.05, s * 0.72 - 0.24, s * 0.72 + 0.24, 0.5, 0.95, S); for (const f of [-1.2, 0.9]) bx(Q, f, f + 1, s < 0 ? -BW - 0.01 : BW, s < 0 ? -BW : BW + 0.01, 0.45, 0.9, S); } bx(Q, FR - 0.02, FR + 0.03, -0.45, 0.45, 0.62, 0.8, K); body.add(Q.mesh(plain, true)); }
  oneDoor(D[0], D[1], 0.42, 2.2, PAINT[TU.col] || BT.main); lamps4(0.72, 0.8, 0.28, 0.18);
  for (const x of [-0.6, 0.3]) { const w = new T3.Group(), b = new T3.Mesh(new T3.BoxGeometry(0.02, 0.75, 0.015), new T3.MeshBasicMaterial({ color: 0x111315 })); b.position.y = 0.38; w.add(b); w.position.set(x, 1.26, -FR - 0.02); w.rotation.z = 1.45; body.add(w); wipers.push(w); }
  led(-FR + 0.0, 2.37, 1.3, Math.PI);
}
function led(z, y, w, ry) { const c = document.createElement("canvas"); c.width = 512; c.height = 100; const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; ledT.push(t); const p = new T3.Mesh(new T3.PlaneGeometry(w, w * 100 / 512), new T3.MeshBasicMaterial({ map: t })); p.position.set(0, y, z); p.rotation.y = ry; body.add(p); }
function buildTaxi() {
  const sp = !!BT.tour, col = PAINT[TU.col] || BT.main, paint = new T3.MeshPhongMaterial({ color: col, shininess: 110, specular: 0x666677 }), G = new Geo(), bx = (g, f0, f1, x0, x1, y0, y1, c) => g.box(x0, y0, -f1, x1, y1, -f0, c), K = C("#14171a"), w = C("#ffffff"), hw = BW - 0.06;
  const prof = (pts, w, bev, mat) => { const s = new T3.Shape(pts.map(p => new T3.Vector2(...p))), e = new T3.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 4 }); e.translate(0, 0, -(w - bev * 2) / 2); e.rotateY(Math.PI / 2); const m = new T3.Mesh(e, mat); m.castShadow = true; body.add(m); };
  // 高さ: 窓の下 y0 / 屋根 y1、ガラスの前後 (下 a0・a1、上 b0・b1)
  const SH = BT.shape, V = { sedan: [0.93, 1.38, -0.62, 1.92, -0.2, 1.02, 0.64, 0.77], coupe: [0.89, 1.31, -0.78, 1.95, -0.12, 0.98, 0.62, 0.79], hatch: [0.88, 1.31, -0.6, 1.95, -0.38, 1.05, 0.62, 0.77] }[SH] || [1.0, 1.67, -0.75, 2.35, -0.6, 1.6, 0.72, 0.76], [y0, y1, a0, a1, b0, b1, rw, dw] = V;
  if (sp) {
    const B = { sedan: [[-0.9, 0.28], [3.28, 0.28], [3.32, 0.5], [3.2, 0.68], [1.95, 0.9], [-0.6, 0.93], [-0.9, 0.92], [-0.93, 0.7]], coupe: [[-0.96, 0.27], [3.37, 0.27], [3.41, 0.48], [3.3, 0.66], [1.98, 0.86], [-0.75, 0.89], [-0.97, 0.87], [-1.0, 0.66]], hatch: [[-0.6, 0.27], [3.26, 0.27], [3.31, 0.48], [3.18, 0.62], [1.98, 0.84], [-0.55, 0.88], [-0.63, 0.7]] }[SH];
    prof(B, BW * 2 - 0.02, 0.06, paint); prof([[b0 + 0.02, y1 - 0.01], [b1 - 0.02, y1 - 0.01], [b1 - 0.08, y1 + 0.04], [b0 + 0.08, y1 + 0.04]], rw * 2 + 0.04, 0.03, paint); const pc = C(col);
    if (SH === "sedan") { bx(G, -0.94, -0.66, -0.76, 0.76, 1.24, 1.28, pc); for (const x of [-0.72, 0.72]) bx(G, -0.9, -0.7, x - 0.03, x + 0.03, 0.92, 1.26, pc); bx(G, 2.35, 2.75, -0.3, 0.3, 0.8, 0.95, pc); bx(G, 2.74, 2.76, -0.26, 0.26, 0.85, 0.93, K); for (const x of [-0.6, 0.6]) bx(G, FR - 0.03, FR + 0.03, x - 0.14, x + 0.14, 0.34, 0.5, C("#f3d76a")); }
    if (SH === "coupe") { bx(G, -1.0, -0.76, -0.74, 0.74, 1.1, 1.135, pc); for (const x of [-0.66, 0.66]) bx(G, -0.96, -0.8, x - 0.03, x + 0.03, 0.88, 1.11, pc); bx(G, FR - 0.05, FR + 0.02, -0.5, 0.5, 0.52, 0.6, K); }
    if (SH === "hatch") { bx(G, -0.52, -0.3, -0.58, 0.58, y1 + 0.01, y1 + 0.04, pc); bx(G, FR - 0.05, FR + 0.02, -0.3, 0.3, 0.52, 0.56, K); }
  }
  else { prof([[-0.78, 0.3], [3.45, 0.3], [3.5, 0.62], [3.35, 0.84], [2.55, 0.98], [-0.72, 1.0], [-0.8, 0.8]], 1.7, 0.06, paint); prof([[-0.62, 1.66], [1.55, 1.66], [1.5, 1.72], [-0.55, 1.72]], 1.46, 0.04, paint); }
  const pil = (f0, p0, x0, f1, p1, x1, t) => { const A = new T3.Vector3(x0, p0, -f0), B = new T3.Vector3(x1, p1, -f1), m = new T3.Mesh(new T3.BoxGeometry(t, A.distanceTo(B), t), paint); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), B.clone().sub(A).normalize()); body.add(m); };
  for (const s of [-1, 1]) { pil(a1, y0, s * dw, b1, y1, s * rw, 0.035); if (!sp) pil(0.88, y0, s * dw, 0.86, y1, s * rw, 0.05); pil(a0, y0, s * dw, b0, y1, s * rw, 0.07); }
  const gm = new T3.MeshPhongMaterial({ color: 0x3a4c55, transparent: true, opacity: 0.22, shininess: 130, specular: 0x99aabb, depthWrite: false, side: T3.DoubleSide }), q = new Geo(); for (const s of [-1, 1]) q.quad([s * dw, y0, -a1], [s * dw, y0, -a0], [s * rw, y1, -b0], [s * rw, y1, -b1], [s, 0, 0], null, w); q.quad([-dw, y0, -a0], [dw, y0, -a0], [rw, y1, -b0], [-rw, y1, -b0], [0, 0, 1], null, w); const gl = q.mesh(gm); gl.receiveShadow = false; body.add(gl);
  const seatY = y0 + (sp ? 0.26 : 0.36); for (const s of [-1, 1]) if (!(sp && s > 0)) { bx(G, sp ? 0.05 : 0.45, sp ? 0.14 : 0.54, s * 0.36 - 0.2, s * 0.36 + 0.2, y0, seatY, K); } bx(G, -0.42, -0.32, -0.6, 0.6, y0, y0 + (sp ? 0.1 : 0.3), K);
  bx(G, FR - 0.02, FR + 0.03, -0.55, 0.55, sp ? 0.3 : 0.42, sp ? 0.46 : 0.6, K); bx(G, RE - 0.03, RE + 0.02, -0.2, 0.2, 0.52, 0.66, w); for (const s of [-1, 1]) bx(G, 0.0, sp ? 2.0 : 2.3, s < 0 ? -BW - 0.004 : BW - 0.004, s < 0 ? -BW + 0.004 : BW + 0.004, sp ? 0.36 : 0.7, sp ? 0.46 : 0.8, C(BT.sub)); body.add(G.mesh(plain, true));
  if (!sp) { const c = document.createElement("canvas"); c.width = 256; c.height = 96; const g2 = c.getContext("2d"); g2.fillStyle = "#fff3b0"; g2.fillRect(0, 0, 256, 96); g2.fillStyle = "#15181a"; g2.font = "bold 70px sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("TAXI", 128, 52); const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; const m = new T3.Mesh(new T3.BoxGeometry(0.62, 0.22, 0.24), new T3.MeshBasicMaterial({ map: t })); m.position.set(0, 1.86, -0.7); body.add(m); }
  for (const f of [0, BL]) for (const s of [-1, 1]) { const a = new T3.Mesh(new T3.CircleGeometry(0.38, 22), new T3.MeshBasicMaterial({ color: 0x0d0f11 })); a.position.set(s * (BW + 0.004), 0.34, -f); a.rotation.y = s * Math.PI / 2; body.add(a); }
  if (sp) SEATS.push([0.32, -0.36, 0.36], [-0.12, 0.3, 0.34]); else for (const x of [-0.45, 0.45, 0]) SEATS.push([-0.02, x, 0.62]);
  // 運転席: 前がよく見えるよう、メーターとダッシュボードは低くする
  cockpit = new T3.Group(); body.add(cockpit); const CK = new Geo(), dk = C("#2b3035"), md = C("#3a3d40"), top = y0 + 0.1, df = sp ? 1.5 : 1.85; bx(CK, df, a1 + 0.05, -dw, dw, y0 - 0.1, top, dk); bx(CK, a0, df, -BW + 0.06, BW - 0.06, y0 + 0.05, y0 + 0.075, md); cockpit.add(CK.mesh(plain)); dash(0.37, top + 0.01, df - 0.02, 0.5, -0.5);
  if (SH === "coupe") { lamps4(0.58, 0.66, 0.3, 0.12); for (const s of [-1, 1]) for (const x of [0.42, 0.7]) { const m = new T3.Mesh(new T3.CircleGeometry(0.09, 20), brakeM[0]); m.position.set(s * x, 0.76, -RE + 0.03); body.add(m); } }
  else if (sp) lamps4(SH === "sedan" ? 0.6 : 0.56, 0.64, 0.32, 0.13); else lamps4(0.72, 0.62, 0.32, 0.13);
  oneDoor(sp ? 0.35 : 0.05, sp ? 1.5 : 0.92, sp ? 0.36 : 0.42, sp ? y1 - 0.08 : 1.6, col); if (!sp) { led(-1.95, 1.06, 0.3, Math.PI); } else { led(-1.9, 0.7, 0.05, Math.PI); }
}
function drawLed(route) {
  for (const t of ledT) { const c = t.image.getContext("2d"); c.fillStyle = "#0a0a0a"; c.fillRect(0, 0, 512, 100); c.textBaseline = "middle"; c.fillStyle = "#ffa21a"; c.font = "bold 54px " + JP; c.textAlign = "left"; c.fillText(route.num, 14, 52); c.fillStyle = "#fff3d8"; c.font = "bold 66px " + JP; c.textAlign = "center"; c.fillText(route.dest, 335, 53, 320); c.fillStyle = "rgba(0,0,0,.28)"; for (let k = 0; k < 512; k += 4) c.fillRect(k, 0, 1, 100); for (let k = 0; k < 100; k += 4) c.fillRect(0, k, 512, 1); t.needsUpdate = true; }
}

// ---------- 人 ----------
const PMAX = 150, people = []; let pm = {};
function buildPeople() {
  const mk = (ge, mat, sh) => { const m = new T3.InstancedMesh(ge, mat, PMAX); m.frustumCulled = false; m.castShadow = !!sh; m.count = 0; scene.add(m); return m; }, lm = () => new T3.MeshLambertMaterial();
  pm.torso = mk(new T3.CapsuleGeometry(0.19, 0.36, 3, 8).scale(1, 1, 0.72), lm(), true); pm.head = mk(new T3.SphereGeometry(0.115, 10, 8), lm()); pm.hair = mk(new T3.SphereGeometry(0.128, 10, 6, 0, 7, 0, 1.75), lm()); pm.leg = mk(new T3.CapsuleGeometry(0.075, 0.62, 2, 6).translate(0, -0.38, 0), lm(), true); pm.leg2 = mk(pm.leg.geometry, lm(), true);
}
const SHIRT = ["#d9534f", "#3f6fb0", "#f0efe9", "#2f3b48", "#d8a33a", "#5c9a6b", "#7d5a94", "#e79fb3", "#9aa3a8", "#3d3d3d"], PANT = ["#2b3442", "#4a4a4a", "#7b6a53", "#26282c", "#41577a"], HAIR = ["#1d1815", "#2b211b", "#4a3626", "#8b8783"], SKIN = ["#f1c9a5", "#e9b98f", "#d9a57c"];
const rc = a => C(a[Math.floor(Math.random() * a.length)]);
function person(o) { const p = Object.assign({ x: 0, z: 0, th: 0, y: 0.15, k: 0.9 + Math.random() * 0.15, sit: false, walk: 0, ph: Math.random() * 6, c: [rc(SHIRT), rc(PANT), rc(HAIR), rc(SKIN)], sp: 1.1 + Math.random() * 0.4 }, o); people.push(p); return p; }
const rem = p => { const k = people.indexOf(p); if (k >= 0) people.splice(k, 1); };
function drawPeople() {
  const M = new T3.Matrix4(), B = new T3.Matrix4(), L = new T3.Matrix4(), V = new T3.Vector3(), Q = new T3.Quaternion(), S = new T3.Vector3(), E = new T3.Euler(); let n = 0; body.updateWorldMatrix(true, false);
  for (const p of people) {
    if (n >= PMAX) break; if (p.hide) continue;
    Q.setFromEuler(E.set(0, -p.th, 0)); B.compose(V.set(p.x, p.y, p.z), Q, S.set(p.k, p.k, p.k)); if (p.inBus) { if (!p.sit) { L.makeRotationFromEuler(E.set(clamp(bus.fx * 0.05, -0.2, 0.2), 0, clamp(bus.fy * 0.05, -0.2, 0.2))); L.setPosition(p.x, p.y, p.z); M.makeTranslation(-p.x, -p.y, -p.z); B.premultiply(M).premultiply(L); } B.premultiply(body.matrixWorld); }
    const by = p.sit ? -0.38 : 0, sw = p.walk ? Math.sin(p.ph) * 0.55 : 0;
    const set = (m, x, y, z, rx, c) => { L.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, 0, 0)), S.set(1, 1, 1)); M.multiplyMatrices(B, L); m.setMatrixAt(n, M); m.setColorAt(n, c); };
    set(pm.torso, 0, 1.13 + by, 0, 0, p.c[0]); set(pm.head, 0, 1.56 + by, -0.01, 0, p.c[3]); set(pm.hair, 0, 1.575 + by, 0.012, 0.25, p.c[2]); set(pm.leg, -0.09, 0.85 + by, 0, p.sit ? 1.35 : sw, p.c[1]); set(pm.leg2, 0.09, 0.85 + by, 0, p.sit ? 1.35 : -sw, p.c[1]); n++;
  }
  for (const k in pm) { pm[k].count = n; pm[k].instanceMatrix.needsUpdate = true; if (pm[k].instanceColor) pm[k].instanceColor.needsUpdate = true; }
}
// 目標へ歩く。着いたら true
function walkTo(p, x, z, dt) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), st = p.sp * dt; p.ph += dt * 8; if (d <= st + 0.03) { p.x = x; p.z = z; p.walk = 0; return true; } p.walk = 1; p.th = Math.atan2(dx, -dz); p.x += dx / d * st; p.z += dz / d * st; return false; }

// ---------- ほかの車 ----------
// 左折と直進だけの周回路を走らせる (右折がないので、交差点で互いにぶつからない)
const LOOPS = []; let cars = [], carM = {};
function buildCars() {
  const rect = (a, b, c, d) => { const o = []; for (let i = a; i < c; i++) o.push([i, d]); for (let j = d; j > b; j--) o.push([c, j]); for (let i = c; i > a; i--) o.push([i, b]); for (let j = b; j < d; j++) o.push([a, j]); return o; };
  for (const [w, r, inn] of [[7, rect(0, 0, 3, JM)], [7, rect(0, 0, 3, JM).reverse()], [3, rect(1, 1, 2, 2)], [4, rect(0, 0, 2, 1)], [4, rect(1, 0, 3, 2)], [4, rect(0, 1, 2, 3)], [4, rect(2, 1, 3, 3)], [9, [[3, 2], [4, 2], [4, 1], [3, 1]]], [9, [[3, 2], [4, 2], [4, 1], [3, 1]], true], [12, [[3, 1], [4, 1], [4, 2], [3, 2], [2, 2], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [2, 0], [2, 1]]],
    [6, rect(2, 0, 3, JM), true], [6, rect(0, 0, 2, JM), true], [5, rect(0, 3, 3, 4), true], [5, rect(0, 1, 3, 3), true], [4, rect(1, 3, 2, 5)]]) { const q = buildPath(r, true, null, inn); q.w = w; LOOPS.push(q); }
  const prof = (pts, w, bev) => { const s = new T3.Shape(pts.map(p => new T3.Vector2(...p))); const ge = new T3.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 4 }); ge.translate(0, 0, -(w - bev * 2) / 2); ge.rotateY(Math.PI / 2); return ge; };   // 横から見た形: x = 前後 (前が +)
  const n = 230, mk = (ge, mat, sh) => { const m = new T3.InstancedMesh(ge, mat, n); m.frustumCulled = false; m.castShadow = !!sh; m.count = 0; scene.add(m); return m; };
  carM.body = mk(prof([[-2.05, 0.35], [2.05, 0.35], [2.1, 0.62], [1.95, 0.82], [0.95, 0.95], [-1.9, 0.98], [-2.1, 0.8]], 1.66, 0.07), new T3.MeshPhongMaterial({ shininess: 90, specular: 0x555555 }), true);
  carM.glass = mk(prof([[1.05, 0.93], [0.35, 1.38], [-1.35, 1.4], [-1.85, 0.95]], 1.42, 0.05), new T3.MeshPhongMaterial({ color: 0x1b2429, shininess: 120, specular: 0x99aabb }), true);
  carM.roof = mk(prof([[0.25, 1.4], [0.2, 1.46], [-1.25, 1.47], [-1.32, 1.41]], 1.36, 0.04), new T3.MeshPhongMaterial({ shininess: 90 }));
  const w = new Geo(); for (const f of [1.28, -1.25]) for (const s of [-1, 1]) for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832, b = (k + 1) / 10 * 6.2832, r = 0.32, x0 = s * 0.7, x1 = s * 0.87, P = (t, x) => [x, 0.32 + Math.sin(t) * r, -f + Math.cos(t) * r], nn = [0, Math.sin(a), Math.cos(a)], d = C("#17191b"); w.quad(P(a, x0), P(a, x1), P(b, x1), P(b, x0), nn, null, d); w.tri([x1, 0.32, -f], P(a, x1), P(b, x1), [s, 0, 0], C(k % 2 ? "#9aa0a4" : "#6a7074")); }
  const wm = w.mesh(plain); carM.wheel = mk(wm.geometry, new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide }));
  const l = new Geo(); for (const s of [-1, 1]) l.box(s * 0.62 - 0.17, 0.62, -2.17, s * 0.62 + 0.17, 0.76, -2.05, C("#fffbe8")); carM.head = mk(l.mesh(plain).geometry, new T3.MeshBasicMaterial({ vertexColors: true }));
  const t = new Geo(); for (const s of [-1, 1]) t.box(s * 0.66 - 0.15, 0.66, 2.05, s * 0.66 + 0.15, 0.8, 2.18, C("#ffffff")); carM.tail = mk(t.mesh(plain).geometry, new T3.MeshBasicMaterial({}));
}
const CARCOL = ["#f2f2f0", "#f2f2f0", "#1e2124", "#aeb4b9", "#b3261e", "#24508f", "#5d6a73", "#e6d9bd", "#4f7f86"];
function spawnCars(k, avoid) {
  cars = []; if (SHU && !SHL.length) for (const [w, o, v] of [[13, -SLA, 0], [11, -SLI, 0], [14, SLA, 1], [12, SLI, 1]]) { const q = shPath(() => o, v, 1); q.w = w; SHL.push(q); } (SHU ? SHL : LOOPS).forEach((p, li) => { const n = Math.round(p.w * k); for (let q = 0; q < n; q++) { const s = (q + 0.35 + li * 0.13) / n * p.len, i = pathAt(p, s), [x, z] = p.pts[i];
    if (Math.hypot(x - avoid[0], z - avoid[1]) < 45 || cars.some(c => Math.hypot(c.x - x, c.z - z) < 9)) continue;
    cars.push({ p, s, v: 11, x, z, th: p.th[i], col: C(CARCOL[(q * 5 + li * 3) % CARCOL.length]), tall: (q + li) % 3 === 0 ? 1.22 : 1, vm: 13.6 + ((q * 7 + li) % 5) * 0.6 }); } });
}
// 経路の先 (from 〜 to m) に障害物があれば、そこまでの距離
function blocked(p, s, from, to, r, self) {
  const [ox, oz] = p.pts[pathAt(p, s)], R2 = (to + 8) ** 2, cl = cars.filter(c => c !== self && (c.x - ox) ** 2 + (c.z - oz) ** 2 < R2);   // 届く範囲の車だけ調べる
  const dh = self === bus ? 0 : Math.atan2(Math.sin(self.th - bus.th), Math.cos(self.th - bus.th)) * Math.sign(bus.st), away = dh > 0.15 && dh < 1.9;   // バスが曲がる先へ、先に走っていく車は止まらない
  for (let d = from; d < to; d += 1) { const k = pathAt(p, s + d), [x, z] = p.pts[k];
    for (const c of cl) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz > 36) continue; const f = Math.sin(c.th), h = -Math.cos(c.th); for (const o of [-1.3, 0, 1.3]) if ((c.x + f * o - x) ** 2 + (c.z + h * o - z) ** 2 < (r + 0.85) ** 2) return d; }
    if (self !== bus) { const f = Math.sin(bus.th), h = -Math.cos(bus.th), dx = bus.x + f * 2.3 - x, dz = bus.z + h * 2.3 - z; if (dx * dx + dz * dz < 90) for (let o = RE + 0.4; o < FR - 0.3; o += 1.4) if ((bus.x + f * o - x) ** 2 + (bus.z + h * o - z) ** 2 < (r + BW + 0.3) ** 2) return d;
      const vv = Math.max(bus.v, 2.6), yw = vv * Math.tan(bus.st) / BL; if (bus.v > 0.15 && Math.abs(bus.st) > 0.12 && dx * dx + dz * dz < 300 && !away) for (const t of [0.8, 1.6, 2.4, 3.2, 4]) {   // 曲がっているバスは頭を大きく振るので、少し先の位置も見て待つ
        const am = bus.th + yw * t / 2, a = bus.th + yw * t, px = bus.x + Math.sin(am) * vv * t, pz = bus.z - Math.cos(am) * vv * t; for (const o of [BL - 0.7, FR - 0.8]) if ((px + Math.sin(a) * o - x) ** 2 + (pz - Math.cos(a) * o - z) ** 2 < (r + 1.6) ** 2) return d; } }
    for (const q of walkers) if ((q.x - x) ** 2 + (q.z - z) ** 2 < (r + 0.7) ** 2) return d; }
  return null;
}
function nextSig(p, sFront) { let b = null, bd = 1e9; for (const s of p.sigs) { let d = s.s - sFront; if (p.closed) { d = ((d % p.len) + p.len) % p.len; if (d > p.len - 1.5) d -= p.len; } else if (d < -1.5) continue; if (d < bd) { bd = d; b = s; } } return b ? [b, bd] : [null, 1e9]; }
function stepCars(dt) {
  for (const c of cars) {
    const dw = Math.sin(c.th) > 0 ? 1 : -1, fast = SHU || limAt(c.x + dw * 200) === LHW && limAt(c.x) === LHW; let need = 0; let vm = SHU ? c.vm * Math.min(2.1, CO.lim / 60) : fast ? c.vm * 1.65 : c.vm; let halt = false; if (JAM && jamIn(c.p, c.s)) vm = Math.min(vm, Math.max(0.5, 3 + 2.8 * Math.sin(c.s / 30 + simT * 0.35))); if (c.v > vm + 0.4) need = 1.7;
    const con = (d, v2) => { need = Math.max(need, (c.v * c.v - (v2 || 0)) / (2 * Math.max(d, 0.1))); };
    const [sg, sd] = nextSig(c.p, c.s + 2.2);
    if (sg && sd < 110) { const st = sig(sg.i, sg.j, sg.axis); if (st !== "g" && !(st === "y" && c.v * c.v / (2 * Math.max(sd, 0.1)) > 3.2)) { con(sd - 0.6); if (sd < 1.2 && c.v < 0.8) halt = true; } }
    if (SHU) for (let d = 6; d < 26 + c.v * 4; d += 12) { const k = c.p.k[pathAt(c.p, c.s + d)]; if (k > 0.004) con(d, 5 / k); }
    if (!SHU) for (let d = 3; d < 26 + c.v * 4; d += 3) { const k = c.p.k[pathAt(c.p, c.s + d)]; if (k > 0.012) con(d, 2.0 / k); }
    const b = blocked(c.p, c.s, 3.2, 26 + c.v * 3, 0.75, c); if (b !== null) con(b - 3.8);
    if (need > 1.6 || (c.brk && need > 0.9)) { c.brk = true; c.v = Math.max(0, c.v - Math.min(Math.max(need, 1), 8) * dt); } else { c.brk = c.v < 0.2 && need > 0; if (c.v < vm && need < 1) c.v = Math.min(vm, c.v + 2.1 * dt); }
    if (halt || (b !== null && b < 4.4)) c.v = 0;
    // バスとお互いに譲り合って動けなくなったら、その車を遠くへ移す
    c.jam = b !== null && c.v < 0.1 && bus.v < 0.1 && !run.open && Math.hypot(c.x - bus.x, c.z - bus.z) < 16 && !(sg && sd < 6) ? (c.jam || 0) + dt : 0;
    if (c.jam > 20) for (let q = 0; q < 40; q++) { const s2 = Math.random() * c.p.len, [x, z] = c.p.pts[pathAt(c.p, s2)]; if (Math.hypot(x - bus.x, z - bus.z) > 150 && !cars.some(o => o !== c && Math.hypot(o.x - x, o.z - z) < 14)) { c.s = s2; c.jam = 0; break; } }
    c.s = (c.s + c.v * dt) % c.p.len; const f = c.s / STEP, k = Math.floor(f) % c.p.pts.length, n = (k + 1) % c.p.pts.length, t = f - Math.floor(f), a = c.p.pts[k], q = c.p.pts[n];
    c.x = lerp(a[0], q[0], t); c.z = lerp(a[1], q[1], t); let da = c.p.th[n] - c.p.th[k]; da = Math.atan2(Math.sin(da), Math.cos(da)); c.th = c.p.th[k] + da * t;
  }
}
const RED1 = C("#ff2a1a"), RED0 = C("#7a1410");
function drawCars() {
  const M = new T3.Matrix4(), Q = new T3.Quaternion(), Y = new T3.Vector3(0, 1, 0), V = new T3.Vector3(), S = new T3.Vector3();
  cars.forEach((c, k) => { M.compose(V.set(c.x, 0, c.z), Q.setFromAxisAngle(Y, -c.th), S.set(c.tall > 1 ? 0.92 : 1, c.tall, c.tall > 1 ? 0.88 : 1)); for (const n in carM) carM[n].setMatrixAt(k, M); carM.body.setColorAt(k, c.col); carM.roof.setColorAt(k, c.col); carM.tail.setColorAt(k, c.brk ? RED1 : RED0); });
  for (const n in carM) { carM[n].count = cars.length; carM[n].instanceMatrix.needsUpdate = true; if (carM[n].instanceColor) carM[n].instanceColor.needsUpdate = true; }
}

// ---------- 運行 ----------
const bus = {}, input = { thr: 0, brk: 0 }, keys = {}, wheel = { angle: 0, pid: null, grab: 0 };
const TUNES = [   // [キー, 名前, 小さい側, 大きい側, 最小, 最大]
  ["spring", "サスペンション", "やわらかい: ゆったり揺れる", "かたい: 揺れが少ない・凹凸を拾う", -2, 2], ["damp", "ダンパー", "弱い: ふわふわ", "強い: 揺れがすぐ収まる", -2, 2], ["height", "車高", "低い: 傾きにくい・縁石に弱い", "高い: 傾きやすい・縁石に強い", -2, 2], ["seat", "座席のクッション", "標準", "厚い: 乗り心地がよい・重くなる", 0, 3],
  ["steer", "ハンドルの切れ", "ゆっくり: 落ち着く", "すばやい: 小回りが利く", -2, 2], ["brk", "ブレーキの効き", "やさしい", "強い", -2, 2], ["resp", "アクセルの反応", "おだやか", "するどい", -2, 2], ["final", "ギア比", "高速型: 伸びる", "加速型: 出だしが強い", -2, 2], ["regen", "回生ブレーキ・エンジンブレーキ", "弱い", "強い", -2, 2], ["col", "車体の色", "", "", 0, 10]];
const TUNE0 = { spring: 0, damp: 0, height: 0, seat: 0, steer: 0, brk: 0, resp: 0, final: 0, regen: 0, col: 0 };
const PRESET = { "標準": {}, "ゆったり": { spring: -1, damp: 1, seat: 2, resp: -1, brk: -1, steer: -1, regen: -1 }, "スポーツ": { spring: 2, damp: 2, height: -2, steer: 1, brk: 1, resp: 2, final: 1 }, "高速むけ": { spring: 1, damp: 2, height: -1, steer: -1, final: -2, seat: 1 } };
let TUA = {}; try { TUA = JSON.parse(localStorage.getItem("bus_tune") || "{}") || {}; } catch (e) {}
function tuneOf(k) { const o = Object.assign({}, TUNE0, TUA[k]); for (const [n, , , , a, b] of TUNES) o[n] = clamp(Math.round(+o[n] || 0), a, b); return o; }
let TU = Object.assign({}, TUNE0);
const WMAX = 200, MPAX = 62; let DMAX = 0.82;           // ハンドルの角度 / 前輪の最大切れ角 (rad) / 1 人の体重 (kg)
let CARD = null, run = null, walkers = [], state = "menu", view = 1, muted = false, voice = true, toasts = [];
const say = (text, kind) => { if (run && run.demo) return; toasts.push({ text, kind, t: 0 }); if (toasts.length > 3) toasts.shift(); };
const hms = (t, sec) => { t = Math.floor(t); const p = v => String(v).padStart(2, "0"); return Math.floor(t / 3600) + ":" + p(Math.floor(t / 60) % 60) + (sec ? ":" + p(t % 60) : ""); };
const clock = () => TOD[cfg.tod].t0 + run.t;
function startRun(demo) {
  SHU = false; JAM = null;
  for (const f of FS) { f.wait = []; f.n = 0; f.ann = false; } if (BUSES[cfg.bus].taxi) cfg.game = "free"; if (!demo && cfg.game === "free") return startFree();
  const key = demo ? "loop" : cfg.route, route = ROUTES.find(r => r.key === key), path = (setDims(cfg.bus), buildPath(route.nodes, false, route.stops));
  buildBus(cfg.bus); buildStops(path); drawLed(route); people.length = 0; walkers = []; toasts = []; simT = Math.random() * CYC; run = null;
  run = Object.assign(NEWRUN(), { demo, route, path, auto: demo });
  const tx = TOD[cfg.tod], n = path.stops.length; let t = 24;
  path.stops.forEach((s, i) => {
    s.tgt = s.s - DF;
    if (i) { const a = path.stops[i - 1], ns = path.sigs.filter(q => q.s > a.s && q.s < s.s).length; let hw = 0; for (let q = a.s; q < s.s; q += 10) if (limAt(path.pts[pathAt(path, q)][0]) === LHW) hw += 10; t += (s.s - a.s - hw) / 8.6 + hw / 23 + (hw ? 14 : 0) + ns * 13 + 21; }
    s.sched = tx.t0 + Math.round(t / 5) * 5; s.wait = [];
    let w = i === n - 1 ? 0 : Math.round((i ? Math.random() * 5.2 - 0.9 : 4 + Math.random() * 4) * (demo ? 1 : paxK())); w = Math.max(0, w);
    for (let q = 0; q < w; q++) s.wait.push(waiter(s, q));
  });
  // 散歩している人
  for (let q = 0; q < 24; q++) { const e = path.pts[Math.floor(Math.random() * path.pts.length)], i = path.pts.indexOf(e), th = path.th[i], x = e[0] - Math.cos(th) * 4.4, z = e[1] - Math.sin(th) * 4.4; if (sdOK(x, z)) person({ x, z, stroll: i, dirn: Math.random() < 0.5 ? 1 : -1 }); }
  const s0 = path.stops[0]; placeBus(s0.tgt); run.s = s0.tgt; bus.kn = 0; wheel.angle = 0;
  if (demo) { const k = 2 + Math.floor(Math.random() * 3); run.idx = k; run.s = path.stops[k].tgt - 150; placeBus(run.s); bus.v = 8; for (let q = 0; q < 14; q++) seatIn(person({ inBus: true }), true); s0.sched = 0; path.stops.forEach(s => s.sched = 0); }
  spawnCars(tx.cars, [bus.x, bus.z]); applyLook();
  if (!demo) { view = 0; setDoor(true); announce(`ご乗車ありがとうございます。このバスは、${route.dest}、行きです。`); say("ドアが閉まったら発車できます。発車は " + hms(s0.sched, true), ""); }
}
const NEWRUN = () => ({ t: 0, idx: 0, open: false, auto: false, comfort: 70, cSeg: 0, cAcc: 0, cT: 0, cg: 0, cv: 0, cvT: 0, cLast: null, safe: 100, fare: 0, carried: 0, dist: 0, used: 0, regen: 0, log: [], cd: {}, res: [], onb: [], out: [], bT: 0, aT: 0, req: false, sig: {}, over: false, left: 0, combo: 0, fine: 0 });
// ----- フリーモード: 先の道筋を、ウインカーで選びながら継ぎ足していく -----
const paxK = () => TOD[cfg.tod].pax * (1 + 0.2 * up("seat"));
function startFree() {
  if (COURSES[cfg.start]) return startShuto();
  buildBus(cfg.bus); buildStops({ stops: FS }); drawLed(BT.taxi ? { num: "", dest: "空車" } : { num: "自由", dest: "フリー営業" }); people.length = 0; walkers = []; toasts = []; simT = Math.random() * CYC;
  run = Object.assign(NEWRUN(), { free: true, route: { name: "フリーモード" }, ...(cfg.start === "st" ? { a: [1, 1], b: [2, 1] } : cfg.start === "ap" ? { a: [4, 2], b: [3, 2] } : { a: [2, 1], b: [3, 1] }), c: null });
  for (const f of FS) f.n = Math.round(Math.random() * 3.4 * paxK()); const f0 = FS.find(f => f.key === run.a + ">" + run.b); f0.n = Math.max(f0.n, 4);
  run.path = freePath(); const st = run.path.stops.find(q => q.fs === f0); run.s = st.tgt; bus.kn = 0; wheel.angle = 0; placeBus(run.s); freeStops(); run.idx = run.path.stops.indexOf(st);
  JAM = null; JT = cfg.jam === "heavy" ? 6 : 40; spawnCars(TOD[cfg.tod].cars, [bus.x, bus.z]); applyLook(); view = 0; setDoor(true); announce("フリー営業を始めます。"); say("地図を押すと、行き先と待っている人が見える", ""); say(cfg.start === "hw" ? "このまま直進で高速道路。ウインカーで曲がれる" : "ウインカーで、次の交差点の曲がる向きを決める", "");
}
const straight = (a, b) => [2 * b[0] - a[0], 2 * b[1] - a[1]], turnTo = (a, b, k) => { const dx = b[0] - a[0], dz = b[1] - a[1]; return k < 0 ? [b[0] + dz, b[1] - dx] : [b[0] - dz, b[1] + dx]; };
const exits = (a, b) => [straight(a, b), turnTo(a, b, -1), turnTo(a, b, 1)].filter(q => nodeAt(...q));
function freePath() {
  const nodes = [run.a, run.b]; if (!run.c) { const e = exits(run.a, run.b); run.c = goal() ? nextNode(run.a, run.b) : run.auto ? e[Math.floor(Math.random() * e.length)] : e[0]; } nodes.push(run.c);
  while (nodes.length < 6) nodes.push(nextNode(nodes[nodes.length - 2], nodes[nodes.length - 1]));
  const list = []; for (let e = 0; e < 5; e++) { const f = FS.find(q => q.key === nodes[e] + ">" + nodes[e + 1]); if (f) list.push({ e, t: f.t, name: f.name, yomi: f.yomi, f }); }
  const p = buildPath(nodes, false, list); p.stops.forEach((q, i) => { q.fs = list[i].f; q.tgt = q.s - DF; q.wait = q.fs.wait; }); p.stops.sort((x, y) => x.s - y.s); return p;
}
function freeStops() {   // これから通る停留所にだけ、待っている人を立たせる
  const on = run.path.stops.map(q => q.fs);
  for (const f of FS) if (f.wait.length && !on.includes(f)) { f.n = f.wait.length; f.wait.forEach(rem); f.wait.length = 0; f.ann = false; }
  for (const f of on) for (; f.n > 0; f.n--) if (f.wait.length < 9) f.wait.push(waiter(f, f.wait.length));
}
function rebuild() {
  if (SHU) return;
  const cur = run.path.stops[run.idx], fs = cur && cur.fs, at = run.at === run.idx, old = cur && cur.r; run.path = freePath(); let bd = 1e9; const D = (p, q) => Math.hypot(X[p[0]] - X[q[0]], Z[p[1]] - Z[q[1]]), far = D(run.a, run.b) + D(run.b, run.c) + 20;   // 街区を一周して同じ道に戻る道筋では、手前のほうを使う
  run.path.pts.forEach(([x, z], k) => { if (k * STEP > far) return; const d = (x - bus.x) ** 2 + (z - bus.z) ** 2 + (Math.cos(run.path.th[k] - bus.th) < 0 ? 400 : 0); if (d < bd) { bd = d; run.s = k * STEP; } }); freeStops();
  let i = run.path.stops.findIndex(q => q.fs === fs); if (i < 0 || !(at || run.path.stops[i].tgt > run.s - 13)) { i = run.path.stops.findIndex(q => q.tgt > run.s - 4); run.at = -1; run.req = false; run.done = false; } else { run.at = at ? i : -1; run.path.stops[i].r = old; } run.idx = i;
}
function choose(k) {   // ウインカーを押した: 次の交差点の行き先を変える
  if (!run.free) return; const [sg, d] = nextSig(run.path, run.s + FR); if (!sg || sg.i !== run.b[0] || sg.j !== run.b[1] || d < 6) return;
  const q = k ? turnTo(run.a, run.b, k) : nextNode(run.a, run.b); if (!nodeAt(...q)) return say(k < 0 ? "この先、左へは曲がれない" : "この先、右へは曲がれない", ""); if (String(q) !== String(run.c)) { run.c = q; rebuild(); }
}
function stepFree(dt) {
  // 交差点を抜けたら道筋を 1 つ進める
  const [bi, bj] = run.b, c = run.c, d = [Math.sign(c[0] - bi), Math.sign(c[1] - bj)], f = (bus.x - X[bi]) * d[0] + (bus.z - Z[bj]) * d[1], al = Math.sin(bus.th) * d[0] - Math.cos(bus.th) * d[1];
  if (!run.open && al > 0.8 && f > (isCorner(bi, bj) ? cornerR(bi) + 4 : 32) && run.offR < 5) { run.a = run.b; run.b = c; run.c = null; rebuild(); }
  // 道筋と違う方へ走ったら、いまいる道から作り直す
  run.chk = (run.chk || 0) - dt; if (run.chk <= 0 && !run.open) { run.chk = 0.4; const k = pathAt(run.path, run.s); if (run.offR > 5 || Math.cos(run.path.th[k] - bus.th) < -0.3) { const e = whereAmI(); if (e && e[0] + ">" + e[1] !== run.a + ">" + run.b) { const turned = String(e[0]) === String(run.b) && String(e[1]) !== String(straight(run.a, run.b)); if (turned && ding("nosig", 5)) lose("safe", 4, "合図 (ウインカー) を忘れた", 2); run.a = e[0]; run.b = e[1]; run.c = null; bus.ind = 0; rebuild(); } } }
  // 時間がたつと、あちこちの停留所に人が増える
  run.gT = (run.gT || 0) - dt; if (run.gT <= 0) { run.gT = 4.5 / paxK(); const q = FS[Math.floor(Math.random() * FS.length)], on = run.path.stops.find(p => p.fs === q); if (on) { if (Math.hypot(q.x - bus.x, q.z - bus.z) > 60 && q.wait.length < 9) q.wait.push(waiter(q, q.wait.length)); } else if (q.n < 9) q.n++; }
}
function whereAmI() {
  const [x, z] = local(BL / 2, 0), s = Math.sin(bus.th), c = -Math.cos(bus.th);
  if (Math.abs(c) > 0.85) for (let i = 0; i < 5; i++) if (Math.abs(x - X[i]) < hwI(i) + 1) for (let j = 0; j < JM; j++) if (nodeAt(i, j) && nodeAt(i, j + 1) && z > Z[j] + 20 && z < Z[j + 1] - 20) return c > 0 ? [[i, j], [i, j + 1]] : [[i, j + 1], [i, j]];
  if (Math.abs(s) > 0.85) for (let j = 0; j <= JM; j++) if (Math.abs(z - Z[j]) < hwJ(j) + 1) for (let i = 0; i < 4; i++) if (nodeAt(i, j) && nodeAt(i + 1, j) && x > X[i] + 20 && x < X[i + 1] - 20) return s > 0 ? [[i, j], [i + 1, j]] : [[i + 1, j], [i, j]];
  return null;
}
function waiter(s, q) { const f = -0.7 - (q % 9) * 0.75, l = 1.15 + Math.floor(q / 9) * 0.7, old = Math.random() < 0.22, p = person({ x: s.x + s.d[0] * f + s.l[0] * l, z: s.z + s.d[1] * f + s.l[1] * l, th: s.th + Math.PI / 2 + (Math.random() - 0.5), old, sp: old ? 0.65 : 1.2 + Math.random() * 0.4 }); if (old) p.c[2] = C("#c9c7c2"); return p; }
const sdOK = (x, z) => { if (x > GATE - 20 && x < HX1 + 20) return false; const d = roadDist(x, z); return d < -0.8 && d > -3.2; };
function placeBus(s) {
  const p = run.path, k = pathAt(p, s), q = pathAt(p, s + BL), a = p.pts[k], b = p.pts[q];
  Object.assign(bus, { x: a[0], z: a[1], th: Math.atan2(b[0] - a[0], -(b[1] - a[1])), v: 0, ax: 0, ay: 0, fx: 0, fy: 0, yaw: 0, st: 0, rpm: 550, gear: 1, shiftT: 0, blipT: 0, blipAt: undefined, dnR: 0, thLo: false, tapAt: -9, stallT: 0, boost: 0, thr: 0, brk: 0, roll: 0, pitch: 0, rv: 0, pv: 0, heave: 0, hv: 0, door: bus.door || 0, ind: 0, rev: false, spin: 0, kw: 0, kn: bus.kn || 0, knOn: false, horn: false });
}
const mass = () => BT.empty * (1 + 0.012 * TU.seat) + (run ? run.onb.length : 0) * MPAX;
const ding = (k, sec) => { if ((run.cd[k] || 0) > run.t) return false; run.cd[k] = run.t + sec; return true; };
// 乗り心地の加点・減点。お客さんが乗っていないときは採点しない
function comf(v, text) {
  if (run.over || !run.onb.length) return; const c = run.comfort; run.comfort = clamp(c + v, 0, 100); run.cSeg += run.comfort - c; run.cLast = { v, text, t: run.t };
}
function jolt(v) { if (run.over || !run.onb.length) return; run.cAcc += v; if (run.cAcc >= 1) { run.cAcc -= 1; comf(-1, "揺れ"); } }   // 細かい揺れは 1 点たまるごとに引く
const shortC = t => t.split("。")[0];
function lose(kind, pts, text, sec) { if (kind === "comfort" && !run.onb.length) return; if (run.over || !ding(text, sec || 4)) return; if (kind === "comfort") { pts = Math.max(1, Math.round(pts)); comf(-pts, shortC(text)); } else run[kind] = Math.max(0, run[kind] - pts); run.bad = true; if (!run.demo) { let m = kind === "comfort" ? ` 乗り心地 −${pts}` : ""; if (run.free && kind === "safe") { const v = pts * 50; run.fine += v; rec("cost", v); ST.yen = Math.max(0, ST.yen - v); m = " −" + yen(v); } say(text + m, "bad"); run.log.push(text); } }

// ----- 乗り降り -----
function freeSeat() { for (let i = 0; i < SEATS.length; i++) if (!run.onb.some(p => p.seat === i) && Math.random() < 0.5) return i; return SEATS.findIndex((_, i) => !run.onb.some(p => p.seat === i)); }
function seatIn(p, now) {   // 乗ったお客さんの席を決める。席がなければ立つ
  const n = run.path.stops.length; p.inBus = true; p.th = 0; p.dest = Math.min(n - 1, run.idx + 1 + Math.floor(Math.random() * Math.min(5, n - run.idx - 1))); p.seat = freeSeat(); p.x0 = bus.x; p.z0 = bus.z; p.t0 = run.t; p.d0 = run.dist; p.lead = !run.onb.length;
  if (SHU) { p.dn = BT.taxi && run.onb.length ? run.onb[0].dn : shCnt() + (BT.taxi ? PAS.length : 1 + Math.floor(Math.random() * PAS.length)); p.to = PAS[p.dn % PAS.length].name; } else if (BT.taxi && run.onb.length) p.to = run.onb[0].to; else if (run.free) { const here = run.path.stops[run.idx].fs, c = FS.filter(q => q.name !== here.name && Math.hypot(q.x - here.x, q.z - here.z) > 200); let q = c[Math.floor(Math.random() * c.length)]; const mate = run.onb[Math.floor(Math.random() * run.onb.length)]; if (mate && mate.to !== here.name && Math.random() < 0.5) p.to = mate.to; else { if (Math.random() < (BT.taxi ? 0 : 0.75)) { const ah = run.path.stops.slice(run.idx + 1).map(k => k.fs).filter(k => k.name !== here.name); if (ah.length) q = ah[Math.floor(Math.random() * ah.length)]; } p.to = q.name; } }
  if (BT.tour && p.lead && !SHU) newTour(p);
  run.onb.push(p);
  let f, x, y;
  if (p.seat >= 0) { [f, x, y] = SEATS[p.seat]; y -= 0.46; } else { const k = run.onb.filter(q => q.seat < 0).length; f = 2.0 + (k * 0.62) % 3.6; x = [-0.28, 0.22, -0.6][k % 3]; y = 0.38; }
  p.goal = { f, x, y }; p.wp = BT.taxi ? [[f, x, y]] : BT.small ? [[DM, 0.12, 0.6], [f, 0.12, 0.6], [f, x, 0.6]] : [[2.7, -0.25, 0.38], [f, x < 0 ? -0.12 : 0.12, y], [f, x, y]];
  if (now) { p.x = x; p.z = -f; p.y = y; p.wp = []; p.sit = p.seat >= 0; if (p.sit) p.y = y + 0.06; } else { p.x = -BW + 0.3; p.z = -DM; p.y = BT.taxi ? 0.1 : BT.small ? 0.6 : 0.38; p.sit = false; p.hide = !!BT.taxi; }
}
function stepInside(dt) {
  let mv = 0;
  for (const p of run.onb) if (p.wp && p.wp.length) { mv++; const [f, x, y] = p.wp[0]; if (walkTo(p, x, -f, dt * 1.15)) { p.wp.shift(); if (!p.wp.length) { p.walk = 0; p.th = 0; p.hide = false; if (p.seat >= 0 && !p.exit) { p.sit = true; y0(p, y + 0.06); } } } else y0(p, lerp(p.y, y, clamp(dt * 4, 0, 1))); }
  run.moving = mv;
}
const y0 = (p, y) => { p.y = y; };
const local = (f, x) => { const s = Math.sin(bus.th), c = Math.cos(bus.th); return [bus.x + s * f + c * x, bus.z - c * f + s * x]; };
const offHere = p => SHU ? p.dn <= shCnt() || p.give : run.free ? p.to === (run.path.stops[run.idx] || {}).name || p.give : p.dest <= run.idx;
const destStop = p => SHU ? run.path.stops[Math.max(p.dn - run.lap * PAS.length, run.idx)] : run.path.stops.find((z, i) => i >= run.idx && z.name === p.to);
const isLast = () => !run.free && run.idx === run.path.stops.length - 1;
// タクシーのメーター: 700 円から、300 m を過ぎると 80 m ごとに 100 円。遠回りの分は取れない
// ツアーは 1 か所ごとに 3,000 円 + 100 m 400 円。乗り心地がよいほど上がる (0.6〜1.6 倍)
const wx = () => 1 + (cfg.rain === "1" ? 0.25 : 0) + (cfg.tod === "night" ? 0.25 : 0);   // 雨と夜は、それぞれ 25% 増し
const meter = p => Math.round(meter0(p) * wx() / 10) * 10;
const farM = p => SHU ? run.dist - p.d0 : Math.min(run.dist - p.d0, Math.hypot(bus.x - p.x0, bus.z - p.z0) * 1.6 + 200);
const meter0 = p => SHU && BT.tour ? Math.round((6000 + 1.8 * Math.min(farM(p), SC.L * 1.05) + (p.hy || 0)) * (0.6 + run.comfort / 100) / 10) * 10 : BT.tour ? Math.round((3000 + 4 * farM(p)) * (0.6 + run.comfort / 100) / 10) * 10 : 700 + 100 * Math.floor(Math.max(0, farM(p) - 300) / 80) + Math.floor((p.hy || 0) / 100) * 100 + Math.floor((p.jt || 0) / 90) * 100;
const fareOf = p => BT.taxi ? (p.lead ? meter(p) * (1 + 0.1 * up("ad")) : 0) : wx() * (210 + 30 * Math.floor((SHU ? run.dist - p.d0 : Math.hypot(bus.x - p.x0, bus.z - p.z0)) / 100) + (p.hy || 0)) * (BT.fk || 1) * (1 + 0.1 * up("ad")) * (run.free && !SHU && p.to !== run.path.stops[run.idx].name ? 0.5 : 1);   // 乗った距離で決まる (対距離制)。8 分たっても着かない人は次で降りて半額
function stepStops(dt) {
  const st = run.path.stops[run.idx]; if (!st) return;
  if (run.open && bus.door > 0.9 && run.at === run.idx) {
    // 降りる人: 前ドアから (運賃を払う)
    const q = run.onb.filter(p => offHere(p) && !p.exit), k = (1 - 0.3 * bus.kn) * (1 - 0.15 * up("door"));
    run.aT -= dt; if (q.length && run.aT <= 0) { const p = q.sort((a, b) => b.z * -1 - a.z * -1)[0]; p.exit = true; p.sit = false; const y = p.y > 0.55 ? 0.6 : 0.38; if (!BT.taxi) p.y = y; else p.hide = true; p.wp = BT.taxi ? [[DF, -0.3, p.y]] : BT.small ? [[-p.z, 0.12, 0.6], [DF, 0.12, 0.6], [DF, -0.4, 0.6]] : [[-p.z, 0, y], [5.9, 0, 0.38], [DF, -0.35, 0.38]]; run.aT = (p.old ? 2.2 : 1.1) * k; }
    for (const p of run.onb.slice()) if (p.exit && !p.wp.length) { run.onb.splice(run.onb.indexOf(p), 1); run.carried++; { const v = fareOf(p); if (v) earn(v, BT.taxi ? "運賃" : ""); } if (!run.demo) { ST.pax++; rec("pax", 1); } blip(); const [x, z] = local(DF, -BW + 0.1); Object.assign(p, { hide: false, inBus: false, x, z, y: 0.15, seat: -1, exit: false, away: 1 }); const [ax, az] = local(DF + 0.6, -BW - 1.15), o = 9 + Math.random() * 14, dn = Math.random() < 0.6 ? 1 : -1; p.route = [[ax, az], [ax + st.d[0] * o * dn, az + st.d[1] * o * dn]]; }
    // 乗る人: 中ドアから
    run.bT -= dt; if (st.wait.length && run.bT <= 0 && run.onb.length < CAP && !(BT.one && run.onb.some(offHere)) && !(BT.taxi && run.grp <= 0)) { const [x, z] = local(DM, -BW - 0.5), p = st.wait[0]; if (!p.go) p.go = 1; const [dx, dz] = local(DM, -BW + 0.05); if (p.go === 1) { if (walkTo(p, x, z, dt * 1.5)) p.go = 2; } else if (walkTo(p, dx, dz, dt)) { st.wait.shift(); run.grp--; seatIn(p); blip(); run.bT = (p.old ? 1.4 : 0.35) * k; } }
    const full = run.onb.length >= CAP || (BT.taxi && run.grp <= 0); if (full && !BT.taxi && st.wait.length && ding("full", 20)) say("満員です", ""); const done = (!st.wait.length || (full && !(st.wait[0].go))) && !run.onb.some(offHere);
    if (done && !run.done) { run.done = true; if (BT.taxi) { taxiReady(); return; } if (isLast()) { if (!run.over) finish(); } else if (run.free) say("乗り降り完了。ドアを閉めて発車", "good"); else say(clock() < st.sched - 2 ? "乗り降り完了。" + hms(st.sched, true) + " まで待つ" : "乗り降り完了。ドアを閉めて発車", "good"); }
  }
  // 発車したとき
  const last = isLast();
  if (run.at === run.idx && run.s > st.tgt + 4 && !last) {
    if (run.free) { if (run.onb.some(p => offHere(p))) lose("safe", 4, "降りるお客さんを乗せたまま発車", 1); return nextStop(); }
    const late = clock() - st.sched; let ts = late < -5 ? 0 : late <= 60 ? 30 : Math.max(0, 30 * (1 - (late - 60) / 180));
    if (late < -5) { say("早発: 時刻より早く発車した", "bad"); run.log.push(st.name + "を早発"); }
    st.r.time = ts; st.r.late = late; run.res.push(st.r);
    if (st.wait.length) { if (run.onb.length < CAP) lose("safe", 8, "乗るお客さんを置いてきた", 1); else say("満員。待っている人は次のバスへ", ""); st.wait = []; } for (const p of run.onb) if (p.dest <= run.idx) { p.dest = run.idx + 1; if (!run.cd.left) lose("safe", 8, "降りるお客さんを乗せたまま発車", 1); }
    nextStop();
  } else if (run.at !== run.idx && run.s > st.tgt + 13 && !last) {
    if (run.free) { if (run.onb.some(offHere)) { run.combo = 0; lose("safe", 4, st.name + "で降りる人がいたのに通過", 1); } return nextStop(); }
    const need = st.wait.length || run.onb.some(p => p.dest === run.idx);
    if (need) { lose("safe", 6, st.name + "を通過してしまった", 1); run.res.push({ name: st.name, pos: 0, time: 0, miss: true }); for (const p of run.onb) if (p.dest === run.idx) p.dest++; st.wait = []; } else say(st.name + "は乗り降りなし。通過", "");
    nextStop();
  }
  // 車内放送と降車ボタン
  const s1 = run.path.stops[run.idx], prev = run.path.stops[run.idx - 1] || (run.free ? { tgt: s1 ? s1.tgt - 260 : 0 } : null);
  if (s1 && prev && run.at !== run.idx) {
    const d = s1.tgt - run.s, tot = s1.tgt - prev.tgt;
    const A = s1.fs || s1; if (!A.ann && run.s > prev.tgt + 25) { A.ann = true; if (!BT.taxi) announce((isLast() ? "次は、終点、" : "次は、") + s1.yomi + "。" + s1.yomi + "です。"); }
    if (!BT.taxi && A.ann && !run.req && d < tot * 0.6 && (run.onb.some(offHere) || isLast())) { run.req = true; bell(); if (!run.demo) setTimeout(() => announce("次、止まります。"), 900); }
  }
}
const SPOTS = [["さくら公園", "池と桜"], ["みなみモール", "お買い物"], ["中央商店街", "食べ歩き"], ["総合体育館", "試合の見学"], ["海岸通り", "並木道の散歩"], ["北町一丁目", "町歩き"], ["市役所前", "展望ロビー"], ["図書館前", "れんが造りの図書館"]];
function newTour(p) {   // 見どころ 2 か所と、高速で空港。順番は毎回変わる
  const here = run.path.stops[run.idx].name, s = SPOTS.filter(q => q[0] !== here && FS.some(f => f.name === q[0])).sort(() => Math.random() - 0.5).slice(0, 2).map(q => q[0]); s.splice(Math.floor(Math.random() * 3), 0, here === "みなと空港" ? "桜台駅前" : "みなと空港"); p.tour = s; p.leg = 1; p.legs = s.length; p.to = s[0];
}
function tourStop() {   // 見どころに着いた: その区間の料金をもらって、次の見どころへ
  const p = run.onb[0], q = SPOTS.find(z => z[0] === p.to); earn(fareOf(p), "見学 " + (q ? q[1] : "飛行機")); p.tour.shift(); p.leg++; p.x0 = bus.x; p.z0 = bus.z; p.d0 = run.dist; p.told = false; for (const o of run.onb) o.to = p.tour[0];
}
function taxiReady() {   // お客さんが乗った (または降りた): 表示を変えて、行き先までのナビを引く
  const p = run.onb[0]; drawLed({ num: "", dest: p ? (BT.tour ? "ツアー" : "賃走") : "空車" }); if (run.free) { run.c = null; rebuild(); run.done = true; }
}
// 行き先の停留所へ一番近い曲がり方を探す (タクシーのナビと、自動運転)
function navNext(a, b, name) {
  const K = (p, q) => p + ">" + q, seen = new Set([K(a, b)]); let q = exits(a, b).map(c => [b, c, c]);
  for (let n = 0; n < 14 && q.length; n++) { const w = []; for (const [p, c, first] of q) { const k = K(p, c); if (seen.has(k)) continue; seen.add(k); const f = FS.find(z => z.key === k); if (f && f.name === name) return first; for (const e of exits(p, c)) w.push([c, e, first]); } q = w; }
  return null;
}
function goal() { if (!run.onb || !run.onb.length) return null; if (BT.taxi) return run.onb[0].to; if (!run.auto) return null; const n = {}; for (const p of run.onb) n[p.to] = (n[p.to] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; }
const nextNode = (a, b) => { const t = goal(); return (t && navNext(a, b, t)) || exits(a, b)[0]; };
function nextStop() { const q = run.path.stops[run.idx]; if (q && q.fs) q.fs.ann = false; run.idx++; if (run.free) run.at = -1; run.req = false; run.done = false; }
function setDoor(o) {
  if (!run || run.over) return;
  if (o) {
    const st = run.path.stops[run.idx], off = run.s - st.tgt;
    if (Math.abs(bus.v) > 0.15) return say("止まってからドアを開ける", "bad");
    if (run.at !== run.idx) {
      const [fx, fz] = local(BL, -BW), gap = roadDist(fx, fz);
      if (Math.abs(off) > 7) return say(off < 0 ? `停留所まであと ${Math.round(-off)} m` : `${Math.round(off)} m 行き過ぎ`, "bad");
      if (gap > 2.2) return say("歩道から離れすぎ", "bad");
      const pos = clamp(50 * (1 - (Math.abs(off) - 0.7) / 5.3), 0, 50), g2 = clamp(20 * (1 - (Math.max(gap, 0) - 0.6) / 1.1), 0, 20);
      st.r = { name: st.name, pos: pos + g2, off, gap, time: 30, late: clock() - st.sched }; run.at = run.idx;
      if (isLast()) { st.r.time = st.r.late <= 60 ? 30 : Math.max(0, 30 * (1 - (st.r.late - 60) / 180)); run.res.push(st.r); }
      if (run.t > 1) { const good = Math.abs(off) <= 1 && gap < 0.8 && !run.bad; run.combo = good ? run.combo + 1 : 0; run.bad = false; if (good) { comf(2, "ぴったり停車"); earn(100 * Math.min(run.combo, 10), run.combo > 1 ? `ていねい運転 ${run.combo} 連続` : "ていねい運転"); } }
      if (run.t > 1 && run.onb.length) { const q = Math.round(run.cSeg); say(`この区間の乗り心地 ${q > 0 ? "+" : q < 0 ? "−" : "±"}${Math.abs(q)} (いま ${Math.round(run.comfort)})`, q > 0 ? "good" : q < 0 ? "bad" : ""); } run.cSeg = 0;
      if (run.t > 1) say(Math.abs(off) <= 0.7 && gap < 0.7 ? `ぴったり停車 (${Math.abs(off).toFixed(1)} m)` : `停車位置 ${off > 0 ? "+" : "−"}${Math.abs(off).toFixed(1)} m、歩道まで ${Math.max(gap, 0).toFixed(1)} m`, Math.abs(off) < 2 ? "good" : "");
    }
    if (BT.tour && run.onb.length && run.onb.every(offHere) && run.onb[0].tour && run.onb[0].tour.length > 1) tourStop();
    run.grp = !BT.taxi ? 99 : run.onb.every(offHere) ? 1 + Math.floor(Math.random() * 3) : 0; if (run.free) for (const p of run.onb) if (!BT.taxi && run.t - p.t0 > (SHU ? 1500 : 480)) p.give = true;
    run.open = true; run.bT = 0.3; run.aT = 0.2; if ((cfg.mode === "easy" || run.auto) && !BT.small) bus.knOn = true; airFx(0.5); doorFx(true);
  } else { if (run.open) { run.open = false; bus.knOn = false; airFx(0.35); doorFx(false); } }
}
function settle() {   // 燃料代と走行距離を記録する
  if (!run || run.demo) return; const km = run.dist / 1000 - (run.kmS || 0), fu = run.used * FUEL[cfg.bus] - (run.fuS || 0); run.kmS = run.dist / 1000; run.fuS = run.used * FUEL[cfg.bus]; ST.km[cfg.bus] = (ST.km[cfg.bus] || 0) + km; ST.yen = Math.max(0, ST.yen - fu); rec("km", km); rec("cost", fu); saveST();
}
function freeEnd() {
  settle(); ST.trips++; rec("trips", 1); const cost = run.used * FUEL[cfg.bus], pr = run.fare - cost - run.fine - (run.toll || 0), nb = pr > ST.best; if (nb) ST.best = Math.round(pr); saveST(); run.over = true;
  $("rk").textContent = "￥"; $("rt").textContent = "利益 " + yen(pr) + (nb ? "  自己ベスト" : ""); $("rs").textContent = `フリーモード・${BT.name}　輸送 ${run.carried} 人　営業 ${Math.floor(run.t / 60)} 分　走行 ${(run.dist / 1000).toFixed(1)} km`;
  const mx = Math.max(run.fare, cost, run.fine, 1); $("rb").innerHTML = [["売上", run.fare], ["燃料代", cost], ["高速料金", run.toll || 0], ["罰金", run.fine]].map(([n, v]) => `<div class="bar"><span>${n}</span><i style="--w:${v / mx * 100}%"></i><span>${yen(v)}</span></div>`).join("");
  $("rl").textContent = `所持金 ${yen(ST.yen)}　総走行距離 ${odo().toFixed(1)} km`; setState("res");
}
function finish() {
  run.over = true; if (run.demo) { setTimeout(() => state === "menu" && startRun(true), 1500); return; }
  announce("終点です。ご乗車ありがとうございました。");
  {   // 記録はすぐに付け、結果の画面は少し後に出す
    const r = run.res, S = r.length ? r.reduce((a, q) => a + q.pos / 70 * 100, 0) / r.length : 0, Ti = r.length ? r.reduce((a, q) => a + q.time / 30 * 100, 0) / r.length : 0, tot = Math.round(S * 0.25 + Ti * 0.2 + run.comfort * 0.3 + run.safe * 0.25);
    const rk = tot >= 92 ? "S" : tot >= 80 ? "A" : tot >= 65 ? "B" : "C", b = bests(), k = cfg.route + "_" + cfg.mode, nb = !run.usedAuto && !(b[k] >= tot); if (nb) { b[k] = tot; save("bus_best", b); }
    $("rk").textContent = rk; $("rt").textContent = tot + " 点" + (nb ? "  自己ベスト" : ""); const km = run.dist / 1000, bt = BT, eff = `${(km / Math.max(run.used, 0.001)).toFixed(cfg.bus === "fc" ? 1 : 2)} km/${BT.unit}`;
    $("rs").textContent = `${run.route.name}・${bt.name}　輸送 ${run.carried} 人` + (run.usedAuto ? "　(自動運転あり)" : "");
    $("rb").innerHTML = [["停車位置", S], ["定時運行", Ti], ["乗り心地", run.comfort], ["安全運転", run.safe]].map(([n, v]) => `<div class="bar"><span>${n}</span><i style="--w:${Math.round(v)}%"></i><span>${Math.round(v)}</span></div>`).join("");
    const cnt = {}; run.log.forEach(l => cnt[l] = (cnt[l] || 0) + 1);
    settle(); ST.trips++; rec("trips", 1); earn(tot * 10); saveST();
    $("rl").textContent = `売上 ${yen(run.fare)} (採点の手当 ${yen(tot * 10 * (run.auto ? 0.5 : 1))} を含む)、所持金 ${yen(ST.yen)}。走行 ${km.toFixed(1)} km、${eff}` + (run.regen > 0.01 ? `、回生 ${run.regen.toFixed(2)} kWh` : "") + "。" + (Object.keys(cnt).length ? "減点: " + Object.entries(cnt).map(([a, n]) => a + (n > 1 ? ` ×${n}` : "")).join("、") : "減点なし。");
    const R = run; setTimeout(() => { if (run === R && state !== "menu") setState("res"); }, 2200);
  }
}

// ----- 横断歩道の歩行者 -----
function stepWalkers(dt) {
  const [sg, d] = nextSig(run.path, run.s + FR);
  if (sg && sg.turn && d < 90 && !(run.wsg && sg.i === run.wsg.i && sg.j === run.wsg.j && sg.turn === run.wsg.turn && sg.axis === run.wsg.axis)) { run.wsg = sg; run.wst = 0; }
  if (run.wsg && !run.wst) { const w = run.wsg, p = phase(w.i, w.j, w.axis); if (p < 2 && Math.hypot(w.p[0] - bus.x, w.p[1] - bus.z) < 120) { run.wst = 1; const n = 1 + Math.floor(Math.random() * 3);
    for (let q = 0; q < n; q++) { const s = Math.random() < 0.5 ? 1 : -1, o = 15.2 + w.o2 + Math.random() * 2.2, e = w.w2 + 0.8 + Math.random() * 1.2, r = [-w.d2[1], w.d2[0]], cx = w.p[0] + w.d2[0] * o, cz = w.p[1] + w.d2[1] * o; walkers.push(person({ x: cx + r[0] * e * s, z: cz + r[1] * e * s, y: 0.08, sp: 1.25 + Math.random() * 0.4, tx: cx - r[0] * (w.w2 + 1.5) * s, tz: cz - r[1] * (w.w2 + 1.5) * s })); } } }
  for (const p of walkers.slice()) {
    const s = Math.sin(bus.th), c = Math.cos(bus.th), dx = p.x - bus.x, dz = p.z - bus.z, f = dx * s - dz * c, r = dx * c + dz * s;
    if (Math.abs(bus.v) > 0.3 && f > RE - 0.2 && f < FR + 0.25 && Math.abs(r) < BW + 0.2 && !p.safe) { p.safe = true; if (f > FR - 1.5 && Math.abs(bus.v) > 1.1) { bus.v = 0; lose("safe", 40, "歩行者と接触しそうになり緊急停止", 5); } p.x += c * Math.sign(r) * 0.6 + (f > FR - 1.6 ? s * 1.2 : 0); p.z += s * Math.sign(r) * 0.6 - (f > FR - 1.6 ? c * 1.2 : 0); }
    if (walkTo(p, p.tx, p.tz, dt)) { walkers.splice(walkers.indexOf(p), 1); p.route = [[p.x + (p.x > bus.x ? 8 : -8), p.z]]; rem(p); }
  }
  for (const p of people.slice()) {
    if (p.route) { if (!p.route.length) { rem(p); continue; } if (walkTo(p, p.route[0][0], p.route[0][1], dt)) p.route.shift(); }
    else if (p.stroll !== undefined) { const P = run.path; p.stroll += p.dirn * p.sp * dt / STEP; if (p.stroll < 1 || p.stroll > P.pts.length - 2) { p.dirn *= -1; p.stroll = clamp(p.stroll, 1, P.pts.length - 2); } const k = Math.floor(p.stroll), th = P.th[k], x = P.pts[k][0] - Math.cos(th) * 4.4, z = P.pts[k][1] - Math.sin(th) * 4.4; p.hide = !sdOK(x, z); p.x = x; p.z = z; p.th = th + (p.dirn < 0 ? Math.PI : 0); p.walk = 1; p.ph += dt * 8; }
  }
}

// ----- 自動運転 (メニューの背景・お手本・ハンドル自動) -----
function autoSteer(dt) {
  const p = run.path, Ld = BL * 0.98 + Math.abs(bus.v) * 0.45, k = pathAt(p, run.s + Ld), dx = p.pts[k][0] - bus.x, dz = p.pts[k][1] - bus.z, s = Math.sin(bus.th), c = Math.cos(bus.th), f = dx * s - dz * c, r = dx * c + dz * s;
  const de = Math.atan2(2 * BL * r, f * f + r * r), tg = clamp(de / steerMax(bus.v) * WMAX, -WMAX, WMAX); wheel.angle += clamp(tg - wheel.angle, -330 * dt, 330 * dt);
}
// タイヤが出せる横向きの力 (m/s²)。スポーツカーは約 1 G
const latMax = () => (cfg.rain === "1" ? 3.6 : 5.2) * (BT.grip || 1);
const steerMax = v => (1 + 0.08 * TU.steer) * (BT.grip ? Math.min(DMAX, Math.atan(BL * latMax() * 1.25 / Math.max(v * v, 1))) : DMAX / (1 + (v / 9.5) ** 2));   // 乗用車は、ハンドルをいっぱいに切るとタイヤの限界まで曲がる
function autoInd() { const [sg, d] = nextSig(run.path, run.s + FR); if (sg && sg.turn && d < 32) bus.ind = sg.turn; const st = run.path.stops[run.idx]; if (st && run.at !== run.idx && st.tgt - run.s < 35 && st.tgt > run.s && wantStop(st) && !(sg && sg.turn && d < 32)) bus.ind = -1; }
const wantStop = st => (st.wait.length > 0 && !(BT.taxi && run.onb.length)) || isLast() || run.onb.some(offHere);
function autoPedal() {
  const p = run.path, v = bus.v, sF = run.s + FR; let need = 0, hold = false, lim = SHU ? Math.min(BT.tour ? 52 : 40, CO.lim / 3.6 + 0.3) : limAt(bus.x) === LHW ? 26.2 : 15.3; const kA = SHU ? (BT.tour ? 4.6 : BT.taxi ? 3 : 2) : 1.3;
  const con = (d, v2) => { if (d < 0.25 && !v2) hold = true; need = Math.max(need, v2 ? (v * v - v2) / (2 * Math.max(d, 0.15)) : d > 1.2 && v > 1.1 ? (v * v - 1.1) / (2 * (d - 1)) : v * v / (2 * Math.max(d, 0.15))); };   // 止まり際はブレーキを抜いて、すっと止まる
  for (const gt of p.gates) if (gt - run.s > -4 && gt - run.s < 440) { const d = gt - sF; if (d < 6) lim = Math.min(lim, 4.9); if (v > 4.9) con(Math.max(d - 3, 0.6), 24); }
  if (lim > 17 && !SHU) for (let d = 10; d < 340; d += 10) if (limAt(p.pts[pathAt(p, run.s + d)][0]) === LC) { if (v > 15) con(Math.max(d - 6, 1), 222); break; }
  for (let d = 0; d < 30 + v * 7; d += 2) { const k = p.k[pathAt(p, run.s + d)]; if (k > (SHU ? 0.001 : 0.004)) { const v2 = kA / k; if (v * v > v2) con(Math.max(d - 1, 0.6), v2); if (d < 3) lim = Math.min(lim, Math.sqrt(v2) + 0.2); } }
  const [sg, sd] = nextSig(p, sF);
  if (sg && sd < 180) { const st = sig(sg.i, sg.j, sg.axis); let stop = !(st === "g" || (st === "a" && sg.turn === 1)); if (st === "y" && v * v / (2 * Math.max(sd, 0.1)) > 2.4 && (sd < 1.5 || phase(sg.i, sg.j, sg.axis) + sd / Math.max(v * (sg.turn ? 0.75 : 1), 3) < 18.3)) stop = false;   // 黄: 赤になる前に通りきれるときだけ進む
    if (st === "g" && phase(sg.i, sg.j, sg.axis) + sd / Math.max(v, 4) + (sg.turn ? 1.5 : 0) > 17.5) stop = true;
    if (!stop && sg.turn === 1 && st === "g" && sd > -0.5) for (const c of cars) { const dx = c.x - sg.p[0], dz = c.z - sg.p[1], f = dx * sg.d1[0] + dz * sg.d1[1], r = -dx * sg.d1[1] + dz * sg.d1[0], hd = Math.sin(c.th) * sg.d1[0] - Math.cos(c.th) * sg.d1[1]; if ((f > -14 && f < 130 && r > 0.5 && r < sg.w1 + 0.4 && hd < -0.2) || (Math.abs(f) < 22 && r > 0 && r < 30 && hd < 0.5 && c.v > 0.5)) stop = true; }
    if (stop && sd > -1) con(sd - 0.7); }
  // 曲がっている間は、大きく振れる前の角のまわりも見る
  if (Math.abs(bus.st) > 0.1) {
    const vv = Math.max(v, 1.8), yw = vv * Math.tan(bus.st) / BL;
    for (const c of cars) { if ((c.x - bus.x) ** 2 + (c.z - bus.z) ** 2 > 400) continue; const dh = Math.atan2(Math.sin(c.th - bus.th), Math.cos(c.th - bus.th)) * Math.sign(bus.st); if (dh < 0.15 || dh > 1.9) continue;
      for (const t of [0.5, 1.1, 1.8]) { const am = bus.th + yw * t / 2, a = bus.th + yw * t, px = bus.x + Math.sin(am) * vv * t + Math.sin(a) * (FR - 0.7), pz = bus.z - Math.cos(am) * vv * t - Math.cos(a) * (FR - 0.7); for (const o of [-1.4, 0, 1.4]) if ((c.x + Math.sin(c.th) * o - px) ** 2 + (c.z - Math.cos(c.th) * o - pz) ** 2 < (BW + 1.25) ** 2) con(0.2); } }
  }
  // 横断歩道の人: 2 秒先に前を横切るなら待つ
  if (walkers.length) { const sn = Math.sin(bus.th), cs = Math.cos(bus.th); for (const q of walkers) { const dx = q.x - bus.x, dz = q.z - bus.z, f = dx * sn - dz * cs, e = dx * cs + dz * sn; if (q.safe || f < FR - 0.8 || f > FR + 5 + v * 1.8) continue; const wx = q.tx - q.x, wz = q.tz - q.z, l = Math.hypot(wx, wz); if (l < 0.3) continue; const e2 = e + (wx * cs + wz * sn) / l * Math.min(l, q.sp * 3.2), m = BW + 0.9; if (Math.min(e, e2) < m && Math.max(e, e2) > -m) con(Math.max(0.2, f - FR - 2)); } }
  const st = run.path.stops[run.idx]; if (st && run.at !== run.idx && st.tgt > run.s - 0.8 && st.tgt - run.s < (SHU ? 1000 : 190) && wantStop(st)) con(st.tgt - run.s);
  const b = blocked(p, run.s, FR + 0.6, FR + 26 + v * v / 3, BW + 0.1, bus); if (b !== null) con(b - FR - 2.2);
  if (hold) { input.thr = 0; input.brk = v > 0.04 ? 0.23 : 0.5; run.brkL = true; return; }
  if (need > 0.85 || (run.brkL && need > 0.45)) { run.brkL = true; input.thr = 0; input.brk = brakeFor(Math.min(need * 1.04, 6)); } else { run.brkL = false; input.brk = 0; input.thr = clamp((lim - v) * 0.22, 0, run.moving ? (BT.small ? 0.2 : 0.4) : SHU && !BT.tour ? 0.95 : 0.62) * (need > 0.4 ? 0.2 : 1); if (v > lim + 0.8) input.brk = 0.12; }
}
const brakeFor = a => Math.pow(clamp(a * mass() / (7 * (BT.empty + (BT.lo || 1500)) * (1 + 0.1 * TU.brk)), 0, 1), 1 / 1.5);
function autoDoors() {
  const st = run.path.stops[run.idx]; if (!st) return;
  if (!run.open && run.at !== run.idx && Math.abs(run.s - st.tgt) < 1.2 && bus.v < 0.05 && wantStop(st)) setDoor(true);
  if (run.open && run.done && !run.over && run.moving === 0 && (run.free || clock() >= st.sched)) setDoor(false);
}

// ----- 物理 -----
const cvtR = (av, thr) => { const g = (BT.gr || CARD.gears), want = 1350 + 4300 * Math.pow(thr, 1.3), k = av / WR * CARD.final * (1 + 0.07 * TU.final) * 9.549; return clamp(want / Math.max(k, 1), g[g.length - 1], g[0]); };   // 無段変速: 踏み具合で決まる回転に保つ
const tq = (t, rpm) => { const f = (rpm - t[0][0]) / 250, i = Math.floor(f); return i < 0 ? t[0][1] : i >= t.length - 1 ? t[t.length - 1][1] : lerp(t[i][1], t[i + 1][1], f - i); };
function physics(dt) {
  const b = bus, m = mass(), easy = cfg.mode === "easy" || run.auto, rain = cfg.rain === "1";
  // 入力
  if (keys.w || keys.arrowup) { input.thr = Math.min(1, input.thr + dt * 1.1); keys.t = 1; } else if (keys.t) { input.thr = 0; keys.t = 0; }
  if (keys.s || keys.arrowdown) { input.brk = Math.min(0.85, input.brk + dt * 0.6); keys.b = 1; } else if (keys.b) { input.brk = Math.max(0, input.brk - dt * 2.5); if (!input.brk) keys.b = 0; }
  if (run.auto) { autoPedal(); autoDoors(); }
  if (easy && !b.rev) { autoSteer(dt); autoInd(); }
  else { const L = keys.arrowleft || keys.a, R = keys.arrowright || keys.d; if (L || R) wheel.angle = clamp(wheel.angle + (R ? 1 : -1) * 170 * dt, -WMAX, WMAX); else if (wheel.pid === null) wheel.angle *= Math.exp(-dt * Math.min(Math.abs(b.v), 6) * 0.5); }
  const locked = run.open || b.door > 0.03 || b.kn > 0.1 || run.over;   // ドアが開いている間は動かない (インターロック)
  if (locked && input.thr > 0.3 && Math.abs(b.v) < 0.1 && !run.auto && ding("lock", 4)) say(run.open ? "ドアを閉めてから発車" : "車高を戻しています", "");
  b.thr += ((locked ? 0 : input.thr) - b.thr) * clamp(dt * 5 * (1 + 0.28 * TU.resp), 0, 1); b.brk += ((locked ? 0.7 : input.brk) - b.brk) * clamp(dt * (input.brk > b.brk ? 6 : 9), 0, 1);
  const UPP = up("power"), av = Math.abs(b.v), sgn = b.rev ? -1 : 1; let F = 0; b.kw = 0;
  if (isD()) {
    // ディーゼル: data.json のトルクカーブと 7 速 AT。過給の遅れもある
    const MT = BT.mt, GR = MT || (BT.gr || CARD.gears), gr = b.rev ? (BT.taxi ? 3.4 : MT ? 5.6 : 3.8) : BT.cvt ? cvtR(av, b.thr) : GR[b.gear - 1], ratio = gr * CARD.final * (1 + 0.07 * TU.final), wr = av / WR * ratio * 9.549, ga = CARD.redline > 5000, stall = ga ? 1000 + 1500 * b.thr : 750 + 850 * b.thr;
    const rpm = b.shiftT > 0 && MT ? Math.max(CARD.idle, wr) : Math.max(CARD.idle, b.gear === 1 || b.rev ? Math.max(wr, lerp(CARD.idle, stall, clamp(1 - av / 5, 0, 1) * clamp(b.thr * 3, 0, 1))) : wr); if (b.blipT > 0) { b.blipT -= dt; b.rpm += (Math.min(CARD.redline * 0.95, b.blipR || b.rpm + CARD.redline * 0.3) - b.rpm) * clamp(dt * 16, 0, 1); } else if (!(b.stallT > 0)) b.rpm += (rpm - b.rpm) * clamp(dt * (MT ? 6 : 9), 0, 1);
    if (input.thr < 0.08) b.thLo = true; else if (b.thLo && input.thr > 0.18) { b.thLo = false; b.tapAt = run.t; }   // アクセルをポンとあおった時刻
    if (b.dnR) { if (b.brk > 0.06) b.dnB = true; if (b.blipT > 0 || b.thr > 0.45) b.dnOK = true; else if (b.tapAt > b.dnT) { b.dnOK = true; b.blipT = 0.18; b.blipR = wr * 1.05; } if (b.shiftT <= dt) downDone(); }
    if (b.stallT > 0) { b.stallT -= dt; b.rpm *= Math.exp(-dt * 5); }
    if (b.shiftT > 0) b.shiftT -= dt; else if (MT && !run.auto) {
      // マニュアル: 高いギアで発進するとエンスト、回転が低すぎるとガクガクする (クラッチは自動)
      if (!b.rev && b.gear >= 3 && av < 1.2 && b.thr > 0.25 && !(b.stallT > 0)) { b.stallT = 1.8; run.bad = true; say("エンスト。1〜2 速で発進", "bad"); fx("bump", 0.6, 0.6); b.pv += 0.12; }
      else if (!b.rev && b.gear >= 3 && wr < (ga ? 1050 : 620) && av > 1.2 && b.thr > 0.3) { b.pv += (Math.random() - 0.5) * 0.12; lose("comfort", 2, "回転が低すぎてガクガク。シフトダウン", 4); }
    } else if (!b.rev && !BT.cvt) { const RK = CARD.redline / (ga ? 3300 : 2700), up = (1250 + 950 * b.thr) * RK, dn = (ga ? 560 + 260 * b.thr : 780 + 350 * b.thr) * RK; if (wr > up && b.gear < GR.length) { b.gear++; b.shiftT = 0.45; MT ? mtSound() : fx("at_shift", 0.35, 0.8); } else if (wr < dn && b.gear > 1) { b.gear--; b.shiftT = 0.3; if (BT.tour) { b.blipT = 0.22; b.blipR = av / WR * GR[b.gear - 1] * CARD.final * 9.549 * 1.06; mtSound(); } } }
    if (CARD.turbo) { const sp = clamp((b.rpm - CARD.turbo.spool_start * 0.7) / 600, 0, 1) * b.thr; b.boost += (sp - b.boost) * clamp(dt / (sp > b.boost ? CARD.turbo.lag : 0.25), 0, 1); } else b.boost = 1;
    F = b.thr * lerp(tq(CARD.tq_na || CARD.torque, b.rpm), tq(CARD.torque, b.rpm), b.boost) * (BT.tqk || 1) * ratio * 0.88 / WR * (b.shiftT > 0 ? (MT ? 0 : 0.35) : 1); if (av > (BT.vmax || (BT.taxi ? 42 : 28.6)) || b.stallT > 0 || b.blipT > 0 || b.rpm > CARD.redline) F = 0;
    F = Math.min(F, (BT.fmax || 17500) * (0.35 + 0.65 * b.thr)) * (1 + 0.12 * UPP); b.kw = Math.max(0, F * av / 1000); const cut = b.thr < 0.03 && av > 4 && b.rpm > 1500; run.used += (cut ? BT.ax ? BT.ax / 3.72 * 0.5 : 0.1 : BT.cc ? 0.3 + (b.kw * (1 + (CARD.turbo ? 0.5 : 0.25) * b.thr ** 3) + BT.cc * 2.1 * b.rpm / 1000) / BT.ef : ((BT.hv && av < 0.5 ? 0 : b.kw + BT.dl * 1.3 * b.rpm / 1000) + BT.ax) / 3.72) / 3600 * dt;   // 軽油: 熱効率 38%、9.8 kWh/L。dl = 排気量、ax = 冷房や空気ブレーキなど。ガソリン車 (cc = 排気量 L) は、回すほど摩擦で、全開では濃い燃料で余分に使う
  } else {
    // モーター: 踏んだ瞬間から力が出る。変速なし。アクセルを戻すと回生
    F = Math.min(BT.f * 0.95, BT.kw * 1000 / Math.max(av, 1)) * Math.pow(b.thr, 1.15) * (1 + 0.12 * UPP) * (1 + 0.08 * TU.final); if (av > (BT.taxi ? 42 : 28.6) * (1 - 0.05 * TU.final)) F = 0; b.rpm = av / WR * BT.ratio * 9.549; b.kw = F * av / 1000;
    const kwh = (b.kw / BT.eff + BT.aux) / 3600 * dt; run.used += kwh / BT.kwhU;     // 水素 33.3 kWh/kg
  }
  let Fb = 7 * Math.pow(b.brk, 1.5) * (BT.empty + (BT.lo || 1500)) * (1 + 0.1 * TU.brk);                         // ブレーキの力は一定なので、お客さんが多いほど止まりにくい
  let eb = b.thr < 0.04 && av > 1.5 ? (isD() ? 0.28 : 0.5) * (1 + 0.35 * TU.regen) * clamp((av - 1.5) / 3, 0, 1) * BT.empty : 0;
  if (BT.hv && av > 1.5) { const q = Math.min(eb + Fb, BT.hv * 1000 / av); if (b.thr < 0.04) b.hv = Math.min(1500, (b.hv || 0) + q * av / 1000 * 0.65 * dt); else if (b.hv > 0 && b.kw > 0) { const e = Math.min(b.hv, b.kw * 0.6 * dt); b.hv -= e; run.used = Math.max(0, run.used - e / 3600 / 3.72); } }   // ハイブリッド: 止まるときにためた電気で、次の加速を助ける
  if (BT.regen && av > 1.5) { const r = Math.min(eb + Fb, BT.regen * 1000 / av); if (b.thr < 0.04) { const k = r * av / 1000; b.kw = -k; const e = k * 0.72 / 3600 * dt; run.regen += e; run.used = Math.max(0, run.used - (cfg.bus === "ev" ? e : e / BT.kwhU / BT.eff)); } }
  if (BT.tour) Fb *= 1.35; Fb = Math.min(Fb, m * 9.81 * (rain ? 0.45 : 0.72) * (BT.tour ? 1.4 : 1));
  const drag = 0.5 * 1.2 * (BT.cd || 5.2) * b.v * av + (av > 0.02 ? 0.008 * m * 9.81 * Math.sign(b.v) : 0), v0 = b.v;
  b.v += (F * sgn - drag) / (m * 1.05) * dt; const dv = (Fb + eb) / m * dt; b.v = Math.abs(b.v) <= dv ? (b.thr > 0.05 && Fb < 200 ? b.v : 0) : b.v - Math.sign(b.v) * dv;
  if (b.brk < 0.02 && b.thr < 0.02 && Math.abs(b.v) < 0.12) b.v = 0;             // 坂がないので、止まったらそのまま止まっている
  if (b.rev) b.v = clamp(b.v, -2.2, 3);
  const ax = (b.v - v0) / dt;
  if (v0 > 0.02 && b.v === 0 && !run.over) { if (b.fx < -2.6) lose("comfort", 1, "止まり際にカックン", 3); else if (b.fx > -1.5 && run.onb.length && ding("softC", 8)) comf(2, "なめらかな停車"); if (b.fx > -1.5 && run.at !== run.idx && Math.abs(run.s - (run.path.stops[run.idx] || { tgt: 1e9 }).tgt) < 2 && ding("soft", 8)) say("なめらかな停車", "good"); b.sway = b.fx; airFx(0.16); if (cfg.bus === "fc" && ding("purge", 12)) airFx(0.3, 1500); }
  // 曲がる (低速なので前輪の向きに素直に進む。速すぎると外へふくらむ)
  const st = wheel.angle / WMAX * steerMax(b.v); b.st += (st - b.st) * clamp(dt * (BT.tour ? 18 : 10), 0, 1); let yaw = b.v * Math.tan(b.st) / BL; const amax = latMax(); if (Math.abs(yaw * b.v) > amax) yaw = Math.sign(yaw) * amax / Math.max(av, 0.1);
  const ox = b.x, oz = b.z, oth = b.th; b.th += yaw * dt; b.x += Math.sin(b.th) * b.v * dt; b.z -= Math.cos(b.th) * b.v * dt; b.yaw = yaw; b.spin += b.v * dt / WR; run.dist += av * dt;
  // ぶつかる: 建物側・ほかの車
  if (SHU) shWall(b, dt);
  let hit = null, hv = 0; if (!SHU) for (const [f, x] of [[FR, -BW], [FR, BW], [RE, -BW], [RE, BW]]) { const [px, pz] = local(f, x); if (roadDist(px, pz) < -2.6) hit = "建物に接触"; }
  for (const c of cars) if (Math.abs(c.x - b.x) + Math.abs(c.z - b.z) < 24) { const s = Math.sin(c.th), h = -Math.cos(c.th); for (const o of [-1.4, 0, 1.4]) { const dx = c.x + s * o - b.x, dz = c.z + h * o - b.z, f = dx * Math.sin(b.th) - dz * Math.cos(b.th), r = dx * Math.cos(b.th) + dz * Math.sin(b.th); if (f > RE - 0.7 && f < FR + 0.7 && Math.abs(r) < BW + 0.78) { if (b.v > 0 && f > FR - 1.5 && Math.cos(c.th - b.th) > 0.8 && b.v - c.v < 2) { b.v = Math.min(b.v, c.v * 0.9); continue; }   // 割り込まれただけなら、合わせて減速する
    hit = "ほかの車と接触"; if (SHU && Math.cos(c.th - b.th) > 0) hv = Math.min(b.v, c.v) * 0.8; } } }
  if (hit && av > 0.01) { const back = -Math.sign(b.v) * 0.06; b.x = ox + Math.sin(oth) * back; b.z = oz - Math.cos(oth) * back; b.th = oth; if (av > 0.5) { lose("safe", 25, hit, 5); fx("bump", 0.9, 0.7); } b.v = hv; }
  // 縁石に乗り上げ
  if (!SHU) for (const w of [[BL, 0.15 - BW], [BL, BW - 0.15], [0, 0.15 - BW], [0, BW - 0.15]]) { const [px, pz] = local(w[0], w[1]), up = roadDist(px, pz) < -0.02, k = "c" + w; if (up !== !!b[k]) { b[k] = up; if (av > 0.4) { fx("bump", 0.6); b.hv += up ? 0.5 : -0.5; b.rv += (w[1] < 0 ? 1 : -1) * 0.12; if (up) lose("safe", 5 - TU.height, "縁石に乗り上げ", 3); } } }
  // 荷重移動と車体の揺れ: 重いほど大きく、ゆっくり
  b.ax = ax; b.ay = yaw * b.v; const kf = clamp(dt / 0.18, 0, 1); b.fx += (clamp(ax, -9, 9) - b.fx) * kf; b.fy += (b.ay - b.fy) * kf;
  const load = m / BT.empty, w0 = 6.6 / Math.sqrt(load) * (1 + 0.13 * TU.spring) * (BT.taxi ? 1.3 : 1), dz = 0.11 * TU.damp, lean = (1 - 0.16 * TU.spring) * (1 + 0.12 * TU.height) * (BT.tour ? 0.42 : BT.taxi ? 0.75 : 1), knee = b.knOn && run.open ? 1 : 0; b.kn += clamp(knee - b.kn, -dt * 0.7, dt * 0.55); const sp2 = (o, vk, tg, z) => { b[vk] += ((tg - b[o]) * w0 * w0 - 2 * (z + dz) * w0 * b[vk]) * dt; b[o] += b[vk] * dt; };
  sp2("roll", "rv", clamp(b.fy * 0.013 * load * lean, -0.09, 0.09), 0.32); sp2("pitch", "pv", clamp(b.fx * 0.0095 * load * lean, -0.06, 0.06), 0.3); sp2("heave", "hv", -(load - 1) * 0.09 * (1 - 0.15 * TU.spring) + 0.03 * TU.height, 0.35);
  if (av > 2 && Math.random() < dt * av * 0.06) { b.hv += (Math.random() - 0.5) * 0.12 * (1 - 0.15 * TU.spring); jolt(0.003 * (1 + 0.45 * TU.spring) * (1 - 0.2 * TU.damp + 0.05 * TU.damp * TU.damp) * (1 - 0.15 * TU.seat)); }    // 路面のわずかな凹凸
  // 4 輪の荷重 (kg): 空車の前後配分 + お客さんの位置 + 加減速・横 G
  let pf = 0; for (const p of run.onb) pf += clamp(-p.z / BL, -0.5, 1.3); const wf = BT.empty * 0.38 + pf * MPAX, wr = m - wf, dl = m * b.fx * 1.15 / BL / 9.81, dy = b.fy * 1.15 / 2.1 / 9.81;
  b.W = [(wf - dl) * (0.5 + dy), (wf - dl) * (0.5 - dy), (wr + dl) * (0.5 + dy), (wr + dl) * (0.5 - dy)];
  ride(dt, av);
}
function ride(dt, av) {   // 乗り心地と運転の採点
  const b = bus, stand = run.onb.filter(p => p.seat < 0 && !p.exit).length, k = (1 - 0.2 * up("susp")) * (1 - 0.08 * TU.seat) * (1 + Math.min(stand, 12) * 0.05), g = Math.hypot(b.fx, b.fy * 0.6), gl = 2.2 + (BT.tour ? 3.6 : 0) + 0.12 * TU.spring - 0.05 * TU.height;
  run.g = g; if (g > gl) jolt((g - gl) * dt * 0.8 * k);
  if (!run.onb.length || run.open) { run.cT = run.cg = run.cvT = run.cv = 0; run.st0 = av < 0.3; }
  else {
    run.cg = Math.max(run.cg, g); if (av > 3 && (run.cT += dt) > 10) { if (run.cg < 2) comf(1, "なめらかな走り"); run.cT = run.cg = 0; }
    if (av < 0.3) { run.st0 = true; run.stG = 0; } else if (run.st0) { run.stG = Math.max(run.stG || 0, b.fx); if (av > 5) { run.st0 = false; if (run.stG < 2.3 && ding("startC", 8)) comf(1, "なめらかな発進"); } }
    if (Math.abs(b.yaw || 0) > 0.1 && av > 2) { run.cvT += dt; run.cv = Math.max(run.cv, Math.abs(b.fy)); } else if (run.cvT) { if (BT.tour && run.cv > 5 && run.cv < 10) comf(2, "気持ちいいコーナー"); else if (run.cvT > 1.5 && run.cv < 3.5) comf(1, "ていねいなカーブ"); run.cvT = run.cv = 0; }
  }
  const T0 = BT.tour ? 2.2 : 1; if (b.fx < -4.3 * T0) lose("comfort", 3 * k, stand ? "急ブレーキ。立っている人がよろけた" : "急ブレーキ", 4); if (b.fx > 3.4 * T0) lose("comfort", 2 * k, "急発進", 6); if (Math.abs(b.fy) > 4.5 * T0) lose("comfort", 3 * k, "カーブが速すぎる", 4);
  if (run.moving && av > 0.5 && !run.open && Math.abs(b.fx) > 2.2) lose("comfort", 2, "着席前の急な発車", 6);
  const lm = limAt(b.x); if (av * 3.6 > lm + 4) { run.ov = (run.ov || 0) + dt; if (run.ov > 1) { run.ov = 0; lose("safe", 3, `速度超過 (制限 ${lm} km/h)`, 3); } } else run.ov = 0;
  // 経路の上の現在位置
  const p = run.path, s0 = run.s; let bd = 1e9, bs = s0; for (let d = -8; d <= 14; d += STEP) { const q = p.pts[pathAt(p, s0 + d)], e = (q[0] - b.x) ** 2 + (q[1] - b.z) ** 2; if (e < bd) { bd = e; bs = s0 + d; } }
  const i = pathAt(p, bs), th = p.th[i], u = (b.x - p.pts[i][0]) * Math.sin(th) - (b.z - p.pts[i][1]) * Math.cos(th); run.s = clamp(i * STEP + clamp(u, -1, 1), 0, p.len - 1); run.offR = Math.sqrt(bd);
  if (!run.free && run.offR > 14 && ding("off", 8)) say("経路から外れた。「復帰」で戻れる", "bad");
  const f0 = s0 + FR, f1 = run.s + FR;
  for (const q of p.gates) if (f0 < q && f1 >= q && run.offR < 6) { tone(1760, 0, 0.09, 0.15); tone(2350, 0.1, 0.16, 0.15); const t = run.free ? (BT.taxi ? 320 : BT.small ? 420 : 620) : 0; if (av * 3.6 > 36) lose("safe", 4, "料金所は 20 km/h 以下", 4); if (t && !run.demo) { run.toll = (run.toll || 0) + t; rec("cost", t); ST.yen = Math.max(0, ST.yen - t); say("高速料金 −" + yen(t), ""); } }
  for (const q of p.sigs) {
    if (f0 < q.s && f1 >= q.s && run.offR < 6) { const s = sig(q.i, q.j, q.axis); if (s === "r" || (s === "a" && q.turn !== 1)) lose("safe", 20, "信号無視", 2); }
    if (f0 < q.s + 4 && f1 >= q.s + 4 && q.turn && bus.ind !== q.turn && run.offR < 6) lose("safe", 4, "合図 (ウインカー) を忘れた", 2);
    if (f0 < q.s + 34 && f1 >= q.s + 34 && q.turn) bus.ind = 0;
  }
}
function recover() { if (!run || run.open) return; if (run.free) { const e = whereAmI(); if (e && run.offR > 5) { [run.a, run.b] = e; run.c = null; rebuild(); } } const st = run.path.stops[run.idx], s = clamp(run.s, 0, run.path.len - 20); cars = cars.filter(c => { const q = run.path.pts[pathAt(run.path, s)]; return Math.hypot(c.x - q[0], c.z - q[1]) > 20; }); placeBus(st && run.at !== run.idx && s > st.tgt + 1 ? st.tgt - 12 : s); run.s = s > (st ? st.tgt + 1 : 1e9) && run.at !== run.idx ? st.tgt - 12 : s; wheel.angle = 0; for (const k in bus) if (k[0] === "c") delete bus[k]; run.t += 10; run.safe = Math.max(0, run.safe - 3); say("経路に戻した (+10 秒)", ""); }
function step(dt) {
  simT += dt; run.t += dt; if (SHU) stepShuto(dt); else if (run.free) stepFree(dt); if (run.free) stepJam(dt); if (!run.demo && run.t > (run.svT || 5)) { run.svT = run.t + 5; settle(); } stepCars(dt); physics(dt); stepWalkers(dt); stepInside(dt); stepStops(dt);
  bus.door = clamp(bus.door + (run.open ? 1 : -1) * dt / 1.1, 0, 1);
  train.position.x += dt * 19; if (train.position.x > 1350) train.position.x = -900;
  { const t = simT % 60, u = clamp((t - 25) / 14, 0, 1), x = 1450 + AP + (t < 25 ? t * t * 0.32 : 200 + (t - 25) * 34); plane.position.set(x, u * u * 60 + Math.max(0, t - 39) * 9, 40); plane.rotation.z = smooth(u * 2) * 0.16; }
  if (run.auto) run.usedAuto = true; for (const t of toasts) t.t += dt; toasts = toasts.filter(t => t.t < 3.6);
}

// ---------- 音 ----------
const au = { ctx: null, eng: { on: [], off: [] }, fx: {}, lp: {} };
// マニュアルの変速。音は車のゲームの MT と同じ「スコッ、ガコッ」
function shift(d) {
  const b = bus, ng = b.gear + d; if (!BT.mt || b.rev || ng < 1 || ng > BT.mt.length || b.shiftT > 0) return; const wr = Math.abs(b.v) / WR * BT.mt[ng - 1] * CARD.final * (1 + 0.07 * TU.final) * 9.549;
  if (d < 0 && wr > CARD.redline + 150) return say("回転が上がりすぎるので、まだ下げられない", "");
  const r0 = Math.abs(b.v) / WR * BT.mt[b.gear - 1] * CARD.final * 9.549, bst = b.boost; b.gear = ng; b.shiftT = d < 0 ? 0.42 : BT.tour ? 0.25 : 0.5; mtSound();
  if (d > 0 && CARD.turbo && BT.tour && bst > 0.45) fx("blowoff", 0.3);
  if (d < 0 && Math.abs(b.v) > 2 && wr - r0 > CARD.redline * 0.06) { b.dnR = wr - r0; b.dnT = run.t; b.dnB = b.brk > 0.06; b.dnOK = b.blipAt !== undefined && run.t - b.blipAt < 0.9 || run.t - b.tapAt < 0.7; if (cfg.blip !== "man") { b.blipT = 0.24; b.blipR = wr * 1.05; b.dnOK = true; } }
}
// あおる (ブリッピング): クラッチを切ったままエンジンの回転だけを上げる
function blipNow() { const b = bus; if (!BT.mt || b.blipT > 0.05 || run.auto) return; const lo = BT.mt[Math.max(0, b.gear - 2)]; b.blipT = 0.3; b.blipAt = run.t; b.blipR = Math.max(b.rpm + CARD.redline * 0.12, Math.abs(b.v) / WR * (b.dnR ? BT.mt[b.gear - 1] : lo) * CARD.final * 9.549 * 1.05); }
function downDone() {   // シフトダウンの終わり: 回転が合ったか。ブレーキを踏みながらあおれたら、ヒール&トゥ
  const b = bus, big = b.dnR; b.dnR = 0; if (b.dnOK) { const ht = b.dnB, man = cfg.blip === "man"; if (man || ding("blipA", 6)) { say(ht ? "ヒール&トゥ" + (man ? " 成功" : "") : "ブリッピング" + (man ? " 成功" : ""), "good"); if (man) comf(ht ? 2 : 1, ht ? "ヒール&トゥ" : "ブリッピング"); } return; }
  b.pv -= 0.06; b.v -= Math.sign(b.v) * Math.min(0.9, big / CARD.redline * 2.4); lose("comfort", big > CARD.redline * 0.25 ? 2 : 1, "回転が合わずガクッ。あおって下げる", 3);
}
function mtSound() {
  if (!live()) return; const c = au.ctx, knock = (t0, vol, tones, nf, ndec) => { for (const [f, dec, a] of tones) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 0.85, t0 + dec * 3); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol * a, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dec * 4); o.connect(g); g.connect(au.master); o.start(t0); o.stop(t0 + dec * 4 + 0.02); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = au.nb; f.type = "bandpass"; f.frequency.value = nf; f.Q.value = 1.3; g.gain.setValueAtTime(vol * 0.9, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + ndec); s.connect(f); f.connect(g); g.connect(au.master); s.start(t0, Math.random(), ndec + 0.02); };
  const t = c.currentTime; knock(t, 0.4, [[1000, 0.006, 0.5]], 1900, 0.04); knock(t + 0.24, 0.8, [[150, 0.022, 1], [360, 0.014, 0.6]], 560, 0.06); knock(t + 0.245, 1.1, [[62, 0.035, 1]], 140, 0.04); setTimeout(() => airFx(0.08), 420);
}
let RPMS = [1000, 1500, 2000, 2500, 3000], engKey = "";
async function loadEng() {   // 車種に合わせてエンジン音を入れ替える
  if (!au.ctx || !isD()) return; const key = CARD.key; if (engKey === key) return; engKey = key; for (const k of ["on", "off"]) { for (const a of au.eng[k]) { try { a.s.stop(); } catch (e) {} } au.eng[k] = []; }
  RPMS = CARD.snd.filter(r => r <= CARD.redline + 400); await Promise.all(["on", "off"].map(async k => { const bs = await Promise.all(RPMS.map(r => au.load(`${key}_${k}_${r}`).catch(e => { console.warn(e); return null; }))); if (engKey !== key) return; bs.forEach((b, i) => { if (b) au.eng[k].push({ r: RPMS[i], ...au.loop(b, au.engG) }); }); }));
}
const FXN = ["blowoff", "at_shift", "bump", "road_noise", "brake", "brake_squeak", "whistle_1600", "whistle_2400"];
async function initAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; if (au.ctx) { au.ctx.resume(); return loadEng(); }
  const c = au.ctx = new AC(); c.resume(); const s0 = c.createBufferSource(); s0.buffer = c.createBuffer(1, 1, 22050); s0.connect(c.destination); s0.start(0);
  au.master = c.createGain(); au.master.gain.value = muted ? 0 : 0.85; const cp = c.createDynamicsCompressor(); au.master.connect(cp); cp.connect(c.destination);
  au.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = au.nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  au.cab = c.createBiquadFilter(); au.cab.type = "lowpass"; au.cab.frequency.value = 1800; au.engG = c.createGain(); au.engG.gain.value = 0.7; au.engG.connect(au.cab); au.cab.connect(au.master);
  const loop = (buf, out) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(out || au.master); s.start(0); return { s, g }; };
  // モーターとインバーターの音 (EV・燃料電池)、燃料電池の空気圧縮機
  const osc = (type, q) => { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; f.type = "bandpass"; f.Q.value = q; g.gain.value = 0; o.connect(f); f.connect(g); g.connect(au.master); o.start(); return { o, f, g }; };
  au.m1 = osc("sawtooth", 5); au.m2 = osc("triangle", 3); au.m3 = osc("sawtooth", 8);
  { const o = loop(au.nb), f = c.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 7; o.g.disconnect(); o.g.connect(f); f.connect(au.master); au.comp = { ...o, f }; }
  { const o = loop(au.nb), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; o.g.disconnect(); o.g.connect(f); f.connect(au.master); au.rain = o; }
  const load = async n => { const r = await fetch("snd/" + n + ".wav"); if (!r.ok) throw new Error(n); const ab = await r.arrayBuffer(); return new Promise((ok, ng) => c.decodeAudioData(ab, ok, ng)); };
  await Promise.all(FXN.map(async n => { try { const b = au.fx[n] = await load(n); if (n !== "at_shift" && n !== "bump") au.lp[n] = loop(b); } catch (e) { console.warn(e); } }));
  au.load = load; au.loop = loop; await loadEng();
}
const live = () => au.ctx && !muted && run && !run.demo && state === "run";
function fx(n, v, rate) { if (!live() || !au.fx[n]) return; const s = au.ctx.createBufferSource(), g = au.ctx.createGain(); s.buffer = au.fx[n]; s.playbackRate.value = rate || 1; g.gain.value = v; s.connect(g); g.connect(au.master); s.start(); }
function airFx(v, f0) { if (!live()) return; const c = au.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = au.nb; f.type = "highpass"; f.frequency.setValueAtTime(f0 || 2600, t); f.frequency.linearRampToValueAtTime(5200, t + 0.6); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35 + v); s.connect(f); f.connect(g); g.connect(au.master); s.start(t, Math.random()); s.stop(t + 1.4); }
function tone(fq, t0, len, v, type) { if (!live()) return; const c = au.ctx, t = c.currentTime + t0, o = c.createOscillator(), g = c.createGain(); o.type = type || "sine"; o.frequency.value = fq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g); g.connect(au.master); o.start(t); o.stop(t + len + 0.02); }
const blip = () => tone(2090, 0, 0.12, 0.12), bell = () => { tone(784, 0, 0.7, 0.22); tone(622, 0.32, 0.9, 0.22); };
const doorFx = o => { for (let k = 0; k < 3; k++) tone(o ? 880 : 1040, k * 0.22, 0.14, 0.1, "square"); if (!o) setTimeout(() => fx("bump", 0.3, 1.2), 1000); };
function announce(text) { if (!live() || !voice) return; tone(988, 0, 0.5, 0.1); tone(784, 0.25, 0.6, 0.1); try { const S = window.speechSynthesis; if (!S) return; const u = new SpeechSynthesisUtterance(text); u.lang = "ja-JP"; u.rate = 1.02; u.pitch = 1.15; u.volume = 0.9; const v = S.getVoices().find(q => q.lang && q.lang.replace("_", "-").startsWith("ja")); if (v) u.voice = v; setTimeout(() => S.speak(u), 650); } catch (e) {} }
let blinkP = false;
function updateAudio() {
  if (!au.ctx || !au.master) return; const t = au.ctx.currentTime, on = live(), S = (o, v, k) => o && o.g.gain.setTargetAtTime(on ? v : 0, t, k || 0.05), b = bus, av = Math.abs(b.v || 0), out = view === 1 || view === 3;
  au.cab.frequency.setTargetAtTime(out ? 5200 : 1500, t, 0.1); const D = isD(), rpm = Math.max(b.rpm || 550, 300), r2 = clamp(rpm, 1000, RPMS[RPMS.length - 1] - 1), i0 = Math.floor((r2 - 1000) / 500), fr = (r2 - 1000) / 500 - i0, ld = b.blipT > 0 ? 0.85 : clamp((b.thr || 0) * (b.shiftT > 0 ? 0.3 : 1), 0, 1);
  for (const k of ["on", "off"]) au.eng[k].forEach(a => { const i = RPMS.indexOf(a.r); let v = i === i0 ? 1 - fr : i === i0 + 1 ? fr : 0; v = Math.sqrt(v) * (k === "on" ? 0.22 + 0.78 * ld : 0.7 * (1 - ld) + 0.05) * (rpm < 800 ? 0.7 : 1); S(a, D && !(b.stallT > 0) ? v : 0, 0.04); a.s.playbackRate.setTargetAtTime(rpm / a.r, t, 0.02); });
  if (au.lp.whistle_1600) { S(au.lp.whistle_1600, D ? 0.05 * (b.boost || 0) : 0); au.lp.whistle_1600.s.playbackRate.setTargetAtTime(0.7 + 0.6 * (b.boost || 0), t, 0.1); }
  // モーター: 回転に比例する高い音。発進の低速はインバーターの一定の高さの音
  const M = D ? 0 : 1, rp = (b.rpm || 0) / 60, pw = clamp(Math.abs(b.kw || 0) / 120, 0, 1), f1 = clamp(rp * 24, 60, 5000), mv = clamp(av / 2, 0, 1);
  for (const [o, f, v] of [[au.m1, f1, 0.05 * (0.25 + pw) * mv], [au.m2, f1 / 2, 0.09 * (0.2 + pw) * mv], [au.m3, 780 + Math.min(av, 4) * 60, 0.035 * clamp(1 - Math.abs(av - 1.5) / 3, 0, 1) * (pw + (b.thr || 0)) * (av > 0.05 ? 1 : 0)]]) { o.o.frequency.setTargetAtTime(f, t, 0.03); o.f.frequency.setTargetAtTime(f * 1.3, t, 0.03); S(o, v * M * (out ? 1.4 : 1)); }
  const fc = cfg.bus === "fc"; run && (run.air = lerp(run.air || 0, fc ? 0.2 + pw : 0, 0.03)); au.comp.f.frequency.setTargetAtTime(700 + 1500 * (run && run.air || 0), t, 0.1); S(au.comp, fc ? 0.12 + 0.25 * (run && run.air || 0) : 0.0);
  S(au.lp.road_noise, 0.26 * clamp(av / 12, 0, 1.2)); S(au.lp.brake, 0.12 * (b.brk || 0) * clamp(av / 8, 0, 1)); S(au.lp.brake_squeak, b.brk > 0.15 && av > 0.3 && av < 2.2 ? 0.05 : 0); S(au.rain, cfg.rain === "1" ? 0.09 : 0);
  if (au.hornO) S(au.hornO, b.horn ? 0.16 : 0, 0.02); else { const o = au.ctx.createOscillator(), o2 = au.ctx.createOscillator(), f = au.ctx.createBiquadFilter(), g = au.ctx.createGain(); o.type = o2.type = "sawtooth"; o.frequency.value = 311; o2.frequency.value = 392; f.type = "lowpass"; f.frequency.value = 1700; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(au.master); o.start(); o2.start(); au.hornO = { g }; }
  const bl = b.ind && blink(); if (bl !== blinkP) { blinkP = bl; if (b.ind || bl) tone(bl ? 1500 : 1150, 0, 0.025, 0.12, "square"); }
  if (b.rev && on && Math.floor(run.t / 0.9) !== run.bp) { run.bp = Math.floor(run.t / 0.9); tone(1250, 0, 0.4, 0.1, "square"); }
}
const blink = () => (performance.now() / 1000 / 0.72) % 1 < 0.5;

// ---------- 見た目: 時間帯・天気 ----------
let sky, rainL, hillsM;
function applyLook() {
  const t = TOD[cfg.tod], wet = cfg.rain === "1", night = cfg.tod === "night", gfx = cfg.gfx === "1", hor = C(wet ? (night ? "#1c2230" : "#aab4bb") : t.hor).clone(), top = wet ? (night ? "#0b0f18" : "#7f8b94") : t.top;
  if (sky) { scene.remove(sky); sky.material.map.dispose(); sky.material.dispose(); }
  const tex = canvasTex(1024, 512, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h / 2); gr.addColorStop(0, top); gr.addColorStop(0.55, "#" + C(top).clone().lerp(hor, 0.45).getHexString()); gr.addColorStop(1, "#" + hor.getHexString()); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    if (night && !wet) for (let k = 0; k < 240; k++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.8})`; c.fillRect(Math.random() * w, Math.random() * h * 0.42, 1.2, 1.2); }
    if (!night) for (let k = 0; k < 26; k++) { const x = Math.random() * w, y = h * (0.2 + Math.random() * 0.24), s = 10 + Math.random() * 16; for (let q = 0; q < 14; q++) { const r = s * (0.5 + Math.random() * 0.6), px = x + (Math.random() - 0.5) * s * 6, py = y + (Math.random() - 0.5) * s * 0.7, rg = c.createRadialGradient(px, py, 0, px, py, r); rg.addColorStop(0, wet ? "rgba(150,160,168,.22)" : "rgba(255,255,255,.3)"); rg.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = rg; c.fillRect(px - r, py - r, r * 2, r * 2); } }
  });
  sky = new T3.Mesh(new T3.SphereGeometry(1100, 32, 16), new T3.MeshBasicMaterial({ map: tex, side: T3.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -1; scene.add(sky);
  scene.fog.color.copy(hor); scene.fog.near = wet ? 60 : 140; scene.fog.far = wet ? 420 : SHU ? 1150 : 760;
  sun.color.set(t.sun); sun.intensity = t.si * (wet ? 0.35 : 1); hemi.color.set(t.hs); hemi.groundColor.set(t.hg); hemi.intensity = t.hi * (wet ? 1.1 : 1);
  sun.castShadow = gfx && !night; renderer.shadowMap.enabled = gfx;
  for (const [m, k] of nightMats) m.emissiveIntensity = night ? k : cfg.tod === "pm" ? k * 0.35 : 0;
  const pools = city.getObjectByName("pools"), hills = city.getObjectByName("hills"); pools.visible = night; { const q = city.getObjectByName("pools2"); if (q) q.visible = night; } hills.material.color.set(night ? "#1b2436" : wet ? "#aab4bb" : cfg.tod === "pm" ? "#c9a7a0" : "#ffffff");
  carM.glass.material.emissive.set(0); const lit = night || wet || cfg.tod === "pm"; spot.intensity = night ? 420 : 0; for (const m of headM) m.color.set(lit ? "#fffdf0" : "#cfd8da"); carM.head.material.color.set(lit ? "#ffffff" : "#aab0b2");
  rainL.visible = wet; scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); resize();
}
function buildRain() { const p = new Float32Array(700 * 6), ge = new T3.BufferGeometry(); for (let k = 0; k < 700; k++) { const x = (Math.random() - 0.5) * 36, y = Math.random() * 14, z = (Math.random() - 0.5) * 36; p.set([x, y, z, x + 0.03, y + 0.55, z], k * 6); } ge.setAttribute("position", new T3.BufferAttribute(p, 3)); rainL = new T3.LineSegments(ge, new T3.LineBasicMaterial({ color: 0xc9d6de, transparent: true, opacity: 0.45, fog: false })); rainL.frustumCulled = false; scene.add(rainL); }
function moveRain(dt) { if (!rainL.visible) return; const a = rainL.geometry.attributes.position.array; for (let k = 0; k < a.length; k += 6) { a[k + 1] -= 15 * dt; a[k + 4] -= 15 * dt; if (a[k + 1] < 0) { a[k + 1] += 14; a[k + 4] += 14; } } rainL.geometry.attributes.position.needsUpdate = true; rainL.position.set(cam.getWorldPosition(new T3.Vector3()).x, 0, cam.getWorldPosition(new T3.Vector3()).z); }

// ---------- 描画 ----------
const VIEWS = ["運転席", "後方", "車内", "歩道側"]; let camT = 0, look = 0; const cp = new T3.Vector3(), ct = new T3.Vector3(), eye = new T3.Vector3(), aim = new T3.Vector3();
function updateCam(dt, snap) {
  const b = bus, s = Math.sin(b.th), c = Math.cos(b.th), port = W < H, v = state === "menu" ? 9 : view, k = snap ? 1 : clamp(dt * 5, 0, 1), P = (f, x, y, o) => o.set(b.x + s * f + c * x, y, b.z - c * f + s * x);
  if (updateCam.v !== v) { updateCam.v = v; snap = true; updateCam.q = -1; } camT += dt; cockpit.visible = true;
  if (v === 0 || v === 2) {
    if (cam.parent !== body) body.add(cam); cam.up.set(0, 1, 0); look += ((v === 0 ? wheel.angle / WMAX * 0.42 * clamp(1.4 - Math.abs(b.v) / 9, 0.2, 1) : 0) - look) * clamp(dt * 3, 0, 1);
    if (v === 0) { const E = BT.eye || [0.6, 2.08, 5.95]; cam.position.set(E[0], E[1], -E[2]); cam.rotation.set(port ? -0.2 : BT.taxi ? -0.07 : -0.17, 0.12 - look, 0, "YXZ"); cam.fov = port ? 84 : BT.taxi ? 66 : 60; } else { const E = BT.cab || [0.12, 2.12, -2.35]; cam.position.set(E[0], E[1], -E[2]); cam.rotation.set(-0.16, 0, 0, "YXZ"); cam.fov = port ? 82 : 62; }
  } else {
    if (cam.parent) { scene.attach(cam); cam.removeFromParent(); snap = true; } cam.rotation.order = "XYZ"; cam.fov = port ? 66 : 50;
    const z = BT.sc || 1; if (v === 1) { P(-13.5 * z, 0.4, 6.1 * (0.3 + 0.7 * z), eye); P(9, 0, 1.4, aim); } else if (v === 3) { P(-6.5 * z, -3.6 * (0.3 + 0.7 * z), 3.0 * (0.35 + 0.65 * z), eye); P(6 * z, -0.8, 0.9, aim); }
    else { const q = Math.floor(camT / 11) % 3, a = camT * 0.09; if (q === 0) { P(17 + Math.sin(a) * 2, 5.5, 2.4, eye); P(2, -1.2, 1.7, aim); } else if (q === 1) { P(-14, 3.5, 7.5, eye); P(10, 0, 1.5, aim); } else { P(8, 11, 4.4, eye); P(1.5, -1, 1.5, aim); } if (q !== camT.q) { snap = true; updateCam.q !== q && (updateCam.q = q, cp.copy(eye), ct.copy(aim)); } }
    const kk = snap && v !== 9 ? 1 : v === 9 ? clamp(dt * 4, 0, 1) : k; cp.lerp(eye, kk); ct.lerp(aim, v === 1 ? clamp(kk * 1.6, 0, 1) : kk); cam.position.copy(cp); cam.up.set(0, 1, 0); cam.lookAt(ct);
  }
  if (state === "menu" && !port) { const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight; cam.setViewOffset(w, h, -w * 0.2, 0, w, h); } else if (cam.view) cam.clearViewOffset();
  cam.updateProjectionMatrix();
}
// ---------- メーターの上のディスプレイ ----------
const nextGate = () => { for (const q of run.path.gates) if (q - run.s > -3 && q - run.s < 500) return q - run.s; return null; };
const signLim = () => { const d = nextGate(); return d !== null && d < 60 ? 20 : limAt(bus.x); };
function ahead() {   // この先の案内: 近いものを 1 つ
  const o = [], jd = jamAhead(), gt = nextGate(), f = run.s + FR, [sg, sd] = nextSig(run.path, f), st = run.path.stops[run.idx], L0 = limAt(bus.x); if (gt !== null) o.push([Math.max(gt, 0), "料金所 20 km/h", "#c79bff"]);
  if (sg && sd < 160) { const c = sig(sg.i, sg.j, sg.axis); o.push([Math.max(sd, 0), sg.turn > 0 ? "信号 右折" : sg.turn < 0 ? "信号 左折" : "信号", c === "g" || (c === "a" && sg.turn > 0) ? "#4fe39a" : c === "y" ? "#ffc52e" : "#ff6a5a"]); }
  if (st && run.at !== run.idx && st.tgt - run.s < 250 && st.tgt - run.s > -1) o.push([Math.max(st.tgt - run.s, 0), "停留所", "#ffc52e"]);
  if (jd !== null) o.push([jd, "渋滞", "#ff7a5c"]);
  if (SHU) { let k0 = 0, d0 = 0; for (let d = 20; d < 320; d += 10) { const i = pathAt(run.path, run.s + d), k = SC.k[run.path.sm[i] % SC.N]; if (Math.abs(k) > 1 / 260) { if (!d0) d0 = d; if (Math.abs(k) > Math.abs(k0)) k0 = k; } else if (d0) break; } if (d0) o.push([d0, `${k0 > 0 ? "右" : "左"}カーブ R${Math.round(1 / Math.abs(k0) / 10) * 10}`, "#ffc52e"]); }
  for (let d = 10; d < 450; d += 10) { const l = limAt(run.path.pts[pathAt(run.path, run.s + d)][0]); if (l !== L0) { o.push([d, `制限 ${l}`, "#fff"]); break; } }
  return o.sort((a, b) => a[0] - b[0])[0];
}
function panel(c, x, y, w, h) {   // 制限速度 | 乗り心地 | この先
  const b = bus, lim = signLim(), over = Math.abs(b.v) * 3.6 > lim + (lim === 20 ? 15 : 4), T = (t, px, py, sz, col, al, mw) => { c.fillStyle = col; c.font = `700 ${sz}px ${JP}`; c.textAlign = al || "left"; c.textBaseline = "middle"; c.fillText(t, px, py, mw); };
  const R = h * 0.4, cx = x + h * 0.55, cy = y + h / 2; if (over && Math.floor(simT * 4) % 2) { c.fillStyle = "rgba(216,50,42,.75)"; c.beginPath(); c.arc(cx, cy, R * 1.18, 0, 7); c.fill(); }
  c.fillStyle = "#fff"; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.strokeStyle = "#d8322a"; c.lineWidth = R * 0.24; c.beginPath(); c.arc(cx, cy, R * 0.86, 0, 7); c.stroke(); T(lim, cx, cy + R * 0.06, R * 0.95, "#1d4f91", "center");
  const x1 = x + h * 1.18, w1 = (w - h * 1.18) * 0.56, x2 = x1 + w1 + h * 0.08, w2 = x + w - x2 - h * 0.12, on = run.onb.length > 0, l = run.cLast, fresh = on && l && run.t - l.t < 4;
  T("乗り心地", x1, y + h * 0.2, h * 0.2, "#bfe0d2", "left", w1 * 0.6); T(on ? Math.round(run.comfort) : "–", x1, y + h * 0.53, h * 0.42, !on ? "#8fa39b" : run.comfort > 80 ? "#8ff0c4" : run.comfort > 50 ? "#ffc52e" : "#ff8a70");
  if (fresh) T((l.v > 0 ? "+" : "−") + Math.abs(l.v), x1 + h * 0.76, y + h * 0.53, h * 0.29, l.v > 0 ? "#8ff0c4" : "#ff8a70"); T(!on ? "お客さんなし" : fresh ? l.text : `区間 ${run.cSeg >= 0 ? "+" : "−"}${Math.abs(Math.round(run.cSeg))}`, x1, y + h * 0.84, h * 0.19, fresh ? (l.v > 0 ? "#8ff0c4" : "#ff8a70") : "#d5e8df", "left", w1);
  const a = ahead(); T("この先", x2, y + h * 0.2, h * 0.2, "#bfe0d2", "left", w2); if (a) { T(a[0] < 10 ? "まもなく" : Math.round(a[0] / 10) * 10 + " m", x2, y + h * 0.52, h * 0.32, "#fff", "left", w2); T(a[1], x2, y + h * 0.84, h * 0.2, a[2], "left", w2); } else T("直進", x2, y + h * 0.52, h * 0.32, "#d5e8df", "left", w2);
}
let dispC, dispT;
function addDisplay(x, y, z, w) {   // 運転席のメーターの上に置く画面
  if (!dispC) { dispC = document.createElement("canvas"); dispC.width = 640; dispC.height = 176; dispT = new T3.CanvasTexture(dispC); dispT.colorSpace = T3.SRGBColorSpace; }
  const h = w * 176 / 640, gr = new T3.Group(), bk = new T3.Mesh(new T3.BoxGeometry(w + 0.02, h + 0.02, 0.015), new T3.MeshLambertMaterial({ color: 0x15191b })), p = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ map: dispT })); p.position.z = 0.009; gr.add(bk, p); gr.position.set(x, y, z); gr.rotation.x = -0.25; cockpit.add(gr);
}
function drawDash() {
  { const c = dispC.getContext("2d"); c.fillStyle = "#081a15"; c.fillRect(0, 0, 640, 176); panel(c, 8, 8, 624, 160); dispT.needsUpdate = true; }
  const c = dashC.getContext("2d"), b = bus, D = isD(); c.fillStyle = "#0b0e10"; c.fillRect(0, 0, 512, 192);
  const dial = (x, v, max, lab, red, step) => { c.strokeStyle = "#5c666c"; c.lineWidth = 4; c.beginPath(); c.arc(x, 100, 82, 2.36, 7.07); c.stroke(); c.fillStyle = "#dfe6e8"; c.font = "bold 17px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; for (let q = 0; q <= max + 0.01; q += step) { const a = 2.36 + q / max * 4.71; c.strokeStyle = q >= red ? "#ff5040" : "#dfe6e8"; c.lineWidth = 3; c.beginPath(); c.moveTo(x + Math.cos(a) * 81, 100 + Math.sin(a) * 81); c.lineTo(x + Math.cos(a) * 70, 100 + Math.sin(a) * 70); c.stroke(); c.fillText(q, x + Math.cos(a) * 55, 100 + Math.sin(a) * 55); } c.font = "14px sans-serif"; c.fillText(lab, x, 146); const a = 2.36 + clamp(v / max, 0, 1.03) * 4.71; c.strokeStyle = "#ff6a2a"; c.lineWidth = 5; c.beginPath(); c.moveTo(x, 100); c.lineTo(x + Math.cos(a) * 68, 100 + Math.sin(a) * 68); c.stroke(); c.fillStyle = "#33393d"; c.beginPath(); c.arc(x, 100, 9, 0, 7); c.fill(); };
  dial(98, Math.abs(b.v) * 3.6, BT.tour ? 240 : 120, "km/h", 999, BT.tour ? 40 : 20); if (D) dial(414, b.rpm / 100, CARD.redline > 7600 ? 90 : CARD.redline > 5000 ? 80 : BT.card ? 45 : 30, "x100 rpm", Math.floor(CARD.redline / 100), CARD.redline > 5000 ? 10 : 5); else dial(414, Math.max(0, b.kw), BT.taxi ? 100 : 250, "kW", 999, BT.taxi ? 20 : 50);
  const lamp = (x, y, on, col, t) => { c.fillStyle = on ? col : "#23292c"; c.font = "bold 20px " + JP; c.textAlign = "center"; c.fillText(t, x, y); }; lamp(210, 34, b.ind < 0 && blink(), "#3dff6a", "◀"); lamp(302, 34, b.ind > 0 && blink(), "#3dff6a", "▶"); lamp(256, 72, run.open, "#ff5040", "ドア開"); lamp(256, 104, b.brk > 0.05, "#ff5040", "ブレーキ"); lamp(256, 136, b.kn > 0.05, "#ffc21a", "ニーリング"); c.fillStyle = "#e8f0f2"; c.font = "bold 24px sans-serif"; c.fillText(b.rev ? "R" : D ? (BT.cvt ? "D" : (BT.mt ? "" : "D") + b.gear) : b.kw < -1 ? "回生" : "D", 256, 170); c.fillStyle = "#8d989c"; c.font = "15px sans-serif"; c.fillText((odo() + run.dist / 1000 - (run.kmS || 0)).toFixed(1) + " km", 98, 176); dashT.needsUpdate = true;
}
let fr = 0;
function render(dt) {
  const b = bus; fr++;
  busG.position.set(b.x, 0, b.z); busG.rotation.y = -b.th; body.position.y = b.heave - 0.045 * b.kn; body.rotation.set(b.pitch, 0, b.roll + 0.048 * b.kn);
  for (const w of wheels) { w.rotation.y = w.userData.front ? -b.st : 0; w.userData.sp.rotation.x = -b.spin; }
  for (const l of leaves) { const u = l.userData, o = smooth(b.door); if (u.k === 0) { l.rotation.y = (u.s ? -1 : 1) * o * 1.35; l.position.z = u.z + (u.s ? -1 : 1) * u.w * 0.42 * o; l.position.x = -BW + 0.02 + 0.22 * o; } else { l.position.z = u.z + (u.s ? -1 : 1) * u.w * 0.98 * o; l.position.x = -BW + 0.02 - 0.05 * Math.min(1, o * 6); } }
  swheel.rotation.z = -wheel.angle * Math.PI / 180 * 1.6; const bl = blink(), hz = run.open && !run.demo && false; for (const m of indL) m.color.set((b.ind < 0 || hz) && bl ? "#ffb020" : "#7a4a10"); for (const m of indR) m.color.set((b.ind > 0 || hz) && bl ? "#ffb020" : "#7a4a10"); for (const m of brakeM) m.color.set(b.brk > 0.04 ? "#ff2414" : "#5a1010"); for (const m of revM) m.color.set(b.rev ? "#ffffff" : "#99a0a0");
  const wp = cfg.rain === "1" ? 0.5 - 0.5 * Math.cos(run.t * 3.4) : 0; wipers.forEach(w => w.rotation.z = 1.45 - wp * 1.75);
  const st = run.path.stops[run.idx]; if (st) { boxMesh.position.set(st.x, 0, st.z); boxMesh.rotation.y = -st.th - 0; boxMesh.visible = !run.demo && run.at !== run.idx; boxMesh.scale.set(1, 1, 1); }
  { const p0 = BT.taxi && run.onb.length ? run.onb[0] : null, q = p0 ? destStop(p0) : st; if (!beacon) { beacon = new T3.Mesh(new T3.CylinderGeometry(0.7, 0.7, 40, 16, 1, true), new T3.MeshBasicMaterial({ color: 0xffc52e, transparent: true, opacity: 0.42, depthWrite: false, side: T3.DoubleSide, fog: false })); scene.add(beacon); } beacon.visible = !run.demo && !!q && !run.open; if (q) { beacon.position.set(q.x + q.l[0] * 1.2, 20, q.z + q.l[1] * 1.2); beacon.material.color.set(p0 ? "#ff5a3c" : "#ffc52e"); } }
  updateSignals(); drawCars(); drawPeople(); moveRain(dt);
  const d = TOD[cfg.tod].dir, l = Math.hypot(...d), sx = Math.round(b.x / 2) * 2, sz = Math.round(b.z / 2) * 2, ff = view === 0 && state === "run" ? 18 : 5; sun.target.position.set(sx + Math.sin(b.th) * ff, 0, sz - Math.cos(b.th) * ff); sun.position.set(sun.target.position.x + d[0] / l * 110, d[1] / l * 110, sun.target.position.z + d[2] / l * 110);
  updateCam(dt); sky.position.set(b.x, -20, b.z); hillsM.position.set(b.x - 390, 0, b.z - 380); const cock = state !== "menu" && view === 0;
  if (cock && fr % 5 === 1) drawDash();
  if (cock) { const m = mirrors[fr % 2]; if (cfg.gfx === "1" || fr % 4 < 2) { for (const q of mirrors) q.h.visible = false; const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(m.rt); renderer.render(scene, m.mc); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = sh; for (const q of mirrors) q.h.visible = true; } }
  if (!cam.parent) cam.updateMatrixWorld(); renderer.render(scene, cam);
}

// ---------- HUD (元のゲームと同じ、ガラス風のボタン・縦バーのペダル・回すハンドル) ----------
const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
function glass(x, y, w, h, r, on) { rr(x, y, w, h, r); g.fillStyle = on || "rgba(10,28,23,.62)"; g.fill(); g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = Math.max(1, DPR); g.stroke(); }
function txt(s, x, y, sz, col, al, wt, mw) { g.font = `${wt || 700} ${sz}px ${JP}`; g.fillStyle = col || "#fff"; g.textAlign = al || "center"; g.textBaseline = "middle"; mw ? g.fillText(s, x, y, mw) : g.fillText(s, x, y); }
function layout() {
  const w = W - SA.l - SA.r, h = H - SA.t - SA.b, port = h > w, u = port ? w / 54 : Math.min(w, h * 2) / 100, R = port ? u * 11 : Math.min(h * 0.22, u * 11), L = { u, port }, bh = u * 5.6;
  const add = (k, x, y, ww, hh) => L[k] = { x: SA.l + x, y: SA.t + y, w: ww, h: hh };
  const bw = port ? (w - u * 4) / 5 : u * 8.6; ["menu", "view", "auto", "rec", "horn"].forEach((k, i) => add(k, i * (bw + u), 0, bw, bh));
  L.wheel = { x: SA.l + R * 1.12, y: SA.t + h - R * 1.1, r: R };
  const iy = h - R * 2.2 - u * 7.5; add("il", 0, iy, u * 9.5, u * 6.5); add("ir", u * 11, iy, u * 9.5, u * 6.5);
  const ph = port ? h * 0.24 : h * 0.5, py = h - ph; add("acc", w - u * 8, py, u * 8, ph); add("brk", w - u * 17.5, py, u * 8, ph);
  const dx = w - u * 30; add("door", dx, h - u * 11, u * 11, u * 11); if (!BT.small) add("kneel", dx, h - u * 18, u * 11, u * 6); add("gear", dx, h - u * 25, u * 11, u * 6);
  if (BT.mt) { if (port) { add("dn", w - u * 17.5, py - u * 8.5, u * 8, u * 7); add("up", w - u * 8, py - u * 8.5, u * 8, u * 7); } else { add("up", dx - u * 11.5, h - u * 25, u * 10.5, u * 12); add("dn", dx - u * 11.5, h - u * 12, u * 10.5, u * 12); } }
  if (BT.mt && BT.small && cfg.blip === "man") add("blip", dx, h - u * (port ? 32.5 : 18), u * 11, u * 6);
  if (port) { add("next", 0, u * 7, w - u * 16, u * 17); add("map", w - u * 15, u * 7, u * 15, u * 17); add("disp", 0, u * 25, w, u * 8.5); add("load", 0, u * 34.5, u * 25, u * 11.5); add("spd", u * 26.5, u * 34.5, w - u * 26.5, u * 11.5); }
  else { const nx = u * 49; add("next", nx, 0, w - nx - u * 17, u * 14.5); add("map", w - u * 16, 0, u * 16, u * 14.5); add("load", 0, u * 7, u * 24, u * 11.5); add("spd", u * 25, h - u * 9.5, Math.min(u * 25, dx - u * (BT.mt ? 37.5 : 26)), u * 9.5); add("disp", u * 25, h - u * 17.5, Math.min(u * 25, dx - u * (BT.mt ? 37.5 : 26)), u * 7.2); }
  return L;
}
const inR = (p, r, m) => p.x >= r.x - (m || 0) && p.x <= r.x + r.w + (m || 0) && p.y >= r.y - (m || 0) && p.y <= r.y + r.h + (m || 0);
let HWP = null;   // 高速道路の線 (地図用)
const hwp = () => HWP || (HWP = buildPath([[3, 1], [4, 1], [4, 2], [3, 2]], false).pts.filter((_, k) => k % 16 === 0));
function hud() {
  g.clearRect(0, 0, W, H); if (state !== "run" && state !== "pause" || !run || run.demo) return; const L = layout(), u = L.u, b = bus, st = run.path.stops[run.idx], easy = cfg.mode === "easy" || run.auto, Y = "#ffc52e";
  if (view !== 0 && view !== 2) {}
  const btn = (k, t, on, sz) => { const r = L[k]; glass(r.x, r.y, r.w, r.h, u * 1.3, on ? (typeof on === "string" ? on : "rgba(255,197,46,.92)") : null); txt(t, r.x + r.w / 2, r.y + r.h / 2, u * (sz || 2.1), on === true ? "#1c1600" : "#fff", "center", 700, r.w - u); };
  btn("menu", "停止"); btn("view", VIEWS[view]); btn("auto", "自動運転", run.auto); btn("rec", "復帰"); btn("horn", "警笛", b.horn);
  // 次の停留所
  { const r = L.next, p = L.port, x = r.x + u * 1.6, d = st.tgt - run.s, last = isLast(); glass(r.x, r.y, r.w, r.h, u * 1.6); const here = run.at === run.idx;
    txt(here ? (last ? "終点" : "停車中") : last ? "次は終点" : "次は", x, r.y + u * 2.3, u * 2, "#bfe0d2", "left", 600); txt(st.name, x, r.y + u * 5.6, u * 3.6, "#fff", "left", 800, r.w - u * 3);
    if (BT.taxi && run.onb.length) { const p0 = run.onb[0], q = destStop(p0); g.save(); rr(r.x, r.y, r.w, r.h, u * 1.6); g.clip(); g.fillStyle = "#0d211b"; g.fillRect(r.x, r.y, r.w, u * 7.8); g.restore(); txt(p0.tour ? `ツアー ${p0.leg}/${p0.legs} 行き先` : SHU && BT.tour ? CO.name + " 行き先" : "賃走 行き先", x, r.y + u * 2.3, u * 2, Y, "left", 700); txt(p0.to, x, r.y + u * 5.6, u * 3.6, "#fff", "left", 800, r.w - u * 3); const e = q ? q.tgt - run.s : null; txt(e === null ? "地図の赤い印へ" : e < -0.5 ? `${Math.round(-e)} m 行き過ぎ` : e < 30 ? `あと ${Math.max(e, 0).toFixed(1)} m` : `あと ${Math.round(e / 10) * 10} m`, x, r.y + u * 9.6, u * 2.4, "#fff", "left"); txt((BT.tour ? "料金 " : "メーター ") + yen(meter(p0)), r.x + r.w - u * 1.4, r.y + u * 9.6, u * 2, Y, "right", 700); txt("売上 " + yen(run.fare), x, r.y + u * (p ? 13.4 : 12.4), u * 2.1, "#8ff0c4", "left", 700); txt("所持金 " + yen(ST.yen), r.x + r.w - u * 1.4, r.y + u * (p ? 13.4 : 12.4), u * 1.8, "#d5e8df", "right", 600); }
    else if (run.free) { const n = run.onb.filter(offHere).length; txt(here ? (run.done ? "ドアを閉めて発車" : "乗り降り中") : d < -0.5 ? `${Math.round(-d)} m 行き過ぎ` : d < 30 ? `あと ${Math.max(d, 0).toFixed(1)} m` : `あと ${Math.round(d / 10) * 10} m`, x, r.y + u * 9.6, u * 2.4, d < 30 || here ? Y : "#fff", "left"); txt(`降りる ${n}人  待つ ${st.wait.length}人`, r.x + r.w - u * 1.4, r.y + u * 9.6, u * 1.85, n ? "#ff9c86" : "#d5e8df", "right", 700); txt("売上 " + yen(run.fare), x, r.y + u * (p ? 13.4 : 12.4), u * 2.1, "#8ff0c4", "left", 700); txt("所持金 " + yen(ST.yen), r.x + r.w - u * 1.4, r.y + u * (p ? 13.4 : 12.4), u * 1.8, "#d5e8df", "right", 600); }
    else { const dt = clock() - st.sched, lt = dt > 0 ? `+${Math.floor(dt / 60)}:${String(Math.floor(dt % 60)).padStart(2, "0")}` : `−${Math.floor(-dt / 60)}:${String(Math.floor(-dt % 60)).padStart(2, "0")}`;
    const y2 = r.y + u * 9.6, y3 = r.y + u * (p ? 13 : 12.4); txt(here ? "発車 " + hms(st.sched, true) : d < -0.5 ? `${Math.round(-d)} m 行き過ぎ` : d < 30 ? `あと ${Math.max(d, 0).toFixed(1)} m` : `あと ${Math.round(d / 10) * 10} m`, x, y2, u * 2.7, d < 30 || here ? Y : "#fff", "left", 700);
    txt("時刻表 " + hms(st.sched, true) + "  現在 " + hms(clock(), true), x, y3, u * 1.75, "#d5e8df", "left", 500, r.w - u * 11); txt(lt, r.x + r.w - u * 1.4, y3, u * 2.1, dt > 60 ? "#ff8a70" : dt > 0 ? Y : "#8ff0c4", "right", 700);
    if (run.req) { rr(r.x + r.w - u * 13, r.y + u * 8, u * 11.7, u * 3.1, u * 0.6); g.fillStyle = "#d8322a"; g.fill(); txt("次 止まります", r.x + r.w - u * 7.15, r.y + u * 9.6, u * 1.7, "#fff"); } } }
  if (SHU && run.onb.length) { const r = L.next, h = run.hype || 0, c = h > 0.8 ? "#ff7a5c" : h > 0.45 ? Y : "#8ff0c4", w = u * 10, bx = r.x + r.w - u * 1.4 - w; txt("テンション " + Math.round(h * 100), bx + w, r.y + u * 2.3, u * 1.9, c, "right", 700); g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(bx, r.y + u * 3.8, w, u); g.fillStyle = c; g.fillRect(bx, r.y + u * 3.8, w * h, u); }
  // 曲がる案内
  { const [sg, d] = nextSig(run.path, run.s + FR); if (sg && sg.turn && d < 130) { const r = L.next, x = L.port ? L.map.x : r.x, w = u * 16, y = (L.port ? L.load.y + L.load.h : r.y + r.h) + u; glass(x, y, w, u * 5, u, "rgba(31,99,181,.88)"); txt((sg.turn > 0 ? "▶ 右折 " : "◀ 左折 ") + (d > 5 ? Math.round(d / 5) * 5 + " m" : ""), x + w / 2, y + u * 2.5, u * 2.3); } }
  // 地図: 進む向きが上
  { const r = L.map; glass(r.x, r.y, r.w, r.h, u * 1.6); g.save(); rr(r.x, r.y, r.w, r.h, u * 1.6); g.clip(); const cx = r.x + r.w / 2, cy = r.y + r.h * 0.62, k = r.w / (SHU ? 620 : 330), s = Math.sin(-b.th), c = Math.cos(-b.th), T = (x, z) => { const dx = (x - b.x) * k, dz = (z - b.z) * k; return [cx + dx * c - dz * s, cy + dx * s + dz * c]; };
    if (SHU) { g.lineCap = "round"; g.strokeStyle = "#2fae6c"; g.lineWidth = u * 1.7; g.beginPath(); const i0 = run.path.sm[pathAt(run.path, run.s)]; for (let q = -400; q < 900; q += 12) g.lineTo(...T(...scP(i0 + q, 0))); g.stroke(); } else
    { g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = u * 0.9; g.beginPath(); for (const i of [1, 2]) { g.moveTo(...T(X[i], Z[0])); g.lineTo(...T(X[i], Z[JM])); } for (let j = 1; j < JM; j++) { g.moveTo(...T(X[0], Z[j])); g.lineTo(...T(X[3], Z[j])); } g.stroke(); { const w0 = g.lineWidth; g.lineWidth = w0 * 1.7; g.beginPath(); for (const i of [1, 2]) { g.moveTo(...T(X[i], Z[0])); g.lineTo(...T(X[i], Z[JM])); } for (const j of WZ) { g.moveTo(...T(X[0], Z[j])); g.lineTo(...T(X[3], Z[j])); } g.stroke(); g.lineWidth = w0; } { const c0 = g.strokeStyle, w0 = g.lineWidth; g.strokeStyle = "#2fae6c"; g.lineWidth = w0 * 1.8; g.beginPath(); g.moveTo(...T(X[3], Z[1])); for (const q of hwp()) g.lineTo(...T(...q)); g.stroke(); g.strokeStyle = c0; g.lineWidth = w0; g.beginPath(); } }
    const line = (a, e, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let q = Math.max(0, a); q < Math.min(e, run.path.len); q += 8) g.lineTo(...T(...run.path.pts[pathAt(run.path, q)])); g.stroke(); }; line(run.s - 200, run.s, "rgba(255,255,255,.35)", u * 0.8); line(run.s, run.s + (SHU ? 800 : 420), Y, u * 0.9);
    if (run.free && !SHU) for (const f of FS) { const n = run.onb.filter(p => p.to === f.name).length; if (!n) continue; const [x, y] = T(f.x, f.z); g.fillStyle = "#ff8a70"; g.beginPath(); g.arc(x, y, u * 0.95, 0, 7); g.fill(); }
    run.path.stops.forEach((q, i) => { const [x, y] = T(q.x, q.z); g.fillStyle = i === run.idx ? "#d8322a" : i > run.idx ? "#fff" : "#789"; g.beginPath(); g.arc(x, y, u * (i === run.idx ? 1 : 0.7), 0, 7); g.fill(); });
    g.fillStyle = "#fff"; g.strokeStyle = "#0f2a22"; g.lineWidth = u * 0.3; g.beginPath(); g.moveTo(cx, cy - u * 1.6); g.lineTo(cx + u * 1.1, cy + u * 1.2); g.lineTo(cx - u * 1.1, cy + u * 1.2); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  // 乗客と荷重: 4 輪それぞれにかかる重さ、揺れ (玉が輪の外に出ると乗り心地が下がる)
  { const r = L.load, seat = run.onb.filter(p => p.seat >= 0).length, n = run.onb.length; glass(r.x, r.y, r.w, r.h, u * 1.4); txt(`乗客 ${n}人`, r.x + u * 1.3, r.y + u * 2.2, u * 2.2, "#fff", "left"); txt(`立席 ${n - seat}`, r.x + u * 1.3, r.y + u * 4.9, u * 1.75, n > seat ? Y : "#d5e8df", "left", 600); txt((mass() / 1000).toFixed(1) + " t", r.x + u * 1.3, r.y + u * 7.3, u * 1.75, "#d5e8df", "left", 600);
    txt(n ? "乗り心地 " + Math.round(run.comfort) : "乗り心地 –", r.x + u * 1.3, r.y + u * 9.8, u * 1.75, run.comfort > 80 ? "#8ff0c4" : run.comfort > 55 ? Y : "#ff8a70", "left", 600);
    const bx = r.x + u * 13.4, by = r.y + u * 1.2; (b.W || [1, 1, 1, 1]).forEach((w, i) => { const x = bx + (i % 2 ? u * 1.7 : 0), y = by + (i > 1 ? u * 5 : 0), f = clamp(w / (BT.empty * 0.5), 0.05, 1); g.fillStyle = "rgba(255,255,255,.16)"; g.fillRect(x, y, u * 1.2, u * 4.2); g.fillStyle = f > 0.85 ? "#ff8a70" : "#59c9ff"; g.fillRect(x, y + u * 4.2 * (1 - f), u * 1.2, u * 4.2 * f); });
    const cx = r.x + r.w - u * 3.7, cy = r.y + r.h / 2, R = u * 3; g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = DPR; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.strokeStyle = "#8ff0c4"; g.beginPath(); g.arc(cx, cy, R * 0.5, 0, 7); g.stroke(); const m = Math.min(1, 3 / Math.max(run.g || 0, 0.01)), gx = -b.fy / 3 * m * R, gy = b.fx / 3 * m * R; g.fillStyle = (run.g || 0) > 2.2 ? "#ff5a40" : "#8ff0c4"; g.beginPath(); g.arc(cx + gx, cy + gy, u * 0.75, 0, 7); g.fill(); }
  // 速度
  { const r = L.spd, k = Math.abs(b.v) * 3.6; glass(r.x, r.y, r.w, r.h, u * 1.6); if (view !== 0 || L.port) { const q = L.disp; glass(q.x, q.y, q.w, q.h, u * 1.4, "rgba(8,26,21,.9)"); panel(g, q.x, q.y, q.w, q.h); } txt(Math.round(k), r.x + u * 7.4, r.y + r.h * 0.52, k >= 99.5 ? u * 4.1 : u * 6, k > signLim() + 3 ? "#ff8a70" : "#fff", "right", 800); 
    txt("km/h", r.x + u * 8, r.y + r.h * 0.76, u * 1.7, "#d5e8df", "left", 600);
    const x = r.x + u * 14, w = r.w - u * 15.4, D = isD(); if (w > u * 5) { txt(b.rev ? "後退" : D ? (BT.cvt ? "CVT" : (BT.mt ? "MT " : "D ") + b.gear + "速") : b.kw < -1 ? "回生充電" : "モーター", x, r.y + r.h * 0.26, u * 1.9, !D && b.kw < -1 ? "#8ff0c4" : "#fff", "left", 700, w); g.fillStyle = "rgba(255,255,255,.16)"; g.fillRect(x, r.y + r.h * 0.44, w, u * 1.1); if (D) { g.fillStyle = b.rpm > CARD.redline * 0.85 ? "#ff8a70" : "#59c9ff"; g.fillRect(x, r.y + r.h * 0.44, w * clamp(b.rpm / CARD.redline, 0, 1), u * 1.1); } else { const z = x + w * 0.35; g.fillStyle = b.kw < 0 ? "#8ff0c4" : "#59c9ff"; const l = b.kw < 0 ? w * 0.35 * clamp(b.kw / 160, -1, 0) : w * 0.65 * clamp(b.kw / 250, 0, 1); g.fillRect(z, r.y + r.h * 0.44, l, u * 1.1); g.fillStyle = "#fff"; g.fillRect(z, r.y + r.h * 0.4, DPR, u * 1.8); }
      txt((run.dist > 300 && run.used > 0.01 ? "" : cfg.bus === "ev" ? "電力 " : cfg.bus === "fc" ? "水素 " : BT.taxi ? "ガソリン " : "軽油 ") + run.used.toFixed(BT.dec) + " " + BT.unit + (run.dist > 300 && run.used > 0.01 ? "  " + (run.dist / 1000 / run.used).toFixed(1) + " km/" + BT.unit : ""), x, r.y + r.h * 0.7, u * 1.6, "#d5e8df", "left", 500, w); txt(`${(run.dist / 1000).toFixed(1)} km  総 ${(odo() + run.dist / 1000 - (run.kmS || 0)).toFixed(1)}`, x, r.y + r.h * 0.89, u * 1.45, "#d5e8df", "left", 500, w); } }
  if (BT.mt) { const hot = !run.auto && !b.rev, bl = blink(); btn("up", "シフト ▲", hot && b.rpm > CARD.redline * 0.76 && b.gear < BT.mt.length && bl, 2); if (L.blip) btn("blip", "あおる", b.blipT > 0, 2); btn("dn", "シフト ▼", hot && b.gear > 1 && (b.rpm < (BT.tour ? 1300 : 800) || (Math.abs(b.v) < 0.3 && b.gear > 2)) && bl, 2); }
  // ハンドル
  { const w = L.wheel; g.save(); g.globalAlpha = easy ? 0.4 : 1; g.translate(w.x, w.y); g.rotate(wheel.angle * Math.PI / 180); g.lineWidth = w.r * 0.17; g.strokeStyle = "rgba(16,22,24,.88)"; g.beginPath(); g.arc(0, 0, w.r * 0.9, 0, 7); g.stroke(); g.lineWidth = DPR * 1.5; g.strokeStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.arc(0, 0, w.r * 0.985, 0, 7); g.stroke(); g.lineWidth = w.r * 0.13; g.strokeStyle = "rgba(16,22,24,.88)"; g.beginPath(); g.moveTo(-w.r * 0.85, 0); g.lineTo(w.r * 0.85, 0); g.moveTo(0, 0); g.lineTo(0, w.r * 0.85); g.stroke(); g.fillStyle = "#1c2528"; g.beginPath(); g.arc(0, 0, w.r * 0.27, 0, 7); g.fill(); g.fillStyle = Y; g.fillRect(-w.r * 0.05, -w.r * 0.985, w.r * 0.1, w.r * 0.17); g.restore(); if (easy) txt("自動", w.x, w.y, u * 2.2, "#fff"); }
  btn("il", "◀", b.ind < 0 && blink() ? "rgba(255,160,20,.95)" : null, 3); btn("ir", "▶", b.ind > 0 && blink() ? "rgba(255,160,20,.95)" : null, 3);
  const early = run.done && clock() < st.sched - 2, dn = run.open ? (run.done && !early ? "rgba(216,50,42,.95)" : "rgba(160,60,50,.85)") : Math.abs(b.v) < 0.1 && run.at !== run.idx && Math.abs(run.s - st.tgt) < 7 ? "rgba(28,150,95,.95)" : null;
  { const r = L.door; glass(r.x, r.y, r.w, r.h, u * 1.6, dn); txt("ドア", r.x + r.w / 2, r.y + r.h * 0.38, u * 2.9); txt(run.open ? "閉める" : "開ける", r.x + r.w / 2, r.y + r.h * 0.7, u * 2, "#fff", "center", 600); }
  if (L.kneel) btn("kneel", "ニーリング", b.knOn, 1.7); btn("gear", b.rev ? "R 後退" : "D 前進", b.rev ? "rgba(216,50,42,.9)" : null, 2);
  for (const [k, v, col, t] of [["acc", input.thr, "#35c98a", "アクセル"], ["brk", input.brk, "#ff6a4a", "ブレーキ"]]) { const r = L[k], h = r.h * v; g.save(); g.globalAlpha = run.auto ? 0.5 : 1; glass(r.x, r.y, r.w, r.h, u * 1.6); g.save(); rr(r.x, r.y, r.w, r.h, u * 1.6); g.clip(); g.fillStyle = col; g.fillRect(r.x, r.y + r.h - h, r.w, h); g.restore(); txt(t, r.x + r.w / 2, r.y + r.h - u * 2, u * 1.65, "#fff"); g.restore(); }
  if (run.big) return bigMap(L);
  // お知らせ
  const cx = L.port ? W / 2 : SA.l + u * 45.5, y0 = L.port ? SA.t + u * 52.5 : SA.t + u * 21; toasts.slice().reverse().forEach((t, i) => { g.globalAlpha = clamp(Math.min(t.t * 6, (3.6 - t.t) * 2), 0, 1); g.font = `700 ${u * 2.2}px ${JP}`; const w = Math.min(g.measureText(t.text).width + u * 4, L.port ? W * 0.94 : u * 48), y = y0 + i * u * 5.2; glass(cx - w / 2, y, w, u * 4.4, u * 2.2, t.kind === "bad" ? "rgba(190,40,30,.92)" : t.kind === "good" ? "rgba(20,120,78,.92)" : "rgba(10,28,23,.85)"); txt(t.text, cx, y + u * 2.25, u * 2.2, "#fff", "center", 700, w - u * 2); g.globalAlpha = 1; });
}

// 大きい地図 (北が上): 待っている人 (白) と、乗っている人の行き先 (赤)
function bigMap(L) {
  if (SHU) return shMap(L);
  const u = L.u, m = u * 3, w = Math.min(W - SA.l - SA.r, L.port ? 1e9 : u * 96), h = Math.min(H - SA.t - SA.b, w * 1.05), x0 = (W - w) / 2, y0 = (H - h) / 2, k = Math.min((w - m * 2) / 860, (h - m * 2) / (Z[JM] + 80)), cx = x => x < 780 ? x : 780 + (x - 780) * 0.157, kx = Math.min(k * 1.75, (w - u * 20) / 1176), ox = W / 2 - 588 * kx, oz = H / 2 - Z[JM] / 2 * k, T = (x, z) => [ox + cx(x) * kx, oz + z * k], sz = clamp(24 * k, u * 1.25, u * 1.9);
  glass(x0, y0, w, h, u * 2, "rgba(8,30,24,.95)"); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = u * 1.1; g.lineCap = "round"; g.beginPath(); for (const i of [1, 2]) { g.moveTo(...T(X[i], Z[0])); g.lineTo(...T(X[i], Z[JM])); } for (let j = 1; j < JM; j++) { g.moveTo(...T(X[0], Z[j])); g.lineTo(...T(X[3], Z[j])); } g.stroke(); { const w0 = g.lineWidth; g.lineWidth = w0 * 1.7; g.beginPath(); for (const i of [1, 2]) { g.moveTo(...T(X[i], Z[0])); g.lineTo(...T(X[i], Z[JM])); } for (const j of WZ) { g.moveTo(...T(X[0], Z[j])); g.lineTo(...T(X[3], Z[j])); } g.stroke(); g.lineWidth = w0; } { const c0 = g.strokeStyle, w0 = g.lineWidth; g.strokeStyle = "#2fae6c"; g.lineWidth = w0 * 1.8; g.beginPath(); g.moveTo(...T(X[3], Z[1])); for (const q of hwp()) g.lineTo(...T(...q)); g.stroke(); g.strokeStyle = c0; g.lineWidth = w0; g.beginPath(); } rr(...T(X[0], Z[0]), 780 * kx, Z[JM] * k, RBIG * k); g.stroke(); { const [hx, hy] = T(1900, (Z[1] + Z[2]) / 2); txt("高速道路", hx, hy - sz * 0.6, sz * 1.15, "#7fe3ae", "center", 800); txt("100 km/h", hx, hy + sz * 0.7, sz, "#7fe3ae", "center", 600); }
  g.strokeStyle = "#ffc52e"; g.lineWidth = u * 0.7; g.beginPath(); for (let q = run.s; q < (run.free ? Math.min(run.s + 700, run.path.len) : run.path.len); q += 8) g.lineTo(...T(...run.path.pts[pathAt(run.path, q)])); g.stroke();
  const by = {}; for (const f of run.free ? FS : run.path.stops) { const o = by[f.name] || (by[f.name] = { x: 0, z: 0, c: 0, w: 0, name: f.name }); o.x += f.x; o.z += f.z; o.c++; o.w += f.wait.length + (f.n || 0); }
  const done = []; for (const o of Object.values(by)) { const ex = o.x / o.c, ez = o.z / o.c, sd = done.some(q => Math.hypot(q[0] - ex, q[1] - ez) < 45) ? -1 : 1; done.push([ex, ez]); const hor = Z.some(z => Math.abs(z - o.z / o.c) < 12), [x, y] = T(o.x / o.c, o.z / o.c), n = run.onb.filter(p => run.free ? p.to === o.name : run.path.stops[p.dest].name === o.name).length; g.fillStyle = n ? "#d8322a" : "#e9f3ee"; g.beginPath(); g.arc(x, y, u * (n ? 1.15 : 0.7), 0, 7); g.fill(); if (n) txt(n, x, y, u * 1.5, "#fff"); const wt = run.free ? "  待" + o.w : "", hot = o.w > 4 ? "#ffc52e" : "#fff"; if (hor) { txt(o.name, x, y - sd * (sd > 0 ? u * 1.9 : u * 1.9), sz, hot, "center", 600); if (wt) txt(wt.trim(), x, y - sd * (u * 1.9 + sz * 1.15), sz * 0.95, hot, "center", 600); } else { txt(o.name, x + sd * u * 1.7, y - (wt ? sz * 0.55 : 0), sz, hot, sd > 0 ? "left" : "right", 600); if (wt) txt(wt.trim(), x + sd * u * 1.7, y + sz * 0.6, sz * 0.95, hot, sd > 0 ? "left" : "right", 600); } }
  const [bx, by2] = T(bus.x, bus.z); g.save(); g.translate(bx, by2); g.rotate(bus.th); g.fillStyle = "#59c9ff"; g.strokeStyle = "#fff"; g.lineWidth = DPR; g.beginPath(); g.moveTo(0, -u * 1.8); g.lineTo(u * 1.2, u * 1.3); g.lineTo(-u * 1.2, u * 1.3); g.closePath(); g.fill(); g.stroke(); g.restore(); txt("押すと閉じる", x0 + w - u * 1.5, y0 + h - u * 2, u * 1.7, "#bfe0d2", "right", 600);
}

// ---------- 入力 ----------
const bars = {}; const bval = (p, r) => clamp((r.y + r.h - p.y) / (r.h * 0.92) , 0, 1), wAng = (p, L) => Math.atan2(p.x - L.wheel.x, -(p.y - L.wheel.y)) * 180 / Math.PI, pos = e => ({ x: e.clientX * DPR, y: e.clientY * DPR });
const act = {
  menu: () => setState("pause"), view: () => { view = (view + 1) % 4; }, rec: recover, door: () => setDoor(!run.open), il: () => { bus.ind = bus.ind < 0 ? 0 : -1; choose(bus.ind); }, ir: () => { bus.ind = bus.ind > 0 ? 0 : 1; choose(bus.ind); },
  auto: () => { run.auto = !run.auto; input.thr = input.brk = 0; if (run.auto) bus.rev = false; say(run.auto ? "自動運転: お手本を見る" : "手動運転", ""); }, kneel: () => { if (BT.small) return; if (!run.open) return say("ニーリングはドアを開けている間だけ", ""); bus.knOn = !bus.knOn; airFx(0.4, 1800); },
  blip: blipNow, up: () => shift(1), dn: () => shift(-1), map: () => { run.big = !run.big; },
  gear: () => { if (Math.abs(bus.v) > 0.2) return say("止まってから切り替える", "bad"); bus.rev = !bus.rev; },
};
HUD.addEventListener("pointerdown", e => {
  e.preventDefault(); if (state !== "run") return; if (au.ctx && au.ctx.state !== "running") au.ctx.resume(); const p = pos(e), L = layout();
  if (run.big) { run.big = false; return; } if (inR(p, L.map)) { run.big = true; input.thr = 0; return; }
  if (inR(p, L.horn)) { bus.horn = true; bars.horn = e.pointerId; return; }
  for (const k in act) if (L[k] && inR(p, L[k], L.u * 0.4)) { act[k](); return; }
  for (const k of ["acc", "brk"]) if (inR(p, L[k], L.u * 0.7)) { bars[k] = e.pointerId; input[k === "acc" ? "thr" : "brk"] = bval(p, L[k]); return; }
  if (Math.hypot(p.x - L.wheel.x, p.y - L.wheel.y) < L.wheel.r * 1.35 && wheel.pid === null) { wheel.pid = e.pointerId; wheel.grab = wAng(p, L) - wheel.angle; }
}, { passive: false });
HUD.addEventListener("pointermove", e => {
  const id = e.pointerId; if (state !== "run" || (id !== bars.acc && id !== bars.brk && id !== wheel.pid)) return; const p = pos(e), L = layout();
  if (id === bars.acc) input.thr = bval(p, L.acc); if (id === bars.brk) input.brk = bval(p, L.brk);
  if (id === wheel.pid) { let a = wAng(p, L) - wheel.grab; while (a - wheel.angle > 180) a -= 360; while (a - wheel.angle < -180) a += 360; if (Math.abs(a - wheel.angle) > 90) { wheel.grab = wAng(p, L) - wheel.angle; return; } wheel.angle = clamp(a, -WMAX, WMAX); if (wheel.angle !== a) wheel.grab = wAng(p, L) - wheel.angle; }
});
const pup = e => { const id = e.pointerId; if (id === bars.acc) { bars.acc = null; input.thr = 0; } if (id === bars.brk) { bars.brk = null; input.brk = 0; } if (id === bars.horn) { bars.horn = null; bus.horn = false; } if (id === wheel.pid) wheel.pid = null; };
addEventListener("pointerup", pup); addEventListener("pointercancel", pup);
document.addEventListener("touchmove", e => { if (state === "run") e.preventDefault(); }, { passive: false }); document.addEventListener("gesturestart", e => e.preventDefault()); document.addEventListener("contextmenu", e => e.preventDefault());
addEventListener("keydown", e => { const k = e.key.toLowerCase(); if (state !== "run") { if (state === "pause" && !$("tune").classList.contains("on") && (k === "p" || k === "escape")) setState("run"); return; } if (k.startsWith("arrow") || k === " ") e.preventDefault(); if (e.repeat) return; keys[k] = 1; const m = { " ": "door", q: "il", e: "ir", v: "view", o: "auto", r: "gear", k: "kneel", p: "menu", escape: "menu", n: "rec", x: "up", z: "dn", c: "blip", m: "map" }[k]; if (m) act[m](); if (k === "h") bus.horn = true; });
addEventListener("keyup", e => { const k = e.key.toLowerCase(); keys[k] = 0; if (k === "h") bus.horn = false; });
const idle = () => { for (const k in keys) keys[k] = 0; for (const k in bars) bars[k] = null; wheel.pid = null; input.thr = input.brk = 0; bus.horn = false; };
addEventListener("blur", idle); document.addEventListener("visibilitychange", () => { if (document.hidden) { if (state === "run") setState("pause"); else if (run) settle(); } });

// ---------- 画面 ----------
function setState(s) { if (state === "run" || state === "pause") settle(); if (s === "pause") $("endfree").style.display = run && run.free ? "" : "none"; state = s; idle(); for (const id of ["menu", "pause", "res", "shop", "recs", "tune"]) $(id).classList.toggle("on", id === s); if (s === "pause" || s === "menu") try { speechSynthesis.cancel(); } catch (e) {} if (s === "menu") { fillMenu(); startRun(true); updateCam(0, true); cp.copy(eye); ct.copy(aim); } }
function fillMenu() {
  for (const d of document.querySelectorAll(".seg[data-k]")) { const k = d.dataset.k; d.replaceChildren(...OPTS[k].map(([v, n, note]) => { const b = document.createElement("button"); b.type = "button"; b.textContent = n; if (note) { const s = document.createElement("small"); s.textContent = note; b.append(s); } b.setAttribute("aria-pressed", cfg[k] === v); b.onclick = () => { if (cfg[k] === v) return; cfg[k] = v; save("bus_cfg", cfg); fillMenu(); if (k === "bus" && BUSES[v].taxi) cfg.game = "free"; if (k === "game" && v === "route" && BUSES[cfg.bus].taxi) cfg.bus = "diesel"; if (k === "bus" || k === "game") { save("bus_cfg", cfg); fillMenu(); startRun(true); } if (k === "tod" || k === "rain" || k === "gfx") applyLook(); }; return b; })); }
  $("routef").style.display = cfg.game === "free" ? "none" : ""; $("startf").style.display = cfg.game === "free" ? "" : "none"; $("jamf").style.display = cfg.game === "free" ? "" : "none"; $("blipf").style.display = BUSES[cfg.bus].mt ? "" : "none"; $("stat").textContent = `所持金 ${yen(ST.yen)}　総走行距離 ${odo().toFixed(1)} km (この車 ${(ST.km[cfg.bus] || 0).toFixed(1)} km)　輸送 ${ST.pax.toLocaleString()} 人`;
  if (cfg.game === "free") return void ($("best").textContent = ST.best ? `1 回の最高利益 ${yen(ST.best)}` : "お客さんを乗せて、行き先まで運んで稼ぐ。");
  const b = bests()[cfg.route + "_" + cfg.mode]; $("best").textContent = b ? `この条件の自己ベスト ${b} 点` : "時刻表どおりに、やさしく、安全に。";
}
$("go").onclick = $("again").onclick = () => { initAudio().catch(e => console.warn(e)); try { speechSynthesis.speak(new SpeechSynthesisUtterance("")); } catch (e) {} setState("run"); startRun(false); };
function fillShop() { $("purse").textContent = "所持金 " + yen(ST.yen); $("ups").replaceChildren(...UPS.map(([k, n, d, c]) => { const v = up(k), pr = upCost(k, c), b = document.createElement("button"), s = document.createElement("small"); b.type = "button"; b.textContent = `${n}  ${v}/3`; s.textContent = d + "。" + (v >= 3 ? "最大" : yen(pr)); b.append(s); b.disabled = v >= 3 || ST.yen < pr; b.onclick = () => { ST.yen -= pr; ST.up[k] = v + 1; saveST(); fillShop(); }; return b; })); }
function fillRecs() {
  const cols = [["売上", o => yen(o.fare)], ["利益", o => yen(o.fare - o.cost)], ["走行距離", o => o.km.toFixed(1) + " km"], ["輸送", o => o.pax.toLocaleString() + " 人"], ["営業", o => o.trips + " 回"]];
  const add = (a, b) => { const o = {}; for (const k of ["fare", "cost", "km", "pax", "trips"]) o[k] = a[k] + b[k]; return o; }, zero = { fare: 0, cost: 0, km: 0, pax: 0, trips: 0 };
  const get = (b, m) => Object.assign({}, zero, ST.by[b] && ST.by[b][m]), row = (n, o, c) => `<tr class="${c || ""}"><th scope="row">${n}</th>${cols.map(q => `<td>${q[1](o)}</td>`).join("")}</tr>`;
  let all = [zero, zero], old = 0, h = ""; const grp = (n, a, b, km) => { const t = add(a, b); t.km = Math.max(t.km, km); return row(n, t, "tot") + row("路線", a) + row("フリー", b); };
  for (const k in BUSES) { const a = get(k, "route"), b = get(k, "free"), km = ST.km[k] || 0; all = [add(all[0], a), add(all[1], b)]; if (km - a.km - b.km > 0.05) old += km - a.km - b.km; h += grp(BUSES[k].name, a, b, km); }
  if (ST.by.sport) { const b = get("sport", "free"); all[1] = add(all[1], b); h += grp("トヨタ GR86 6速MT (前の車)", zero, b, ST.km.sport || 0); }
  $("rectab").innerHTML = `<thead><tr><th scope="col">車種</th>${cols.map(q => `<th scope="col">${q[0]}</th>`).join("")}</tr></thead><tbody>${h}${grp("全車合計", all[0], all[1], odo())}</tbody>`;
  $("recnote").textContent = "利益は売上から燃料代と罰金を引いた額。" + (old ? `車種の合計距離には、モード別の記録を始める前の ${old.toFixed(1)} km を含む。` : "");
}
// セッティング画面: 車種ごとに保存。運転中も一時停止から変えられる
let tuneBack = "menu";
function fillTune() {
  const k = cfg.bus; TU = tuneOf(k); $("tname").textContent = BUSES[k].name + " のセッティング";
  const put = (n, v) => { TUA[k] = Object.assign(tuneOf(k), typeof n === "string" ? { [n]: v } : n); save("bus_tune", TUA); setDims(k); fillTune(); if ((n === "col" || typeof n !== "string") && run) { const r = BT.taxi ? { num: "", dest: run.onb.length ? (BT.tour ? "ツアー" : "賃走") : "空車" } : run.free ? { num: "自由", dest: "フリー営業" } : run.route; const st = [bus.door]; buildBus(k); drawLed(r); bus.door = st[0]; applyLook(); } };
  $("tpre").replaceChildren(...Object.keys(PRESET).map(n => { const b = document.createElement("button"); b.type = "button"; b.textContent = n; b.onclick = () => put(Object.assign({}, TUNE0, PRESET[n], { col: TU.col })); return b; }));
  $("trows").replaceChildren(...TUNES.map(([n, name, lo, hi, a, b]) => { const v = TU[n], d = document.createElement("div"); d.className = "trow"; const t = document.createElement("div"), s = document.createElement("small"); t.append(name); s.textContent = n === "col" ? "" : v < 0 ? lo : v > 0 ? hi : "標準"; t.append(s); const mk = (c, w, l) => { const q = document.createElement("button"); q.type = "button"; q.textContent = c; q.setAttribute("aria-label", name + l); q.disabled = w < a || w > b; q.onclick = () => put(n, w); return q; }; const o = document.createElement("output"); if (n === "col") { o.style.background = PAINT[v] || BUSES[k].main; o.setAttribute("aria-label", "色 " + v); } else o.textContent = v > 0 && a < 0 ? "+" + v : v; d.append(t, mk("−", v - 1, "を下げる"), o, mk("＋", v + 1, "を上げる")); return d; }));
}
const openTune = from => { tuneBack = from; fillTune(); for (const id of ["menu", "pause", "tune"]) $(id).classList.toggle("on", id === "tune"); };
$("totune").onclick = () => openTune("menu"); $("ptune").onclick = () => openTune("pause"); $("tuneback").onclick = () => { for (const id of ["menu", "pause", "tune"]) $(id).classList.toggle("on", id === tuneBack); };
$("torecs").onclick = () => { fillRecs(); for (const id of ["menu", "recs"]) $(id).classList.toggle("on", id === "recs"); }; $("recback").onclick = () => { for (const id of ["menu", "recs"]) $(id).classList.toggle("on", id === "menu"); };
$("toshop").onclick = () => { fillShop(); for (const id of ["menu", "shop"]) $(id).classList.toggle("on", id === "shop"); }; $("shopback").onclick = () => { fillMenu(); for (const id of ["menu", "shop"]) $(id).classList.toggle("on", id === "menu"); }; $("endfree").onclick = freeEnd;
$("resume").onclick = () => setState("run"); $("quit").onclick = $("tomenu").onclick = () => setState("menu");
$("mute").onclick = () => { muted = !muted; $("mute").textContent = muted ? "音を出す" : "音を消す"; }; $("voice").onclick = () => { voice = !voice; $("voice").textContent = voice ? "車内放送の声を消す" : "車内放送の声を出す"; };
if (/github\.io$|^localhost$|^127\./.test(location.hostname)) $("carlink").style.display = "";

let last = 0, acc = 0, errs = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000 || 0, 0.1); last = now;
  try { if (state === "run" || state === "menu" || state === "res") { acc += dt; let n = 0; while (acc >= 1 / 60 && n++ < 6) { step(1 / 60); acc -= 1 / 60; } if (n > 6) acc = 0; } render(state === "pause" ? 0 : dt); hud(); updateAudio(); } catch (e) { if (errs++ < 3) showErr(e); }
}
(async () => {
  const d = await (await fetch("data.json?v=" + VER)).json(); CARDS = d.cars.filter(c => ["erga_bus", "elf_truck", "tiida", "gc8", "r32", "eg6"].includes(c.key)); setDims(cfg.bus);
  buildFreeStops(); allStops = FS.concat(...ROUTES.map(r => buildPath(r.nodes, false, r.stops).stops));
  buildCity(); buildPeople(); buildCars(); buildRain(); buildBus(cfg.bus); setState("menu"); $("go").disabled = false; $("go").textContent = "発車する"; requestAnimationFrame(frame);
})().catch(showErr);
