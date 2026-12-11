/**
 * 昆虫诱捕 · 跨期回收档案领域逻辑。
 *
 * 同一个诱捕器编号在不同回收轮次里对应不同的实物箱与独立的「归还托管凭据」，
 * 不能仅凭编号替换行。本模块负责：
 *  - 生成含 3200 条回收记录的跨期档案（内含 H-3206、T-28 两组关键样例）；
 *  - 按编号 / 凭据 / 日期检索、分组、分页；
 *  - 归还托管凭据的接收、原秤单结案、待复称、具名领取、新秤单核销状态机；
 *  - 上周旧凭据的采样日有效期核对（2026-04-06 至 2026-04-12）。
 *
 * 所有函数都是纯数据计算，持久化与跨标签同步在 api / data 层完成。
 */
import type { EntryRow } from '@/data/types'

export const INSECT_KEY = 'insect'
export const ARCHIVE_TOTAL = 3200
export const DEFAULT_PAGE_SIZE = 50

/** 跨期档案使用的扩展字段键（行本身仍是 EntryRow，额外键挂在同一行上）。 */
export const F = {
  trap: '诱捕器编号',
  method: '诱捕方式',
  count: '捕获数量',
  regNo: '登记编号',
  owner: '负责人',
  version: '生效版本',
  note: '附注',
  round: '归还轮次',
  roundSeq: '轮次序号',
  sampleDate: '采样日期',
  window: '采样窗口',
  recoverDate: '原回收日期',
  returnDate: '归还日期',
  shift: '交接班次',
  credential: '归还托管凭据',
  custodyState: '托管状态',
  custodian: '实物保管人',
  slipNo: '秤单编号',
  slipWeight: '秤重克',
  slipSeal: '秤单签章',
  slipState: '秤单状态',
  reweigher: '授权复称人',
  reweighTask: '复称任务状态',
  claimNo: '领件号',
  claimer: '领取人',
  claimTime: '领取时间',
  newSlipNo: '新秤单编号',
  reweighWeight: '复称克重',
  writeOffTime: '核销时间',
  bookedWeight: '入账克重',
  bookedBy: '入账方式',
  bookedTime: '入账时间',
  acceptor: '验收经办人',
  acceptTime: '验收时间',
  destination: '后续去向',
  validFrom: '凭据有效期起',
  validTo: '凭据有效期止',
  trail: '交接轨迹',
  lastMark: '末条标记',
} as const

/** 托管凭据生命周期状态。 */
export const CST = {
  PENDING: '待接收',
  DECIDING: '待裁决',
  SLIP_CLOSED: '已结案·原秤单入账',
  REWEIGH_PENDING: '待复称',
  TRANSFERRED: '已转交复称人',
  WRITTEN_OFF: '已结案·新秤单核销',
} as const

/** 具名复称任务状态。 */
export const TASK = {
  NONE: '无',
  AUTHORIZED: '已具名授权·待裁决',
  WAIT_CLAIM: '待具名复称人领取',
  CLAIMED: '已领取（有效领件）',
  DONE: '已完成核销',
  CLOSED: '已关闭（原秤单结案）',
} as const

export const ANCHOR_CREDENTIALS = [
  'CUST-H3206-R1',
  'CUST-H3206-R2',
  'CUST-H3206-R3',
  'CUST-T28-W1',
  'CUST-T28-W2',
] as const

export const T28_LAST_WEEK_CREDENTIAL = 'CUST-T28-W1'
export const T28_THIS_WEEK_CREDENTIAL = 'CUST-T28-W2'
export const T28_LAST_WINDOW_FROM = '2026-04-06'
export const T28_LAST_WINDOW_TO = '2026-04-12'
export const T28_LAST_SAMPLE_DATE = '2026-04-12'
export const T28_THIS_SAMPLE_DATE = '2026-04-13'
export const AUTHORIZED_REWEIGHER = '陆衡'
export const LAST_WEEK_SLIP_WEIGHT = 6

export interface TrailEvent {
  at: string
  text: string
}

export interface ArchiveQuery {
  trap?: string
  credential?: string
  date?: string
  keyword?: string
}

export interface PageSlice<T> {
  items: T[]
  page: number
  pageSize: number
  pageCount: number
  total: number
}

export type CustodyActionInput =
  | { kind: 'receive'; operator?: string }
  | { kind: 'settleSlip'; operator?: string }
  | { kind: 'routeReweigh'; operator?: string }
  | { kind: 'claim'; claimant?: string }
  | { kind: 'submitReweigh'; newSlipNo: string; weightGrams: number; operator?: string }

