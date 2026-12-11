import { describe, it, expect } from 'vitest'
import {
  ARCHIVE_TOTAL,
  CST,
  F,
  TASK,
  T28_LAST_WEEK_CREDENTIAL,
  T28_THIS_WEEK_CREDENTIAL,
  T28_LAST_SAMPLE_DATE,
  T28_THIS_SAMPLE_DATE,
  AUTHORIZED_REWEIGHER,
  applyCustodyAction,
  buildInsectArchive,
  checkSamplingWindow,
  findRound,
  paginate,
  queryArchive,
  roundsForTrap,
  txt,
  num,
  archiveCsv,
} from '@/domain/insect-archive'

const rows = buildInsectArchive()

describe('昆虫诱捕跨期档案播种', () => {
  it('恰好包含 3200 条回收记录', () => {
    expect(rows).toHaveLength(ARCHIVE_TOTAL)
    expect(ARCHIVE_TOTAL).toBe(3200)
  })

  it('H-3206 有三个独立轮次，第一轮是已撤回登记，末条历史日期为 2026-04-08', () => {
    const h = roundsForTrap(rows, 'H-3206')
    expect(h).toHaveLength(3)
    expect(h.map((r) => txt(r, F.credential))).toEqual([
      'CUST-H3206-R1',
      'CUST-H3206-R2',
      'CUST-H3206-R3',
    ])
    expect(h[0].status).toBe('已撤回')
    expect(txt(h[0], F.recoverDate)).toBe('2026-03-02')
    expect(txt(h[2], F.recoverDate)).toBe('2026-04-08')
    expect(txt(h[2], F.lastMark)).toBe('末条历史')
    // 凭据两两不同
    expect(new Set(h.map((r) => txt(r, F.credential))).size).toBe(3)
  })

  it('T-28 有两个相邻周的归还申请与独立凭据', () => {
    const t = roundsForTrap(rows, 'T-28')
    expect(t).toHaveLength(2)
    const last = findRound(rows, T28_LAST_WEEK_CREDENTIAL)!
    const thisWeek = findRound(rows, T28_THIS_WEEK_CREDENTIAL)!
    expect(txt(last, F.recoverDate)).toBe(T28_LAST_SAMPLE_DATE)
    expect(txt(last, F.validFrom)).toBe('2026-04-06')
    expect(txt(last, F.validTo)).toBe('2026-04-12')
    expect(num(last, F.slipWeight)).toBe(6)
    expect(txt(last, F.slipSeal)).toContain('可核')
    expect(txt(last, F.reweigher)).toBe(AUTHORIZED_REWEIGHER)
    expect(txt(last, F.custodyState)).toBe(CST.PENDING)
    expect(txt(thisWeek, F.recoverDate)).toBe(T28_THIS_SAMPLE_DATE)
    expect(txt(thisWeek, F.custodyState)).toBe(CST.PENDING)
    expect(txt(thisWeek, F.credential)).not.toBe(txt(last, F.credential))
  })

  it('每个轮次都有唯一凭据', () => {
    const credentials = rows.map((r) => txt(r, F.credential))
    expect(new Set(credentials).size).toBe(rows.length)
  })

  it('分页每页最多 50 行且总页数正确', () => {
    const page = paginate(queryArchive(rows, {}), 1, 50)
    expect(page.items).toHaveLength(50)
    expect(page.pageCount).toBe(64)
    const last = paginate(queryArchive(rows, {}), 64, 50)
    expect(last.items).toHaveLength(3200 - 50 * 63)
  })

  it('CSV 导出包含 H-3206 全部三轮与已撤回登记', () => {
    const matched = queryArchive(rows, { trap: 'H-3206' })
    const { content } = archiveCsv(matched)
    expect(content).toContain('CUST-H3206-R1')
    expect(content).toContain('CUST-H3206-R2')
    expect(content).toContain('CUST-H3206-R3')
    expect(content).toContain('已撤回')
    expect(content).toContain('原回收日期')
    expect(content).toContain('归还托管凭据')
  })
})

describe('上周旧凭据的采样日有效期', () => {
  const last = findRound(rows, T28_LAST_WEEK_CREDENTIAL)!

  it('4 月 12 日件在窗口内，可办理', () => {
    const result = checkSamplingWindow(last, '2026-04-12')
    expect(result.ok).toBe(true)
  })

  it('4 月 13 日件越界，拒绝且提示不能用上周批准入账', () => {
    const before = JSON.stringify(last)
    const result = checkSamplingWindow(last, '2026-04-13')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('2026-04-13')
    expect(result.message).toContain('2026-04-06 至 2026-04-12')
    expect(result.message).toContain('不能用上周批准入账')
    // 纯核对不修改原行（上周原签收日期不变）
    expect(JSON.stringify(last)).toBe(before)
    expect(txt(last, F.recoverDate)).toBe('2026-04-12')
  })

  it('本周凭据对 4 月 13 日有效', () => {
    const thisWeek = findRound(rows, T28_THIS_WEEK_CREDENTIAL)!
    expect(checkSamplingWindow(thisWeek, '2026-04-13').ok).toBe(true)
  })
})

