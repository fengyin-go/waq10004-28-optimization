/**
 * 昆虫诱捕跨期档案的本地服务：检索、分页、托管动作落盘、补报登记与清单导出。
 * 所有写操作走 local-store 的同步读-改-写，保证多个标签页并发时以最新档案为准。
 */
import { listRows, updateRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'
import {
  ARCHIVE_CSV_COLUMNS,
  F,
  applyCustodyAction,
  archiveCsv,
  buildNewRound,
  findRound,
  queryArchive,
  type ArchiveQuery,
  type CustodyActionInput,
  type CustodyResult,
  type NewRoundInput,
} from '@/domain/insect-archive'

export const INSECT_KEY = 'insect'

export function getArchiveRows(): EntryRow[] {
  return listRows(INSECT_KEY)
}

export function searchArchive(query: ArchiveQuery = {}): EntryRow[] {
  return queryArchive(getArchiveRows(), query)
}

export function getRound(key: string | number | null | undefined): EntryRow | undefined {
  return findRound(getArchiveRows(), key)
}

/** 执行托管状态机动作并持久化；返回领域结果（含最新行）。 */
export function performCustody(key: string | number, action: CustodyActionInput): CustodyResult {
  let outcome: CustodyResult | null = null
  updateRows(INSECT_KEY, (rows) => {
    const result = applyCustodyAction(rows, key, action)
    outcome = result
    return result.rows
  })
  return (
    outcome ?? {
      ok: false,
      message: '托管动作未执行：档案服务不可用',
      rows: getArchiveRows(),
    }
  )
}

export interface CreateRoundResult extends ActionResult {
  id?: number
  credential?: string
}

/** 登记一次跨期补报轮次，自动签发独立归还托管凭据。 */
export function createRound(input: NewRoundInput): CreateRoundResult {
  if (!input.trap.trim()) {
    return { ok: false, message: '请填写诱捕器编号' }
  }
  let created: EntryRow | null = null
  updateRows(INSECT_KEY, (rows) => {
    const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
    const row = buildNewRound(input, id)
    created = row
    return [...rows, row]
  })
  const row = created as EntryRow | null
  return {
    ok: true,
    message: `补报轮次已登记，独立归还托管凭据 ${row ? String(row[F.credential]) : ''}`,
    id: row?.id as number | undefined,
    credential: row ? String(row[F.credential]) : undefined,
  }
}

function triggerTextDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** 导出当前检索命中的全部跨期轮次（不受分页限制）。 */
export function downloadArchiveCsv(query: ArchiveQuery = {}): { filename: string; count: number } {
  const rows = searchArchive(query)
  const { filename, content } = archiveCsv(rows)
  triggerTextDownload(filename, content, 'text/csv')
  return { filename, count: rows.length }
}

/** 供测试 / 其它页面复用：直接取 CSV 内容而不触发下载。 */
export function archiveCsvText(query: ArchiveQuery = {}): { filename: string; content: string; count: number } {
  const rows = searchArchive(query)
  const { filename, content } = archiveCsv(rows)
  return { filename, content, count: rows.length }
}

export { ARCHIVE_CSV_COLUMNS }