export interface CustodyResult {
  ok: boolean
  message: string
  rows: EntryRow[]
  round?: EntryRow
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

export function txt(row: EntryRow | null | undefined, key: string): string {
  if (!row) return ''
  const value = row[key]
  return value === null || value === undefined ? '' : String(value)
}

export function num(row: EntryRow | null | undefined, key: string): number {
  if (!row) return 0
  const value = row[key]
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = Number(String(value ?? '').trim())
  return Number.isFinite(parsed) ? parsed : 0
}

function pad(value: number, length = 4): string {
  return String(value).padStart(length, '0')
}

export function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

export function nowStamp(date: Date = new Date()): string {
  return `${formatDate(date)} ${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}`
}

/** 确定性伪随机，保证每次播种的 3200 条档案一致。 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function readTrail(row: EntryRow): TrailEvent[] {
  const raw = txt(row, F.trail)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as TrailEvent[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function withTrail(row: EntryRow, events: TrailEvent[]): EntryRow {
  return { ...row, [F.trail]: JSON.stringify(events) }
}

function appendEvent(row: EntryRow, text: string, at: string): EntryRow {
  const events = readTrail(row)
  events.push({ at, text })
  return withTrail(row, events)
}

/* ------------------------------------------------------------------ */
/* 档案播种：3200 条回收记录 + H-3206 / T-28 关键轮次                  */
/* ------------------------------------------------------------------ */

const METHODS = ['马氏网诱捕', '诱光灯诱捕', '醋饵诱捕', '信息素诱捕器']
const SHIFTS = ['白班·梁屿', '夜班·宋启', '早班·秦禾', '中班·高砚']
const KEEPERS = ['站点托管柜·秦禾', '标本柜·沈砚', '站点库房·陆衡']
const DESTINATIONS = ['昆虫标本库 A 柜', '标本室归档架', '移交监测中心标本台', '季后归档冷库']
const OWNERS = ['梁屿', '宋启', '秦禾', '高砚', '沈砚', '祁舟']

type RoundDraft = Partial<EntryRow> & Record<string, string | number | boolean>

function baseRound(draft: RoundDraft): EntryRow {
  return { ...draft, id: Number(draft.id ?? 0) } as EntryRow
}

/** H-3206：同一编号的三个回收轮次，各有独立凭据；第一轮是已撤回登记。 */
function h3206Anchors(): EntryRow[] {
  const common = {
    [F.trap]: 'H-3206',
    [F.method]: '马氏网诱捕',
    [F.count]: 42,
    [F.owner]: '梁屿（H-3206 原回收当班）',
    [F.reweigher]: '',
    [F.reweighTask]: TASK.NONE,
  }

  const r1 = baseRound({
    id: 3196,
    status: '已撤回',
    pending: false,
    abnormal: true,
    ...common,
    [F.count]: 42,
    [F.regNo]: 'IC-H3206-R1',
    [F.version]: '2026-W09·第1轮',
    [F.note]:
      '原回收 H-3206 登记因重复建档已撤回；但实物归还与归还托管凭据链仍然有效。同一编号的不同回收轮次有独立凭据，不可仅凭编号替换行。',
    [F.round]: '第1轮·原回收（登记已撤回）',
    [F.roundSeq]: 1,
    [F.sampleDate]: '2026-03-02',
    [F.window]: '',
    [F.recoverDate]: '2026-03-02',
    [F.returnDate]: '2026-03-03',
    [F.shift]: '原班·白班 梁屿',
    [F.credential]: 'CUST-H3206-R1',
    [F.custodyState]: CST.SLIP_CLOSED,
    [F.custodian]: '昆虫标本库·沈砚（已入库）',
    [F.slipNo]: 'SCALE-H3206-R1-18G',
    [F.slipWeight]: 18,
    [F.slipSeal]: '签章可核（入库章）',
    [F.slipState]: '原件在档',
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: 18,
    [F.bookedBy]: '原签章秤单',
    [F.bookedTime]: '2026-03-03 09:40',
    [F.acceptor]: '秦禾',
    [F.acceptTime]: '2026-03-03 09:20',
    [F.destination]: '昆虫标本库 A-12 柜（旧班交接可查）',
    [F.validFrom]: '2026-03-02',
    [F.validTo]: '2026-03-03',
    [F.lastMark]: '',
    [F.trail]: JSON.stringify([
      { at: '2026-03-02 17:10', text: 'H-3206 原回收，原回收日期 2026-03-02，原班白班梁屿。' },
      { at: '2026-03-03 09:20', text: '原班办理归还托管，签发独立凭据 CUST-H3206-R1，保管人秦禾核对入库。' },
      { at: '2026-03-03 09:40', text: '入库秤单 SCALE-H3206-R1-18G 称重 18 克，签章可核，按原单入账。' },
      { at: '2026-03-05 11:00', text: '原回收登记 IC-H3206-R1 因重复建档撤回（status=已撤回），托管与去向记录保留。' },
      { at: '2026-03-06 15:30', text: '后续去向：昆虫标本库 A-12 柜，经办人沈砚。' },
    ] satisfies TrailEvent[]),
  })

  const r2 = baseRound({
    id: 3197,
    status: '已确认',
    pending: false,
    abnormal: false,
    ...common,
    [F.count]: 31,
    [F.regNo]: 'IC-H3206-R2',
    [F.version]: '2026-W12·第2轮',
    [F.note]: 'H-3206 第二个回收轮次，独立凭据 CUST-H3206-R2，与第1轮不得互相替换。',
    [F.round]: '第2轮',
    [F.roundSeq]: 2,
    [F.sampleDate]: '2026-03-23',
    [F.window]: '',
    [F.recoverDate]: '2026-03-23',
    [F.returnDate]: '2026-03-24',
    [F.shift]: '中班·高砚',
    [F.credential]: 'CUST-H3206-R2',
    [F.custodyState]: CST.SLIP_CLOSED,
    [F.custodian]: '昆虫标本库·沈砚（已入库）',
    [F.slipNo]: 'SCALE-H3206-R2-22G',
    [F.slipWeight]: 22,
    [F.slipSeal]: '签章可核（入库章+经手章）',
    [F.slipState]: '原件在档',
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: 22,
    [F.bookedBy]: '原签章秤单',
    [F.bookedTime]: '2026-03-24 10:05',
    [F.acceptor]: '秦禾',
    [F.acceptTime]: '2026-03-24 09:50',
    [F.destination]: '昆虫标本库 A-12 柜',
    [F.validFrom]: '2026-03-23',
    [F.validTo]: '2026-03-24',
    [F.lastMark]: '',
    [F.trail]: JSON.stringify([
      { at: '2026-03-23 16:40', text: 'H-3206 第2轮回收，原回收日期 2026-03-23，中班高砚。' },
      { at: '2026-03-24 09:50', text: '归还托管，签发凭据 CUST-H3206-R2。' },
      { at: '2026-03-24 10:05', text: '秤单 22 克签章可核，入账并移交标本库 A-12。' },
    ] satisfies TrailEvent[]),
  })

  const r3 = baseRound({
    id: 3198,
    status: '已确认',
    pending: false,
    abnormal: false,
    ...common,
    [F.count]: 17,
    [F.regNo]: 'IC-H3206-R3',
    [F.version]: '2026-W15·第3轮',
    [F.note]: 'H-3206 检索结果中的末条历史，仍可按原回收日期 2026-04-08 定位；独立凭据 CUST-H3206-R3。',
    [F.round]: '第3轮·末条历史',
    [F.roundSeq]: 3,
    [F.sampleDate]: '2026-04-08',
    [F.window]: '',
    [F.recoverDate]: '2026-04-08',
    [F.returnDate]: '2026-04-09',
    [F.shift]: '早班·秦禾',
    [F.credential]: 'CUST-H3206-R3',
    [F.custodyState]: CST.SLIP_CLOSED,
    [F.custodian]: '昆虫标本库·沈砚（已入库）',
    [F.slipNo]: 'SCALE-H3206-R3-15G',
    [F.slipWeight]: 15,
    [F.slipSeal]: '签章可核（入库章）',
    [F.slipState]: '原件在档',
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: 15,
    [F.bookedBy]: '原签章秤单',
    [F.bookedTime]: '2026-04-09 08:55',
    [F.acceptor]: '沈砚',
    [F.acceptTime]: '2026-04-09 08:40',
    [F.destination]: '昆虫标本库 A-12 柜（末条历史去向）',
    [F.validFrom]: '2026-04-08',
    [F.validTo]: '2026-04-09',
    [F.lastMark]: '末条历史',
    [F.trail]: JSON.stringify([
      { at: '2026-04-08 17:05', text: 'H-3206 第3轮（末条历史）回收，原回收日期 2026-04-08，早班秦禾。' },
      { at: '2026-04-09 08:40', text: '归还托管，签发独立凭据 CUST-H3206-R3。' },
      { at: '2026-04-09 08:55', text: '秤单 15 克签章可核，入账并移交昆虫标本库 A-12 柜。' },
    ] satisfies TrailEvent[]),
  })

  return [r1, r2, r3]
}

/** T-28：两个相邻周的归还申请，各自独立凭据；上周件带 6 克签章秤单与具名复称授权。 */
function t28Anchors(): EntryRow[] {
  const lastWeek = baseRound({
    id: 3199,
    status: '已确认',
    pending: false,
    abnormal: false,
    [F.trap]: 'T-28',
    [F.method]: '信息素诱捕器',
    [F.count]: 12,
    [F.regNo]: 'IC-T28-W1',
    [F.owner]: '梁屿（上周原班）',
    [F.version]: '2026-W15（上周 04-06～04-12）',
    [F.note]:
      'T-28 两个相邻周归还申请中的上周件：上周原班已实交同号器具，入库秤单 6 克且签章可核。上周交接约定允许带清楚原秤单结算；现场已具名授权陆衡另一人复称，两份办理当班都可执行。上周旧托管凭据只对 2026-04-06 至 2026-04-12 实际采样的 T-28 生效。',
    [F.round]: '上周轮（2026-W15）',
    [F.roundSeq]: 1,
    [F.sampleDate]: T28_LAST_SAMPLE_DATE,
    [F.window]: `${T28_LAST_WINDOW_FROM} 至 ${T28_LAST_WINDOW_TO}`,
    [F.recoverDate]: T28_LAST_SAMPLE_DATE,
    [F.returnDate]: T28_LAST_SAMPLE_DATE,
    [F.shift]: '上周原班·白班（梁屿）',
    [F.credential]: T28_LAST_WEEK_CREDENTIAL,
    [F.custodyState]: CST.PENDING,
    [F.custodian]: '站点托管柜 B-07·保管员秦禾（实物在柜，待栖息地接收时核对）',
    [F.slipNo]: 'SCALE-T28-W1-6G',
    [F.slipWeight]: LAST_WEEK_SLIP_WEIGHT,
    [F.slipSeal]: '签章可核（入库章+经手章）',
    [F.slipState]: '原秤单清楚在档',
    [F.reweigher]: AUTHORIZED_REWEIGHER,
    [F.reweighTask]: TASK.AUTHORIZED,
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: '',
    [F.bookedBy]: '',
    [F.bookedTime]: '',
    [F.acceptor]: '',
    [F.acceptTime]: '',
    [F.destination]: '待栖息地评估凭上周旧凭据实际接收',
    [F.validFrom]: T28_LAST_WINDOW_FROM,
    [F.validTo]: T28_LAST_WINDOW_TO,
    [F.lastMark]: '上周件',
    [F.trail]: JSON.stringify([
      { at: '2026-04-06 起', text: 'T-28 上周轮采样窗口 2026-04-06 至 2026-04-12，实际采样核对日 2026-04-12。' },
      { at: '2026-04-12 16:20', text: '上周原班梁屿实交同号器具 T-28 一箱，箱体编号与标签核对一致。' },
      { at: '2026-04-12 16:45', text: '入库秤单 SCALE-T28-W1-6G：称重 6 克，入库章与经手章签章可核。' },
      { at: '2026-04-12 17:00', text: '按上周交接约定，允许凭清楚原秤单结算；现场具名授权陆衡为复称人，两份办理当班均可执行。' },
      { at: '2026-04-12 17:10', text: '签发独立归还托管凭据 CUST-T28-W1，实物入托管柜 B-07，保管人秦禾；等待栖息地实际接收裁决。' },
    ] satisfies TrailEvent[]),
  })

  const thisWeek = baseRound({
    id: 3200,
    status: '待确认',
    pending: true,
    abnormal: false,
    [F.trap]: 'T-28',
    [F.method]: '信息素诱捕器',
    [F.count]: 9,
    [F.regNo]: 'IC-T28-W2',
    [F.owner]: '本周补报·祁舟',
    [F.version]: '2026-W16（本周 04-13 起）',
    [F.note]:
      '本周补报发生的另一箱，箱体同样贴着 T-28 标签；与上周轮次是两个相邻周的独立归还申请，持有独立凭据 CUST-T28-W2，不能用上周凭据入账。本周另一箱仍待实际接收。',
    [F.round]: '本周补报轮（2026-W16）',
    [F.roundSeq]: 2,
    [F.sampleDate]: T28_THIS_SAMPLE_DATE,
    [F.window]: '2026-04-13 至 2026-04-19',
    [F.recoverDate]: T28_THIS_SAMPLE_DATE,
    [F.returnDate]: T28_THIS_SAMPLE_DATE,
    [F.shift]: '本周补报班·祁舟',
    [F.credential]: T28_THIS_WEEK_CREDENTIAL,
    [F.custodyState]: CST.PENDING,
    [F.custodian]: '站点托管柜 B-08·保管员秦禾（补报箱待接）',
    [F.slipNo]: '',
    [F.slipWeight]: '',
    [F.slipSeal]: '',
    [F.slipState]: '尚无入库秤单（本周补报，待接收）',
    [F.reweigher]: '',
    [F.reweighTask]: TASK.NONE,
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: '',
    [F.bookedBy]: '',
    [F.bookedTime]: '',
    [F.acceptor]: '',
    [F.acceptTime]: '',
    [F.destination]: '待接（本周另一箱）',
    [F.validFrom]: '2026-04-13',
    [F.validTo]: '2026-04-19',
    [F.lastMark]: '本周件',
    [F.trail]: JSON.stringify([
      { at: '2026-04-13 09:30', text: '本周补报：另一箱同样贴着 T-28 标签，采样日 2026-04-13，属本周窗口。' },
      { at: '2026-04-13 10:00', text: '提交相邻周归还申请，签发独立凭据 CUST-T28-W2，入托管柜 B-08，保管人秦禾。' },
      { at: '2026-04-13 10:05', text: '尚未办理实际接收，亦无入库秤单；不得套用上周 CUST-T28-W1 的 6 克批准。' },
    ] satisfies TrailEvent[]),
  })

  return [lastWeek, thisWeek]
}

/** 生成 3200 条回收记录（5 条关键锚点 + 3195 条跨期档案）。 */
export function buildInsectArchive(): EntryRow[] {
  const anchors = [...h3206Anchors(), ...t28Anchors()]
  const rand = mulberry32(20260413)
  const base = new Date(2026, 0, 5)
  const fillers: EntryRow[] = []

  for (let i = 0; i < ARCHIVE_TOTAL - anchors.length; i += 1) {
    const id = i + 1
    const family = i % 4
    const trap =
      family === 0
        ? `H-${4000 + (i % 900)}`
        : family === 1
          ? `T-${2000 + (i % 700)}`
          : family === 2
            ? `M-${100 + (i % 900)}`
            : `L-${3000 + (i % 500)}`
    const roundSeq = 1 + (i % 5)
    const offsetDays = Math.floor(rand() * 118)
    const recover = new Date(base)
    recover.setDate(recover.getDate() + offsetDays)
    const returned = new Date(recover)
    returned.setDate(returned.getDate() + 1)
    const recoverDate = formatDate(recover)
    const returnDate = formatDate(returned)

    const roll = rand()
    const status = roll < 0.78 ? '已确认' : roll < 0.9 ? '待确认' : roll < 0.96 ? '已撤回' : '草稿'
    const weight = 2 + Math.floor(rand() * 48)
    const credential = `CUST-2026-${pad(10000 + i, 5)}`
    const slipNo = `SC-${pad(2026000 + i, 7)}`
    const owner = OWNERS[i % OWNERS.length]
    const keeper = KEEPERS[i % KEEPERS.length]
    const destination = DESTINATIONS[i % DESTINATIONS.length]
    const bookedAt = `${returnDate} ${pad(9 + (i % 8), 2)}:${pad((i * 7) % 60, 2)}`

    const row: EntryRow = {
      id,
      status,
      pending: status === '草稿' || status === '待确认',
      abnormal: status === '已撤回',
      [F.trap]: trap,
      [F.method]: METHODS[i % METHODS.length],
      [F.count]: 5 + Math.floor(rand() * 120),
      [F.regNo]: `IC-${pad(1000 + i, 5)}`,
      [F.owner]: owner,
      [F.version]: `2026 跨期档案·第${roundSeq}轮`,
      [F.note]: `跨期回收记录 ${i + 1}：${trap} 第${roundSeq}轮，独立托管凭据 ${credential}。`,
      [F.round]: `第${roundSeq}轮`,
      [F.roundSeq]: roundSeq,
      [F.sampleDate]: recoverDate,
      [F.window]: '',
      [F.recoverDate]: recoverDate,
      [F.returnDate]: returnDate,
      [F.shift]: SHIFTS[i % SHIFTS.length],
      [F.credential]: credential,
      [F.custodyState]: CST.SLIP_CLOSED,
      [F.custodian]: `${keeper}（已入库）`,
      [F.slipNo]: slipNo,
      [F.slipWeight]: weight,
      [F.slipSeal]: '签章可核',
      [F.slipState]: '原件在档',
      [F.reweigher]: '',
      [F.reweighTask]: TASK.NONE,
      [F.claimNo]: '',
      [F.claimer]: '',
      [F.claimTime]: '',
      [F.newSlipNo]: '',
      [F.reweighWeight]: '',
      [F.writeOffTime]: '',
      [F.bookedWeight]: weight,
      [F.bookedBy]: '原签章秤单',
      [F.bookedTime]: bookedAt,
      [F.acceptor]: owner,
      [F.acceptTime]: `${returnDate} 09:${pad((i * 3) % 60, 2)}`,
      [F.destination]: destination,
      [F.validFrom]: recoverDate,
      [F.validTo]: returnDate,
      [F.lastMark]: '',
      [F.trail]: JSON.stringify([
        { at: `${recoverDate} 17:00`, text: `${trap} 第${roundSeq}轮回收，原回收日期 ${recoverDate}。` },
        { at: `${returnDate} 09:10`, text: `归还托管，签发凭据 ${credential}，保管人核对。` },
        { at: bookedAt, text: `秤单 ${slipNo} 称重 ${weight} 克签章可核，按原单入账，去向：${destination}。` },
      ] satisfies TrailEvent[]),
    }
    fillers.push(row)
  }

  // 锚点放在数组前部，便于直接定位；检索与展示一律走排序/分页。
  return [...anchors, ...fillers]
}

/* ------------------------------------------------------------------ */
/* 检索 / 分组 / 分页                                                  */
/* ------------------------------------------------------------------ */

function matchesQuery(row: EntryRow, query: ArchiveQuery): boolean {
  if (query.trap && !txt(row, F.trap).includes(query.trap.trim())) return false
  if (
    query.credential &&
    !txt(row, F.credential).toLowerCase().includes(query.credential.trim().toLowerCase())
  ) {
    return false
  }
  if (query.date) {
    const wanted = query.date.trim()
    const dates = [txt(row, F.recoverDate), txt(row, F.sampleDate), txt(row, F.returnDate)]
    if (!dates.some((d) => d.includes(wanted))) return false
  }
  if (query.keyword && query.keyword.trim()) {
    const kw = query.keyword.trim().toLowerCase()
    const haystack = Object.values(row)
      .filter((value): value is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof value))
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(kw)) return false
  }
  return true
}

