# 联合复核浏览器验收时序报告

- Chromium：141.0.7390.37（与任务要求 141.0.7390.37 一致）
- 工况：390 × 844 窄屏、移动模拟、延迟 50 ms、下行 640 kB/s、上行 270 kB/s、CPU 3 倍降速、禁用缓存
- 构建：Rollup 生产分包（split），样本含 bracket 980–1020 与 cover 740–780 两种规格
- 全程 CLS：0（上限 0.05）
- 概览定位段实传：脚本 7392 B + 业务接口 801 B = **8193 B** / 上限 16384 B → 通过

## 各段浏览器真实请求时序（Resource Timing，毫秒相对导航起点）

| 段 | 段耗时 ms | 脚本实传 B | API 实传 B | 该段请求（path: start→end ms / transfer B） |
| --- | ---: | ---: | ---: | --- |
| overview-locate | 384 | 7392 | 801 | /assets/main-22d8ae26.js 69→131 / 3218B<br>/assets/overview-7a95be39.js 155→213 / 4174B<br>/api/overview 219→274 / 801B |
| single-chart | 402 | 2203 | 1183 | /assets/chart-90358b36.js 574→630 / 2203B<br>/api/reviews 480→534 / 314B<br>/api/archive 633→687 / 434B<br>/api/distribution 694→748 / 435B |
| reopen-overview | 129 | 0 | 801 | /api/overview 825→880 / 801B |
| select-evidence | 144 | 0 | 0 | — |
| review-created | 291 | 3951 | 2000 | /assets/reviews-c702f79e.js 1158→1216 / 3951B<br>/api/review-create 1098→1153 / 963B<br>/api/review 1220→1275 / 1037B |
| claim-p021 | 320 | 0 | 2146 | /api/review-claim 1452→1509 / 1037B<br>/api/review 1516→1570 / 1109B |
| retest-p021 | 511 | 1892 | 3168 | /assets/register-fb0a36b5.js 1698→1755 / 1892B<br>/api/details 1758→1811 / 695B<br>/api/history 1758→1814 / 559B<br>/api/reading 1982→2043 / 553B<br>/api/details 2049→2102 / 694B<br>/api/history 2049→2104 / 667B |
| reopen-after-retest | 139 | 0 | 797 | /api/overview 2225→2280 / 797B |
| pin-anchor | 264 | 0 | 1722 | /api/reviews 2375→2430 / 513B<br>/api/review 2491→2545 / 1209B |
| complete-p021 | 252 | 0 | 2543 | /api/review-complete 2630→2688 / 1188B<br>/api/review 2693→2746 / 1355B |
| sign-p021 | 568 | 1430 | 3618 | /assets/check-b793da55.js 2862→2917 / 1430B<br>/api/details 2919→2974 / 694B<br>/api/inspect 2919→2977 / 585B<br>/api/sign 3187→3248 / 1057B<br>/api/details 3255→3309 / 697B<br>/api/inspect 3255→3311 / 585B |
| basis-fact | 320 | 0 | 1907 | /api/reading 3435→3524 / 522B<br>/api/review 3574→3637 / 1385B |
| reconfirm-p022 | 341 | 0 | 2815 | /api/review-reconfirm 3832→3898 / 1313B<br>/api/review 3913→3970 / 1502B |
| claim-p022 | 331 | 0 | 2839 | /api/review-claim 4148→4208 / 1324B<br>/api/review 4215→4270 / 1515B |
| complete-p022 | 306 | 0 | 2963 | /api/review-complete 4471→4532 / 1388B<br>/api/review 4537→4595 / 1575B |
| verify-original-number | 351 | 2259 | 2022 | /assets/archive-40a918e3.js 4750→4808 / 2259B<br>/api/archive 4811→4864 / 488B<br>/api/decision 4866→4920 / 963B<br>/api/evidence 4942→4996 / 571B |

## 全量请求时间线

