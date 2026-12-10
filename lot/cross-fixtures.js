// 四批同类异常演练样本：P-023/P-026 为设备罩件（厚度 740–780），
// P-024/P-025 为轻型装配支架（厚度 980–1020）——同指标同设备，各批规格边界不同。
// P-026 的超差点已用于正式隔离签发 #1；P-024 的超差点只是当前可见检测；
// P-025 没有厚度读数，是缺资料批次；P-023 数据齐全且在规格内。

export const crossStamp = '2026-12-10T09:00:00.000Z';

const T = (day, hour = 9, minute = 0) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

function row(unit, metric, instrument, value, at, analyst = '试制组检验员', extra = {}) {
  return { unit, metric, instrument, value, at, analyst, ...extra };
}

function add(ledger, batch, key, data) {
  return ledger.perform('reading', batch, 'cross-' + key, data);
}

// 每批按 T1..T4（罩件）或 T1..T3（支架）把三指标登记齐，返回各批读数编号地图。
export function seedCross(ledger) {
  // P-023 设备罩件 · 甲线 · 北侧加工组：四样件齐全，全部合格（有资料对照批）。
  const p023 = [
    ['T1', 752, 10], ['T2', 760, 14], ['T3', 771, 19], ['T4', 748, 16],
  ];
  p023.forEach(([unit, thickness, distortion], index) => {
    const day = 3 + Math.floor(index / 2);
    add(ledger, 'P-023', `p023-${unit}-th`,
      row(unit, 'thickness', 'gauge', thickness, T(day, 9 + index)));
    add(ledger, 'P-023', `p023-${unit}-dt`,
      row(unit, 'distortion', 'flat', distortion, T(day, 10 + index)));
    add(ledger, 'P-023', `p023-${unit}-vs`,
      row(unit, 'visual', 'lens', 'clear', T(day, 11 + index)));
  });

  // P-024 轻型支架 · 丙线 · 曲面试制组：T3 厚度 #7 用有效 gauge 测得 1036，
  // 超出本批 980–1020 上限；尚无签发，属于“当前可见检测”证据。
  add(ledger, 'P-024', 'p024-T1-th', row('T1', 'thickness', 'gauge', 1002, T(4, 9)));
  add(ledger, 'P-024', 'p024-T1-dt', row('T1', 'distortion', 'flat', 18, T(4, 10)));
  add(ledger, 'P-024', 'p024-T1-vs', row('T1', 'visual', 'lens', 'clear', T(4, 11)));
  add(ledger, 'P-024', 'p024-T2-th', row('T2', 'thickness', 'gauge', 997, T(4, 9, 30)));
  add(ledger, 'P-024', 'p024-T2-dt', row('T2', 'distortion', 'flat', 26, T(4, 10, 30)));
  add(ledger, 'P-024', 'p024-T2-vs', row('T2', 'visual', 'lens', 'clear', T(4, 11, 30)));
  add(ledger, 'P-024', 'p024-T3-th',
    row('T3', 'thickness', 'gauge', 1036, T(4, 10, 30), '试制组检验员',
      { analyst: '曲面试制组何工' }));
  add(ledger, 'P-024', 'p024-T3-dt', row('T3', 'distortion', 'flat', 21, T(4, 11)));
  add(ledger, 'P-024', 'p024-T3-vs', row('T3', 'visual', 'lens', 'clear', T(4, 11, 30)));

  // P-025 轻型支架 · 乙线 · 南侧加工组：根本没有厚度读数，只有翘曲与外观——缺资料批。
  add(ledger, 'P-025', 'p025-T1-dt', row('T1', 'distortion', 'flat', 20, T(3, 9)));
  add(ledger, 'P-025', 'p025-T1-vs', row('T1', 'visual', 'lens', 'clear', T(3, 9, 30)));
  add(ledger, 'P-025', 'p025-T2-dt', row('T2', 'distortion', 'flat', 31, T(3, 10)));
  add(ledger, 'P-025', 'p025-T2-vs', row('T2', 'visual', 'lens', 'clear', T(3, 10, 30)));

  // P-026 设备罩件 · 丙线 · 曲面试制组：T3 厚度 #7 有效 gauge 测得 791，
  // 超出本批 740–780 上限，并已正式签发隔离 #1（原号长期可查）。
  const p026 = [
    ['T1', 758, 12, T(4, 9)], ['T2', 762, 18, T(4, 10)],
    ['T3', 791, 23, T(5, 9, 30)], ['T4', 771, 20, T(5, 10)],
  ];
  p026.forEach(([unit, thickness, distortion, at]) => {
    add(ledger, 'P-026', `p026-${unit}-th`,
      row(unit, 'thickness', 'gauge', thickness, at, '曲面试制组高工'));
    add(ledger, 'P-026', `p026-${unit}-dt`,
      row(unit, 'distortion', 'flat', distortion, at));
    add(ledger, 'P-026', `p026-${unit}-vs`,
      row(unit, 'visual', 'lens', 'clear', at));
  });
  ledger.perform('sign', 'P-026', 'cross-sign-p026-hold-1', {
    expected: 12, outcome: 'hold', inspector: '质量员沈岚',
    note: 'T3厚度791超出罩件上限780，先发隔离，等待跨批联合复核',
  });
  return {
    P024_ANCHOR: 7,
    P026_DECISION: 1,
    P026_ANCHOR: 7,
  };
}