/** 同编号轮次按轮次序号 / 原回收日期升序，末条历史排在最后。 */
export function compareRounds(a: EntryRow, b: EntryRow): number {
  const trapA = txt(a, F.trap)
  const trapB = txt(b, F.trap)
  if (trapA !== trapB) return trapA < trapB ? -1 : 1
  const seqA = num(a, F.roundSeq)
  const seqB = num(b, F.roundSeq)
  if (seqA !== seqB) return seqA - seqB
  return txt(a, F.recoverDate).localeCompare(txt(b, F.recoverDate))
}

export function queryArchive(rows: EntryRow[], query: ArchiveQuery = {}): EntryRow[] {
  return rows.filter((row) => matchesQuery(row, query)).sort(compareRounds)
}

export function roundsForTrap(rows: EntryRow[], trapCode: string): EntryRow[] {
  return queryArchive(rows, { trap: trapCode })
}

export function findRound(
  rows: EntryRow[],
  key: string | number | undefined | null,
): EntryRow | undefined {
  if (key === undefined || key === null || key === '') return undefined
  const keyText = String(key)
  return rows.find(
    (row) =>
      String(row.id) === keyText ||
      txt(row, F.credential) === keyText ||
      txt(row, F.regNo) === keyText ||
      txt(row, F.trap) === keyText,
  )
}