| path | start | end | duration | encoded B | transfer B | status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| /assets/main-22d8ae26.js | 69 | 131 | 62 | 2918 | 3218 | 200 |
| /assets/overview-7a95be39.js | 155 | 213 | 58 | 3874 | 4174 | 200 |
| /api/overview?metric=thickness&scope=cohort | 219 | 274 | 55 | 501 | 801 | 200 |
| /api/reviews | 480 | 534 | 55 | 14 | 314 | 200 |
| /assets/chart-90358b36.js | 574 | 630 | 57 | 1903 | 2203 | 200 |
| /api/archive?id=P-021 | 633 | 687 | 54 | 134 | 434 | 200 |
| /api/distribution?id=P-021&metric=thickness | 694 | 748 | 54 | 135 | 435 | 200 |
| /api/overview?metric=thickness&scope=cohort | 825 | 880 | 55 | 501 | 801 | 200 |
| /api/review-create | 1098 | 1153 | 55 | 663 | 963 | 201 |
| /assets/reviews-c702f79e.js | 1158 | 1216 | 58 | 3651 | 3951 | 200 |
| /api/review?review=JR-0001 | 1220 | 1275 | 55 | 737 | 1037 | 200 |
| /api/review-claim | 1452 | 1509 | 57 | 737 | 1037 | 201 |
| /api/review?review=JR-0001 | 1516 | 1570 | 55 | 809 | 1109 | 200 |
| /assets/register-fb0a36b5.js | 1698 | 1755 | 57 | 1592 | 1892 | 200 |
| /api/details?id=P-021 | 1758 | 1811 | 53 | 395 | 695 | 200 |
| /api/history?id=P-021 | 1758 | 1814 | 56 | 259 | 559 | 200 |
| /api/reading | 1982 | 2043 | 61 | 253 | 553 | 201 |
| /api/details?id=P-021 | 2049 | 2102 | 53 | 394 | 694 | 200 |
| /api/history?id=P-021 | 2049 | 2104 | 55 | 367 | 667 | 200 |
| /api/overview?metric=thickness&scope=cohort | 2225 | 2280 | 55 | 497 | 797 | 200 |
| /api/reviews | 2375 | 2430 | 56 | 213 | 513 | 200 |
| /api/review?review=JR-0001 | 2491 | 2545 | 53 | 909 | 1209 | 200 |
| /api/review-complete | 2630 | 2688 | 58 | 888 | 1188 | 201 |
| /api/review?review=JR-0001 | 2693 | 2746 | 53 | 1055 | 1355 | 200 |
| /assets/check-b793da55.js | 2862 | 2917 | 55 | 1130 | 1430 | 200 |
| /api/details?id=P-021 | 2919 | 2974 | 55 | 394 | 694 | 200 |
| /api/inspect?id=P-021 | 2919 | 2977 | 57 | 285 | 585 | 200 |
| /api/sign | 3187 | 3248 | 61 | 757 | 1057 | 201 |
| /api/details?id=P-021 | 3255 | 3309 | 54 | 397 | 697 | 200 |
| /api/inspect?id=P-021 | 3255 | 3311 | 56 | 285 | 585 | 200 |
| /api/reading | 3435 | 3524 | 89 | 222 | 522 | 201 |
| /api/review?review=JR-0001 | 3574 | 3637 | 63 | 1085 | 1385 | 200 |
| /api/review-reconfirm | 3832 | 3898 | 66 | 1013 | 1313 | 201 |
| /api/review?review=JR-0001 | 3913 | 3970 | 57 | 1202 | 1502 | 200 |
| /api/review-claim | 4148 | 4208 | 60 | 1024 | 1324 | 201 |
| /api/review?review=JR-0001 | 4215 | 4270 | 55 | 1215 | 1515 | 200 |
| /api/review-complete | 4471 | 4532 | 61 | 1088 | 1388 | 201 |
| /api/review?review=JR-0001 | 4537 | 4595 | 58 | 1275 | 1575 | 200 |
| /assets/archive-40a918e3.js | 4750 | 4808 | 58 | 1959 | 2259 | 200 |
| /api/archive?id=P-021 | 4811 | 4864 | 53 | 188 | 488 | 200 |
| /api/decision?id=P-021&number=1 | 4866 | 4920 | 54 | 663 | 963 | 200 |
| /api/evidence?id=P-021&number=1&reading=7 | 4942 | 4996 | 55 | 271 | 571 | 200 |
| /api/review?review=JR-0001 | 5063 | 5120 | 57 | 1275 | 1575 | 200 |

## 办理结果

```json
{
  "reviewId": "JR-0001",
  "p21Retest": 10,
  "p21NewDecision": 2,
  "p22FactRetest": 7,
  "budgetSegment": "overview-locate",
  "timeline": "2026-12-10 09:00:00 UTCP-021 复核项随联合复核 JR-0001 发出2026-12-10 09:00:00 UTCP-021 由 甲线 · 北侧加工组工位（认领人 沈工位）认领，承接锁定证据2026-12-10 09:00:00 UTCP-021 完成复测与核对（补测 #10）2026-12-10 09:00:00 UTCP-022 复核项随联合复核 JR-0001 发出2026-12-10 09:00:00 UTCP-022 由 乙线 · 南侧加工组工位（认领人 罗工位）认领，承接锁定证据2026-12-10 09:00:00 UTCP-022 经复盘员 林岚 重新确认（依据已变化）2026-12-10 09:00:00 UTCP-022 完成复测与核对（补测 #7）"
}
```
