import { stamp } from './fixtures.js';

// 联合复核验收样本：四批、同一数值指标（厚度）与同一有效设备（桌面测厚仪 gauge），
// 但 P-021/P-024 走 bracket 规格 980–1020，P-022/P-023 走 cover 规格 740–780。
//
// P-021：T3 厚度 #7 为有效仪器测得的真实超差 1026，且已有正式隔离签发 #1（情形一）。
// P-022：T2 厚度 #4 为有效仪器测得的当前可见超差 792，尚无签发（情形二）。
// P-023：完全没有厚度读数（情形三·无资料）。
// P-024：只有备用过期测厚仪的厚度记录，没有所选指标的有效读数（情形三·缺有效资料）。
export const jointNow = stamp;
const at = '2026-12-05T09:30:00.000Z';

function row(unit, metric, instrument, value, overrides = {}) {
  return { unit, metric, instrument, value, at, analyst: '样件检验组', ...overrides };
}

export function seedJoint(ledger) {
  const put = (id, key, data) => ledger.perform('reading', id, key, data);

  // P-021 bracket：T1–T3 三件、三指标齐全；#7 为有效 gauge 超差并已签发隔离 #1。
  const p21 = [
    row('T1', 'thickness', 'gauge', 1001),
    row('T1', 'distortion', 'flat', 27),
    row('T1', 'visual', 'lens', 'clear'),
    row('T2', 'thickness', 'gauge', 1000),
    row('T2', 'distortion', 'flat', 20),
    row('T2', 'visual', 'lens', 'clear'),
    row('T3', 'thickness', 'gauge', 1026),
    row('T3', 'distortion', 'flat', 27),
    row('T3', 'visual', 'lens', 'clear'),
  ];
  p21.forEach((data, index) => put('P-021', 'joint-p021-r' + (index + 1), data));
  ledger.perform('sign', 'P-021', 'joint-p021-hold-1', {
    expected: 9, outcome: 'hold', inspector: '质量员 周敏',
    note: '四批联览样本：T3 厚度 1026 为有效仪器超差，签发隔离并等待联合复核补测。',
  });

  // P-022 cover：T1–T2；#4 为当前可见的有效仪器超差 792，没有任何签发。
  const p22 = [
    row('T1', 'thickness', 'gauge', 763),
    row('T1', 'distortion', 'flat', 20),
    row('T1', 'visual', 'lens', 'clear'),
    row('T2', 'thickness', 'gauge', 792),
    row('T2', 'distortion', 'flat', 22),
    row('T2', 'visual', 'lens', 'clear'),
  ];
  p22.forEach((data, index) => put('P-022', 'joint-p022-r' + (index + 1), data));

  // P-023 cover：只登记翘曲与外观，厚度指标零读数。
  put('P-023', 'joint-p023-r1', row('T1', 'distortion', 'flat', 18));
  put('P-023', 'joint-p023-r2', row('T1', 'visual', 'lens', 'clear'));

  // P-024 bracket：厚度仅有过期备用仪记录（数值 1004 落在数值带内但设备无效）。
  put('P-024', 'joint-p024-r1', row('T1', 'thickness', 'expired', 1004));
}