export function paginate<T>(items: T[], page: number, pageSize: number): PageSlice<T> {
  const size = Math.max(1, Math.floor(pageSize) || DEFAULT_PAGE_SIZE)
  const pageCount = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
  return {
    items: items.slice((current - 1) * size, current * size),
    page: current,
    pageSize: size,
    pageCount,
    total: items.length,
  }
}

export function isActiveCustody(row: EntryRow): boolean {
  const state = txt(row, F.custodyState)
  return state === CST.PENDING || state === CST.DECIDING || state === CST.REWEIGH_PENDING || state === CST.TRANSFERRED
}

export interface LedgerEntry {
  row: EntryRow
  credential: string
  trap: string
  round: string
  weight: number
  method: string
  bookedTime: string
  acceptor: string
}

export function ledgerEntries(rows: EntryRow[]): LedgerEntry[] {
  return rows
    .filter((row) => num(row, F.bookedWeight) > 0)
    .map((row) => ({
      row,
      credential: txt(row, F.credential),
      trap: txt(row, F.trap),
      round: txt(row, F.round),
      weight: num(row, F.bookedWeight),
      method: txt(row, F.bookedBy),
      bookedTime: txt(row, F.bookedTime),
      acceptor: txt(row, F.acceptor),
    }))
    .sort((a, b) => b.bookedTime.localeCompare(a.bookedTime))
}

