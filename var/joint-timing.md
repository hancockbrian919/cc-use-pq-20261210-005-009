# 跨批联合复核 · Chromium 真实访问时序报告

- Chromium：141.0.7390.37（要求 141.0.7390.37）
- 生产构建：`/workspace/dist/split`（Rollup split）
- 工况：390×844 窄屏、触摸、缓存禁用、延迟 50 ms、下行 640 kB/s、上行 270 kB/s、CPU 3× 降速
- 生成时间：2026-12-10T17:20:38.200Z

## 概览定位段字节预算（0 → `cross:ready` 性能标记）

| 类别 | 响应字节 encodedBodySize | 实传 transferSize |
| --- | ---: | ---: |
| 脚本 /assets | 13537 | 14137 |
| 业务接口 /api | 1609 | 1909 |
| **合计** | **15146** | **16046 / 16384（达标）** |

## 校验点

- [x] 概览定位段脚本+接口实传 ≤ 16 KiB
- [x] 四批概览齐全且分清三种情况
- [x] P-024 用支架规格 980–1020 定位 1036 异常
- [x] P-026 用罩件规格 740–780 定位 791 且绑定签发 #1
- [x] P-025 明确缺厚度有效读数
- [x] 概览提供 11 个可定位厚度点与勾选证据
- [x] 切到翘曲后缺资料批 P-025 出现实测且用 0–35 边界
- [x] 罩件翘曲边界为 0–24
- [x] P-024 明细按本批规格显示阻断
- [x] 旧版单批分布地址仍可查 P-024 单案原值 1036 与 980–1020 带
- [x] 只看图与明细、未发起复核时接办台为空承诺
- [x] 业务接口在发起前没有任何联合复核
- [x] 勾选后作曲器显示两个批次
- [x] 联合复核创建接口返回 201
- [x] P-024 项承接“一组明确实测”锚点 #7（1036 / 980–1020）
- [x] P-026 项承接签发 #1 的冻结读数 #7（791 / 740–780）
- [x] P-026 工位台只看到本批待认领项且写明承接签发
- [x] 认领后固定承接签发 #1/读数 #7 并下发必补复验
- [x] 有效仪器原超差 #7 被本次复测 #13=768 实际接住（replaces=7）
- [x] P-026 复测与核对完成且放行状态 eligible
- [x] 原签发 #1 仍按原号查验且冻结 791/隔离
- [x] 新签发 #2 接住复测 #13=768 并放行
- [x] 两份 CSV 各自按原号保留原超差与新复测行
- [x] 复核单显示 P-026 已完成并指向最新签发 #2
- [x] 办理台可查到其他批（P-026）已完成的工位办理
- [x] 新事实登记为 P-024 读数 #10 并接替原锚点 #7
- [x] 未承接的 P-024 项被标出依据变化（#7 已被 #10 接替）
- [x] 复盘员重新确认后锚点固定到当前实测 #10 并留痕
- [x] P-024 工位看到的是重新确认后的明确实测组 #10=1031 与支架规格
- [x] P-024 有效仪器超差链 #10→#11=1006 被接住
- [x] 重开概览只见最新点 #11=1006，但已承接证据仍固定 #10、办结链指向 #11
- [x] P-024 工位卡片任务锚点仍为认领时的 #10
- [x] P-024 新签发 #1 放行且含复测 #11=1006
- [x] 复核单两项均办结且保留全部时序事件
- [x] 办理台列出两批不同工位的完成办理
- [x] 接口终态：一笔 JR-01 含两个 done 项，工位分别留痕
- [x] 角色 reviewer-overview 无浏览器错误
- [x] 角色 reviewer-overview CLS ≤ 0.05
- [x] 角色 old-single-chart 无浏览器错误
- [x] 角色 old-single-chart CLS ≤ 0.05
- [x] 角色 board-empty-before-issue 无浏览器错误
- [x] 角色 board-empty-before-issue CLS ≤ 0.05
- [x] 角色 station-P-026 无浏览器错误
- [x] 角色 station-P-026 CLS ≤ 0.05
- [x] 角色 quality-P-026 无浏览器错误
- [x] 角色 quality-P-026 CLS ≤ 0.05
- [x] 角色 station-P-024 无浏览器错误
- [x] 角色 station-P-024 CLS ≤ 0.05
- [x] 角色 quality-P-024 无浏览器错误
- [x] 角色 quality-P-024 CLS ≤ 0.05