describe('T-28 路径 A：凭签章秤单先结案', () => {
  it('只能入账 6 克并关闭具名复称任务，之后领取被拒', () => {
    let current = buildInsectArchive()
    const key = T28_LAST_WEEK_CREDENTIAL

    const settle = applyCustodyAction(current, key, { kind: 'settleSlip', operator: '接班员' }, new Date('2026-04-12T18:00:00'))
    expect(settle.ok).toBe(true)
    current = settle.rows
    const closed = findRound(current, key)!
    expect(txt(closed, F.custodyState)).toBe(CST.SLIP_CLOSED)
    expect(num(closed, F.bookedWeight)).toBe(6)
    expect(txt(closed, F.bookedBy)).toContain('原签章秤单')
    expect(txt(closed, F.reweighTask)).toBe(TASK.CLOSED)

    const claim = applyCustodyAction(current, key, { kind: 'claim', claimant: AUTHORIZED_REWEIGHER })
    expect(claim.ok).toBe(false)
    expect(claim.message).toContain('不能领取')

    // 重复结案也被拒绝
    const again = applyCustodyAction(current, key, { kind: 'settleSlip' })
    expect(again.ok).toBe(false)

    // 本周另一箱始终待接
    expect(txt(findRound(current, T28_THIS_WEEK_CREDENTIAL)!, F.custodyState)).toBe(CST.PENDING)
  })
})

describe('T-28 路径 B：原件列待复称 → 具名领取 → 新秤单核销', () => {
  it('完整链路与并发锁定规则', () => {
    let current = buildInsectArchive()
    const key = T28_LAST_WEEK_CREDENTIAL

    // 1) 列为待复称：此时不得入账 6 克
    const route = applyCustodyAction(current, key, { kind: 'routeReweigh', operator: '接班员' }, new Date('2026-04-12T18:10:00'))
    expect(route.ok).toBe(true)
    current = route.rows
    let round = findRound(current, key)!
    expect(txt(round, F.custodyState)).toBe(CST.REWEIGH_PENDING)
    expect(txt(round, F.reweighTask)).toBe(TASK.WAIT_CLAIM)
    expect(num(round, F.bookedWeight)).toBe(0)

    // 2) 非具名人不能领取
    const wrongClaim = applyCustodyAction(current, key, { kind: 'claim', claimant: '祁舟' })
    expect(wrongClaim.ok).toBe(false)
    expect(wrongClaim.message).toContain(AUTHORIZED_REWEIGHER)

    // 3) 具名人领取 → 有效领件
    const claim = applyCustodyAction(current, key, { kind: 'claim', claimant: AUTHORIZED_REWEIGHER }, new Date('2026-04-13T09:00:00'))
    expect(claim.ok).toBe(true)
    current = claim.rows
    round = findRound(current, key)!
    expect(txt(round, F.custodyState)).toBe(CST.TRANSFERRED)
    expect(txt(round, F.reweighTask)).toBe(TASK.CLAIMED)
    expect(txt(round, F.claimNo)).toContain('CLAIM-CUST-T28-W1')
    expect(txt(round, F.claimer)).toBe(AUTHORIZED_REWEIGHER)

    // 4) 领件生效后，接班员不能再用旧秤单销账
    const oldSettle = applyCustodyAction(current, key, { kind: 'settleSlip', operator: '接班员' })
    expect(oldSettle.ok).toBe(false)
    expect(oldSettle.message).toContain('已转交')
    expect(oldSettle.message).toContain('旧秤单')

    // 重复领取被拒（另一标签等待结果时的幂等保护）
    const duplicateClaim = applyCustodyAction(current, key, { kind: 'claim', claimant: AUTHORIZED_REWEIGHER })
    expect(duplicateClaim.ok).toBe(false)

    // 5) 交回新秤单 + 复称重量 → 核销结案
    const writeOff = applyCustodyAction(
      current,
      key,
      { kind: 'submitReweigh', newSlipNo: 'SCALE-T28-W1-NEW', weightGrams: 6.2, operator: AUTHORIZED_REWEIGHER },
      new Date('2026-04-14T10:30:00'),
    )
    expect(writeOff.ok).toBe(true)
    current = writeOff.rows
    round = findRound(current, key)!
    expect(txt(round, F.custodyState)).toBe(CST.WRITTEN_OFF)
    expect(num(round, F.bookedWeight)).toBe(6.2)
    expect(txt(round, F.bookedBy)).toContain('SCALE-T28-W1-NEW')
    expect(txt(round, F.reweighTask)).toBe(TASK.DONE)

    // 本周件全程不受影响，仍待接
    expect(txt(findRound(current, T28_THIS_WEEK_CREDENTIAL)!, F.custodyState)).toBe(CST.PENDING)
  })

  it('未领取时不能提交新秤单核销', () => {
    const current = buildInsectArchive()
    const result = applyCustodyAction(current, T28_LAST_WEEK_CREDENTIAL, {
      kind: 'submitReweigh',
      newSlipNo: 'X',
      weightGrams: 5,
    })
    expect(result.ok).toBe(false)
  })
})

describe('分页检索性能契约', () => {
  it('任意筛选下首屏切片不超过 105 行', () => {
    for (const query of [{}, { trap: 'T' }, { keyword: 'CUST' }, { date: '2026-04' }]) {
      const matched = queryArchive(rows, query)
      const slice = paginate(matched, 1, 50)
      expect(slice.items.length).toBeLessThanOrEqual(105)
    }
  })
})