/* ------------------------------------------------------------------ */
/* 采样日有效期核对                                                     */
/* ------------------------------------------------------------------ */

export interface WindowCheck {
  ok: boolean
  message: string
}

/**
 * 核对某凭据在指定采样日是否有效。
 * 上周 CUST-T28-W1 的有效期为 2026-04-06 ~ 2026-04-12：
 *  4 月 12 日件可凭上周凭据办理；4 月 13 日件属于本周，必须拒绝且不得改写原签收日期。
 */
export function checkSamplingWindow(row: EntryRow, samplingDate: string): WindowCheck {
  const date = samplingDate.trim()
  const credential = txt(row, F.credential)
  const from = txt(row, F.validFrom)
  const to = txt(row, F.validTo)
  const trap = txt(row, F.trap)

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, message: '请选择有效的采样日期（YYYY-MM-DD）后再核对。' }
  }
  if (from && to) {
    if (date < from || date > to) {
      return {
        ok: false,
        message:
          `采样日 ${date} 不在凭据 ${credential}（${trap}）的托管有效期 ${from} 至 ${to} 内：` +
          `${date} 的 T-28 属于相邻周的另一件，不能用上周批准入账；上周原签收日期 ${T28_LAST_SAMPLE_DATE} 保持不变。`,
      }
    }
    return {
      ok: true,
      message: `采样日 ${date} 在凭据 ${credential} 的有效期 ${from} 至 ${to} 内，可凭该凭据办理实际接收与结算。`,
    }
  }
  const anchorDate = txt(row, F.sampleDate) || txt(row, F.recoverDate)
  if (date === anchorDate) {
    return { ok: true, message: `采样日 ${date} 与凭据 ${credential} 对应回收件一致，可办理接收。` }
  }
  return {
    ok: false,
    message: `采样日 ${date} 与凭据 ${credential} 对应采样日 ${anchorDate} 不一致，不能凭该凭据办理。`,
  }
}