## 角色 reviewer-overview · CLS=0 · 页面错误 0

### 段 01-overview-locate（段内耗时 287 ms）

脚本响应 13537 B / 实传 14137 B；接口响应 1609 B / 实传 1909 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 63 | 69 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 63 | 72 | 6871 | 7171 | 6871 |
| /assets/cross-dc5906f1.js | 152 | 63 | 6666 | 6966 | 6666 |
| /favicon.ico | 177 | 55 | 43 | 343 | 43 |
| /api/cross-overview?metric=thickness&instrument=gauge | 219 | 59 | 1609 | 1909 | 1609 |

### 段 02-composer-mounted（段内耗时 106 ms）

脚本响应 2194 B / 实传 2494 B；接口响应 0 B / 实传 0 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /assets/cross-create-792e3e9a.js | 287 | 55 | 2194 | 2494 | 2194 |

### 段 03-metric-switch-back（段内耗时 205 ms）

脚本响应 0 B / 实传 0 B；接口响应 3328 B / 实传 3928 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/cross-overview?metric=distortion&instrument=flat | 430 | 59 | 1719 | 2019 | 1719 |
| /api/cross-overview?metric=thickness&instrument=gauge | 508 | 56 | 1609 | 1909 | 1609 |

### 段 04-batch-detail（段内耗时 208 ms）

脚本响应 2901 B / 实传 3201 B；接口响应 2157 B / 实传 2757 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /assets/check-1cc9960b.js | 615 | 58 | 2901 | 3201 | 2901 |
| /api/details?id=P-024 | 676 | 53 | 929 | 1229 | 929 |
| /api/inspect?id=P-024 | 676 | 55 | 1228 | 1528 | 1228 |

### 段 05-issue-joint-review（段内耗时 1308 ms）

脚本响应 9929 B / 实传 10529 B；接口响应 5769 B / 实传 6669 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/cross-overview?metric=thickness&instrument=gauge | 842 | 55 | 1609 | 1909 | 1609 |
| /api/joint/create | 1816 | 64 | 2056 | 2356 | 2056 |
| /assets/joint-0e71dbec.js | 1885 | 61 | 4339 | 4639 | 4339 |
| /assets/joint-shared-3ffdd788.js | 1947 | 60 | 5590 | 5890 | 5590 |
| /api/joint-case?code=JR-01 | 2010 | 57 | 2104 | 2404 | 2104 |

### 段 R-sees-A-done（段内耗时 1946 ms）

脚本响应 0 B / 实传 0 B；接口响应 3272 B / 实传 3572 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-case?code=JR-01 | 3949 | 59 | 3272 | 3572 | 3272 |

### 段 R-query-completed-A（段内耗时 238 ms）

脚本响应 7073 B / 实传 7373 B；接口响应 3330 B / 实传 3630 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /assets/board-984ff017.js | 4084 | 64 | 7073 | 7373 | 7073 |
| /api/joint-board | 4151 | 58 | 3330 | 3630 | 3330 |

### 段 R-reconfirm-B（段内耗时 409 ms）

脚本响应 0 B / 实传 0 B；接口响应 10692 B / 实传 11592 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-case?code=JR-01 | 4354 | 59 | 3296 | 3596 | 3296 |
| /api/joint/reconfirm | 4506 | 63 | 3712 | 4012 | 3712 |
| /api/joint-case?code=JR-01 | 4570 | 58 | 3684 | 3984 | 3684 |

### 段 R-final-case-refresh（段内耗时 1861 ms）

脚本响应 0 B / 实传 0 B；接口响应 4865 B / 实传 5165 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-case?code=JR-01 | 6479 | 61 | 4865 | 5165 | 4865 |

### 段 R-final-board（段内耗时 99 ms）

