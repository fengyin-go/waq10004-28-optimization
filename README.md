# 生态监测台

生态监测站记录野外样方数据，沿样线核对比对植被覆盖与物种分布。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 监测样地 | `plot` | 监测样地 | 样地编号、样地类型、所在区域 |
| 植被样方 | `quadrat` | 植被样方 | 样方编号、植被类型、盖度 |
| 土壤剖面 | `soil` | 土壤剖面 | 剖面编号、土层深度、土壤类型 |
| 水样记录 | `watersample` | 水样记录 | 采样点编号、pH值、溶解氧 |
| 空气质量 | `airquality` | 空气质量 | 监测站点、污染物、浓度值 |
| 动物观测 | `wildlife` | 动物观测 | 物种名称、个体数量、活动类型 |
| 物候记录 | `phenology` | 物候记录 | 物种名称、物候阶段、记录日期 |
| 冠层覆盖 | `canopy` | 冠层覆盖 | 观测点编号、覆盖类型、郁闭度 |
| 凋落物 | `litter` | 凋落物 | 收集器编号、干重、收集日期 |
| 根系采样 | `root` | 根系采样 | 采样深度、根生物量、采样日期 |
| 昆虫诱捕 | `insect` | 昆虫诱捕 | 诱捕器编号、诱捕方式、捕获数量 |
| 鸟类调查 | `bird` | 鸟类调查 | 调查样线、鸟种名称、遇见数量 |
| 两栖调查 | `amphibian` | 两栖调查 | 调查水体、物种名称、数量统计 |
| 栖息地评估 | `habitat` | 栖息地评估 | 评估区域、栖息地类型、质量等级 |
| 干扰记录 | `disturbance` | 干扰记录 | 干扰类型、影响面积、发生日期 |
| 恢复样地 | `restoration` | 恢复样地 | 恢复措施、实施年份、覆盖面积 |
| 碳储量 | `carbon` | 碳储量 | 碳库类型、碳密度、估算方法 |
| 年度汇总 | `summary` | 年度汇总 | 汇总年份、监测指标、汇总人员 |

## 昆虫诱捕：跨期检索与归还托管

`昆虫诱捕`（`/insect`）在通用工作台之外提供跨期回收档案页 `src/views/insect/InsectArchiveView.vue`：

- 播种档案含 **3200 条回收记录**（`src/domain/insect-archive.ts` 确定性生成），其中内置两组关键样例：
  - `H-3206`：三个回收轮次 `CUST-H3206-R1/R2/R3`，第一轮原回收登记为「已撤回」，末条历史（2026-04-08，`CUST-H3206-R3`）仍可按原回收日期定位；
  - `T-28`：两个相邻周的独立归还申请——上周件 `CUST-T28-W1`（采样窗口 2026-04-06～04-12，核对日 04-12，入库秤单 6 克签章可核，具名复称人陆衡）与本周补报件 `CUST-T28-W2`（采样日 2026-04-13，仍待接收）。
- 同一诱捕器编号的每个轮次都有**独立归还托管凭据**，行以 `id + 凭据` 唯一标识，检索结果按编号分组、按轮次/原回收日期排序，不会仅凭编号互相替换。
- 性能：档案表**分页渲染**（默认每页 50 条，可选 20/50/100），1280×800 冷开 3200 条时首屏数据行恒为 50（验收上限 105）；筛选与分页都在内存数据层完成，导出 `昆虫诱捕清单.csv` 覆盖当前命中的**全部轮次**（不受分页限制，含原回收日期、归还日期、轮次、凭据、秤单与去向列）。
- 旧交接页 `/insect/round/:id`（`src/views/insect/HandoverView.vue`，`:id` 也接受凭据编号）保留旧班、原回收/归还日期、保管人、后续去向、同编号轮次与交接轨迹。
- 栖息地评估 `/habitat`（`src/views/habitat/HabitatReceptionView.vue`）是托管凭据接收台：凭据核验（裸编号命中多轮时必须选择具体轮次）、采样日窗口核对（04-12 通过、04-13 凭上周凭据被拒绝且不写改上周签收日期）、入账台账。
- 共享办理组件 `src/components/CustodyPanel.vue` 实现状态机（纯逻辑在 `src/domain/insect-archive.ts`）：
  `待接收 → 待裁决 → 已结案·原秤单入账（仅入账秤单克重，6 克）`
  或 `待裁决 → 待复称 → 已转交复称人（具名领取，有效领件号）→ 已结案·新秤单核销`。
  领件生效后旧秤单销账被领域规则拒绝；原单结案后具名复称人的领取被关闭。
- 所有写操作经 `src/api/insect-archive-service.ts` → `local-store.updateRows` 做「以 localStorage 最新内容为准」的同步读-改-写；`local-store` 监听 `storage`/`pageshow` 并提供 `subscribeStore`，`src/composables/useStoreSync.ts` 让多个标签页/重开页面实时反映同一次授权结论。

领域规则单测：`frontend/tests/insect-archive.test.ts`（`npm test`）。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `eco-monitor:entries` 这一项，或调用 `resetModule(模块)`。