/* ------------------------------------------------------------------ */
/* 托管状态机（纯函数；失败时返回原行数组，不落任何改动）               */
/* ------------------------------------------------------------------ */

function fail(rows: EntryRow[], round: EntryRow | undefined, message: string): CustodyResult {
  return { ok: false, message, rows, round }
}

function succeed(rows: EntryRow[], round: EntryRow, message: string): CustodyResult {
  return { ok: true, message, rows, round }
}

/**
 * 在一轮回收行上执行托管动作。所有跨标签页并发最终都走到这里的同步校验：
 * 先到的有效领件 / 结案结论会让后到的旧秤单销账被拒绝。
 */
export function applyCustodyAction(
  sourceRows: EntryRow[],
  roundKey: string | number,
  action: CustodyActionInput,
  at: Date = new Date(),
): CustodyResult {
  const stamp = nowStamp(at)
  const index = sourceRows.findIndex((row) => {
    const key = String(roundKey)
    return String(row.id) === key || txt(row, F.credential) === key || txt(row, F.regNo) === key
  })
  if (index < 0) return fail(sourceRows, undefined, `没有找到凭据或回收轮次：${String(roundKey)}`)

  const rows = sourceRows.map((row) => ({ ...row }))
  let round = rows[index]
  const state = txt(round, F.custodyState)
  const credential = txt(round, F.credential)
  const trap = txt(round, F.trap)
  const operator = action.kind === 'claim' ? '' : (action.operator ?? '').trim() || '接班员'

  const ensureReceived = (): EntryRow => {
    let current = round
    if (txt(current, F.custodyState) === CST.PENDING) {
      current = {
        ...current,
        [F.custodyState]: CST.DECIDING,
        [F.acceptor]: operator,
        [F.acceptTime]: stamp,
      }
      current = appendEvent(
        current,
        `经办人「${operator}」先核对实物保管人（${txt(current, F.custodian) || '未登记'}），完成实际接收。`,
        stamp,
      )
      rows[index] = current
      round = current
    }
    return current
  }

  switch (action.kind) {
    case 'receive': {
      if (state !== CST.PENDING) {
        return fail(rows, round, `该凭据已完成实际接收，当前托管状态为「${state}」，无需重复提交验收。`)
      }
      const updated = appendEvent(
        {
          ...round,
          [F.custodyState]: CST.DECIDING,
          [F.acceptor]: operator,
          [F.acceptTime]: stamp,
        },
        `接班人「${operator}」提交同一次上周验收：已查清实物由 ${txt(round, F.custodian) || '保管人'} 保管，确认实际接收。`,
        stamp,
      )
      rows[index] = updated
      return succeed(rows, updated, `已核对实物保管人并完成实际接收（凭据 ${credential}），请选择结案方式。`)
    }

    case 'settleSlip': {
      if (state === CST.SLIP_CLOSED || state === CST.WRITTEN_OFF) {
        return fail(rows, round, `凭据 ${credential} 已结案（${state}），不能重复销账。`)
      }
      if (state === CST.TRANSFERRED) {
        return fail(
          rows,
          round,
          `复称有效领件已生效（领件号 ${txt(round, F.claimNo) || '—'}，领取人 ${txt(round, F.claimer) || AUTHORIZED_REWEIGHER}），` +
            `该箱已转交，接班员只能查「已转交」，不能另用旧秤单销账；须等该箱归还并交回新秤单后核销。`,
        )
      }
      if (state === CST.REWEIGH_PENDING) {
        return fail(rows, round, `原秤单已列为待复称，不能再沿原秤单结案；请由具名复称人领取该箱。`)
      }

      const current = ensureReceived()
      const weight = num(current, F.slipWeight)
      const seal = txt(current, F.slipSeal)
      const slipNo = txt(current, F.slipNo)
      if (weight <= 0) {
        return fail(rows, current, '缺少清楚的入库秤单重量，不能凭原秤单结案；请改走「列为待复称」。')
      }
      if (!seal.includes('可核') && !seal.includes('核验')) {
        return fail(rows, current, '入库秤单签章不可核，不能凭原秤单结算。')
      }

      const updated = appendEvent(
        {
          ...current,
          [F.custodyState]: CST.SLIP_CLOSED,
          [F.slipState]: `原秤单 ${slipNo} 清楚签章可核，已据以结案`,
          [F.reweighTask]: TASK.CLOSED,
          [F.bookedWeight]: weight,
          [F.bookedBy]: `原签章秤单（${slipNo}）`,
          [F.bookedTime]: stamp,
          [F.destination]: `已入账 ${weight} 克，器具回库待下一轮`,
        },
        `沿原签章秤单 ${slipNo} 先实际结案：${trap} 本轮只能入账 ${weight} 克；具名授权复称人「${txt(current, F.reweigher) || AUTHORIZED_REWEIGHER}」的同号称量任务关闭，不得再领取。`,
        stamp,
      )
      rows[index] = updated
      return succeed(
        rows,
        updated,
        `已按签章秤单结案：${trap}（${credential}）上周仅入账 ${weight} 克；具名复称人不得再领同号称量任务。`,
      )
    }

    case 'routeReweigh': {
      if (state === CST.SLIP_CLOSED || state === CST.WRITTEN_OFF) {
        return fail(rows, round, `凭据 ${credential} 已按秤单结案，不能再改为待复称。`)
      }
      if (state === CST.TRANSFERRED) {
        return fail(rows, round, `复称领件已生效（${txt(round, F.claimNo)}），该箱已转交，不能重复发起待复称。`)
      }
      if (state === CST.REWEIGH_PENDING) {
        return fail(rows, round, '原秤单已列为待复称，正在等待具名复称人领取。')
      }

      const current = ensureReceived()
      const reweigher = txt(current, F.reweigher) || AUTHORIZED_REWEIGHER
      const updated = appendEvent(
        {
          ...current,
          [F.custodyState]: CST.REWEIGH_PENDING,
          [F.slipState]: `原秤单 ${txt(current, F.slipNo) || '—'} 列为待复称，暂不销账、不入账重量`,
          [F.reweighTask]: TASK.WAIT_CLAIM,
        },
        `将原件（原秤单）列为待复称：具名授权复称人「${reweigher}」必须能领取 ${trap} 这箱；交回秤单并复称后才能核销重量。`,
        stamp,
      )
      rows[index] = updated
      return succeed(
        rows,
        updated,
        `原秤单已列为待复称；具名复称人「${reweigher}」现在可领取${trap}这箱，交回新秤单后才能核销重量。`,
      )
    }

    case 'claim': {
      const claimant = (action.claimant ?? '').trim()
      if (state === CST.TRANSFERRED) {
        return fail(
          rows,
          round,
          `该箱已被「${txt(round, F.claimer) || '具名复称人'}」领取（领件号 ${txt(round, F.claimNo)}，${txt(round, F.claimTime)}），有效领件不可重复发出。`,
        )
      }
      if (state === CST.SLIP_CLOSED || state === CST.WRITTEN_OFF || taskIsClosed(round)) {
        return fail(rows, round, `原秤单已先结案，复称任务已关闭；具名复称人拿不到 ${trap} 上周箱，不能领取同号称量任务。`)
      }
      if (state !== CST.REWEIGH_PENDING || txt(round, F.reweighTask) !== TASK.WAIT_CLAIM) {
        return fail(rows, round, '当前没有处于「待具名复称人领取」的复称任务，请先将原秤单列为待复称。')
      }
      const authorized = txt(round, F.reweigher) || AUTHORIZED_REWEIGHER
      if (!claimant) {
        return fail(rows, round, `请填写领取人姓名；本箱仅接受现场具名授权复称人「${authorized}」领取。`)
      }
      if (claimant !== authorized) {
        return fail(rows, round, `「${claimant}」不是现场具名授权的复称人；只有「${authorized}」可以领取这箱。`)
      }

      const claimNo = `CLAIM-${credential}-${stamp.replace(/[^0-9]/g, '').slice(0, 12)}`
      const updated = appendEvent(
        {
          ...round,
          [F.custodyState]: CST.TRANSFERRED,
          [F.reweighTask]: TASK.CLAIMED,
          [F.claimNo]: claimNo,
          [F.claimer]: claimant,
          [F.claimTime]: stamp,
          [F.custodian]: `${claimant}（具名复称人，已有效领取上周箱）`,
        },
        `具名复称人「${claimant}」凭授权领取 ${trap} 上周箱，发出有效领件 ${claimNo}；其他标签页/重开页面只能查到「已转交」。`,
        stamp,
      )
      rows[index] = updated
      return succeed(rows, updated, `有效领件已发出：${claimant} 领取 ${trap} 上周箱（领件号 ${claimNo}）。`)
    }

    case 'submitReweigh': {
      const newSlipNo = action.newSlipNo.trim()
      const weight = Number(action.weightGrams)
      if (state !== CST.TRANSFERRED) {
        if (state === CST.WRITTEN_OFF) return fail(rows, round, '该箱复称新秤单已核销结案，不能重复提交。')
        return fail(rows, round, '只有已被具名复称人领取（已转交）的箱子，才能交回秤单并提交新秤单核销。')
      }
      if (!newSlipNo) return fail(rows, round, '请填写交回的新秤单编号。')
      if (!Number.isFinite(weight) || weight <= 0) return fail(rows, round, '请填写有效的复称重量（克，大于 0）。')

      const updated = appendEvent(
        {
          ...round,
          [F.custodyState]: CST.WRITTEN_OFF,
          [F.reweighTask]: TASK.DONE,
          [F.newSlipNo]: newSlipNo,
          [F.reweighWeight]: weight,
          [F.writeOffTime]: stamp,
          [F.bookedWeight]: weight,
          [F.bookedBy]: `复称新秤单（${newSlipNo}）核销`,
          [F.bookedTime]: stamp,
          [F.custodian]: '入库柜·秦禾（复称核销后回库）',
          [F.slipState]: `原秤单已交回；新秤单 ${newSlipNo} 复称 ${weight} 克并核销`,
          [F.destination]: '昆虫标本库（复称核销后归档）',
        },
        `复称人「${txt(round, F.claimer) || AUTHORIZED_REWEIGHER}」交回秤单与新秤单 ${newSlipNo}，复称重量 ${weight} 克，核销后 ${trap} 上周归还结案。`,
        stamp,
      )
      rows[index] = updated
      return succeed(rows, updated, `新秤单 ${newSlipNo} 已交回，复称 ${weight} 克核销完成，${trap}（${credential}）结案。`)
    }

    default:
      return fail(rows, round, '未登记的托管动作。')
  }
}