脚本响应 0 B / 实传 0 B；接口响应 4923 B / 实传 5223 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-board | 6592 | 62 | 4923 | 5223 | 4923 |

接口状态序列：GET /api/cross-overview?metric=thickness&instrument=gauge → 200；GET /api/cross-overview?metric=distortion&instrument=flat → 200；GET /api/cross-overview?metric=thickness&instrument=gauge → 200；GET /api/details?id=P-024 → 200；GET /api/inspect?id=P-024 → 200；GET /api/cross-overview?metric=thickness&instrument=gauge → 200；POST /api/joint/create → 201；GET /api/joint-case?code=JR-01 → 200；GET /api/joint-case?code=JR-01 → 200；GET /api/joint-board → 200；GET /api/joint-case?code=JR-01 → 200；POST /api/joint/reconfirm → 201；GET /api/joint-case?code=JR-01 → 200；GET /api/joint-case?code=JR-01 → 200；GET /api/joint-board → 200

## 角色 old-single-chart · CLS=0 · 页面错误 0

### 段 old-chart（段内耗时 359 ms）

脚本响应 12340 B / 实传 12940 B；接口响应 270 B / 实传 870 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 62 | 67 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 62 | 72 | 6871 | 7171 | 6871 |
| /assets/chart-d69dd7eb.js | 147 | 58 | 5469 | 5769 | 5469 |
| /api/archive?id=P-024 | 208 | 53 | 14 | 314 | 14 |
| /api/distribution?id=P-024&metric=thickness | 267 | 55 | 256 | 556 | 256 |

接口状态序列：GET /api/archive?id=P-024 → 200；GET /api/distribution?id=P-024&metric=thickness → 200

## 角色 board-empty-before-issue · CLS=0 · 页面错误 0

### 段 board-empty（段内耗时 360 ms）

脚本响应 19534 B / 实传 20434 B；接口响应 58 B / 实传 358 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 62 | 66 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 62 | 70 | 6871 | 7171 | 6871 |
| /assets/board-984ff017.js | 146 | 62 | 7073 | 7373 | 7073 |
| /assets/joint-shared-3ffdd788.js | 209 | 62 | 5590 | 5890 | 5590 |
| /api/joint-board | 274 | 54 | 58 | 358 | 58 |

接口状态序列：GET /api/joint-board → 200

## 角色 station-P-026 · CLS=0 · 页面错误 0

### 段 A-claim（段内耗时 657 ms）

脚本响应 19534 B / 实传 20434 B；接口响应 6166 B / 实传 7066 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 66 | 69 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 66 | 71 | 6871 | 7171 | 6871 |
| /assets/board-984ff017.js | 160 | 62 | 7073 | 7373 | 7073 |
| /assets/joint-shared-3ffdd788.js | 224 | 61 | 5590 | 5890 | 5590 |
| /api/joint-board?batch=P-026 | 288 | 57 | 1405 | 1705 | 1405 |
| /api/joint/claim | 458 | 61 | 2744 | 3044 | 2744 |
| /api/joint-board?batch=P-026 | 521 | 55 | 2017 | 2317 | 2017 |

### 段 A-retest-registered（段内耗时 166 ms）

脚本响应 0 B / 实传 0 B；接口响应 310 B / 实传 610 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/reading | 743 | 61 | 310 | 610 | 310 |

### 段 A-complete（段内耗时 246 ms）

脚本响应 0 B / 实传 0 B；接口响应 7881 B / 实传 8781 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-board?batch=P-026 | 806 | 57 | 2016 | 2316 | 2016 |
| /api/joint/complete | 860 | 64 | 3296 | 3596 | 3296 |
| /api/joint-board?batch=P-026 | 927 | 57 | 2569 | 2869 | 2569 |

接口状态序列：GET /api/joint-board?batch=P-026 → 200；POST /api/joint/claim → 201；GET /api/joint-board?batch=P-026 → 200；POST /api/reading → 201；GET /api/joint-board?batch=P-026 → 200；POST /api/joint/complete → 201；GET /api/joint-board?batch=P-026 → 200

## 角色 quality-P-026 · CLS=0 · 页面错误 0