function taskIsClosed(row: EntryRow): boolean {
  return txt(row, F.reweighTask) === TASK.CLOSED
}

/* ------------------------------------------------------------------ */
/* 新补报轮次                                                          */
/* ------------------------------------------------------------------ */

export interface NewRoundInput {
  trap: string
  round?: string
  sampleDate?: string
  recoverDate?: string
  returnDate?: string
  shift?: string
  owner?: string
  method?: string
  count?: string | number
  custodian?: string
  note?: string
}

export function buildNewRound(input: NewRoundInput, id: number, at: Date = new Date()): EntryRow {
  const trap = input.trap.trim()
  const stamp = nowStamp(at)
  const recoverDate = input.recoverDate?.trim() || input.sampleDate?.trim() || formatDate(at)
  const returnDate = input.returnDate?.trim() || recoverDate
  const compact = recoverDate.replace(/-/g, '')
  const credential = `CUST-${trap.replace(/[^A-Za-z0-9]/g, '') || 'NEW'}-${compact}-${id}`
  const row: EntryRow = {
    id,
    status: '待确认',
    pending: true,
    abnormal: false,
    [F.trap]: trap,
    [F.method]: input.method?.trim() || '信息素诱捕器',
    [F.count]: Number(input.count) || 0,
    [F.regNo]: `IC-${trap.replace(/[^A-Za-z0-9]/g, '') || 'NEW'}-${compact}-${id}`,
    [F.owner]: input.owner?.trim() || '补报经办人',
    [F.version]: `跨期补报·${recoverDate}`,
    [F.note]: input.note?.trim() || '跨期补报的另一箱，持有独立归还托管凭据，不与同编号历史轮次替换。',
    [F.round]: input.round?.trim() || `补报轮（${recoverDate}）`,
    [F.roundSeq]: 99,
    [F.sampleDate]: input.sampleDate?.trim() || recoverDate,
    [F.window]: '',
    [F.recoverDate]: recoverDate,
    [F.returnDate]: returnDate,
    [F.shift]: input.shift?.trim() || '补报班',
    [F.credential]: credential,
    [F.custodyState]: CST.PENDING,
    [F.custodian]: input.custodian?.trim() || '站点托管柜·保管员待核对',
    [F.slipNo]: '',
    [F.slipWeight]: '',
    [F.slipSeal]: '',
    [F.slipState]: '尚无秤单（补报待接收）',
    [F.reweigher]: '',
    [F.reweighTask]: TASK.NONE,
    [F.claimNo]: '',
    [F.claimer]: '',
    [F.claimTime]: '',
    [F.newSlipNo]: '',
    [F.reweighWeight]: '',
    [F.writeOffTime]: '',
    [F.bookedWeight]: '',
    [F.bookedBy]: '',
    [F.bookedTime]: '',
    [F.acceptor]: '',
    [F.acceptTime]: '',
    [F.destination]: '待实际接收',
    [F.validFrom]: recoverDate,
    [F.validTo]: returnDate,
    [F.lastMark]: '补报',
    [F.trail]: JSON.stringify([
      { at: stamp, text: `跨期补报登记：${trap} 新轮次，原回收日期 ${recoverDate}，签发独立凭据 ${credential}。` },
    ] satisfies TrailEvent[]),
  }
  return row
}

/* ------------------------------------------------------------------ */
/* CSV 清单（导出全部命中轮次，而不是只导当前页 / 不折叠同编号行）      */
/* ------------------------------------------------------------------ */

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+@-]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

export const ARCHIVE_CSV_COLUMNS: { key: string; label: string }[] = [
  { key: 'id', label: 'id' },
  { key: F.trap, label: '诱捕器编号' },
  { key: F.round, label: '归还轮次' },
  { key: F.roundSeq, label: '轮次序号' },
  { key: F.sampleDate, label: '采样日期' },
  { key: F.window, label: '采样窗口' },
  { key: F.recoverDate, label: '原回收日期' },
  { key: F.returnDate, label: '归还日期' },
  { key: F.shift, label: '交接班次' },
  { key: F.regNo, label: '登记编号' },
  { key: F.owner, label: '负责人' },
  { key: F.credential, label: '归还托管凭据' },
  { key: F.custodyState, label: '托管状态' },
  { key: F.custodian, label: '实物保管人' },
  { key: F.slipNo, label: '秤单编号' },
  { key: F.slipWeight, label: '秤重克' },
  { key: F.slipSeal, label: '秤单签章' },
  { key: F.reweigher, label: '授权复称人' },
  { key: F.bookedWeight, label: '入账克重' },
  { key: F.bookedBy, label: '入账方式' },
  { key: F.destination, label: '后续去向' },
  { key: 'status', label: '登记状态' },
  { key: F.note, label: '附注' },
]

export function archiveCsv(rows: EntryRow[]): { filename: string; content: string } {
  const header = ARCHIVE_CSV_COLUMNS.map((column) => csvCell(column.label)).join(',')
  const lines = [header]
  for (const row of rows) {
    lines.push(
      ARCHIVE_CSV_COLUMNS.map((column) => csvCell(column.key === 'status' ? row.status : row[column.key])).join(','),
    )
  }
  return { filename: '昆虫诱捕清单.csv', content: `﻿${lines.join('\r\n')}` }
}