### 段 Q-sign-P026-2（段内耗时 646 ms）

脚本响应 9772 B / 实传 10372 B；接口响应 8685 B / 实传 10185 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 63 | 67 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 63 | 71 | 6871 | 7171 | 6871 |
| /assets/check-1cc9960b.js | 156 | 58 | 2901 | 3201 | 2901 |
| /api/details?id=P-026 | 217 | 57 | 919 | 1219 | 919 |
| /api/inspect?id=P-026 | 217 | 58 | 1145 | 1445 | 1145 |
| /api/sign | 451 | 60 | 4553 | 4853 | 4553 |
| /api/details?id=P-026 | 516 | 55 | 923 | 1223 | 923 |
| /api/inspect?id=P-026 | 517 | 57 | 1145 | 1445 | 1145 |

接口状态序列：GET /api/details?id=P-026 → 200；GET /api/inspect?id=P-026 → 200；POST /api/sign → 201；GET /api/details?id=P-026 → 200；GET /api/inspect?id=P-026 → 200

## 角色 station-P-024 · CLS=0 · 页面错误 0

### 段 B-claim（段内耗时 656 ms）

脚本响应 19534 B / 实传 20434 B；接口响应 8770 B / 实传 9670 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 71 | 67 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 71 | 71 | 6871 | 7171 | 6871 |
| /assets/board-984ff017.js | 172 | 66 | 7073 | 7373 | 7073 |
| /assets/joint-shared-3ffdd788.js | 239 | 60 | 5590 | 5890 | 5590 |
| /api/joint-board?batch=P-024 | 302 | 57 | 1926 | 2226 | 1926 |
| /api/joint/claim | 461 | 66 | 4315 | 4615 | 4315 |
| /api/joint-board?batch=P-024 | 531 | 57 | 2529 | 2829 | 2529 |

### 段 B-retest-registered（段内耗时 151 ms）

脚本响应 0 B / 实传 0 B；接口响应 310 B / 实传 610 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/reading | 727 | 61 | 310 | 610 | 310 |

### 段 B-complete（段内耗时 226 ms）

脚本响应 0 B / 实传 0 B；接口响应 10547 B / 实传 11447 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /api/joint-board?batch=P-024 | 789 | 56 | 2551 | 2851 | 2551 |
| /api/joint/complete | 843 | 65 | 4891 | 5191 | 4891 |
| /api/joint-board?batch=P-024 | 909 | 58 | 3105 | 3405 | 3105 |

接口状态序列：GET /api/joint-board?batch=P-024 → 200；POST /api/joint/claim → 201；GET /api/joint-board?batch=P-024 → 200；POST /api/reading → 201；GET /api/joint-board?batch=P-024 → 200；POST /api/joint/complete → 201；GET /api/joint-board?batch=P-024 → 200

## 角色 quality-P-024 · CLS=0 · 页面错误 0

### 段 Q-sign-P024-1（段内耗时 625 ms）

脚本响应 9772 B / 实传 10372 B；接口响应 8323 B / 实传 9823 B。

| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |
| --- | ---: | ---: | ---: | ---: | ---: |
| /main.css | 63 | 67 | 5192 | 5492 | 5192 |
| /assets/main-0d1eb8d2.js | 64 | 71 | 6871 | 7171 | 6871 |
| /assets/check-1cc9960b.js | 151 | 58 | 2901 | 3201 | 2901 |
| /api/details?id=P-024 | 212 | 55 | 930 | 1230 | 930 |
| /api/inspect?id=P-024 | 212 | 57 | 1164 | 1464 | 1164 |
| /api/sign | 438 | 62 | 4133 | 4433 | 4133 |
| /api/details?id=P-024 | 505 | 55 | 932 | 1232 | 932 |
| /api/inspect?id=P-024 | 505 | 60 | 1164 | 1464 | 1164 |

接口状态序列：GET /api/details?id=P-024 → 200；GET /api/inspect?id=P-024 → 200；POST /api/sign → 201；GET /api/details?id=P-024 → 200；GET /api/inspect?id=P-024 → 200
