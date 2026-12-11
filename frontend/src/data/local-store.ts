import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'eco-monitor:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

type StoreListener = (key?: string) => void
const listeners = new Set<StoreListener>()

/** 订阅数据变化：本标签写入与其它标签的 storage 事件都会触发。 */
export function subscribeStore(listener: StoreListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyStoreChange(key?: string): void {
  listeners.forEach((listener) => {
    try {
      listener(key)
    } catch {
      // 单个订阅者失败不影响其它页面同步
    }
  })
}

/** 重新从 localStorage 读取（跨标签并发后刷新内存缓存）。 */
export function refreshStore(): Record<string, EntryRow[]> {
  cache = readStorage()
  return cache
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
  notifyStoreChange(key)
}

/**
 * 以 localStorage 中的最新内容为准做一次同步读-改-写，避免多个标签页
 * 各自持有旧缓存互相覆盖；写入后通知本标签订阅者。
 */
export function updateRows(key: string, updater: (rows: EntryRow[]) => EntryRow[]): EntryRow[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    const rows = updater(clone(listRows(key)))
    saveRows(key, rows)
    return rows
  }

  const raw = window.localStorage.getItem(STORAGE_KEY)
  let record: Record<string, EntryRow[]>
  if (raw) {
    try {
      record = JSON.parse(raw) as Record<string, EntryRow[]>
    } catch {
      record = allRows()
    }
  } else {
    record = allRows()
  }

  const current = Array.isArray(record[key]) ? record[key] : []
  const nextRows = updater(clone(current))
  const next = { ...record, [key]: nextRows }
  cache = next
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  notifyStoreChange(key)
  return nextRows
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

// 跨标签页同步：其它标签写入同一 localStorage 键时，本页刷新缓存并通知视图。
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    refreshStore()
    notifyStoreChange('*')
  })
  window.addEventListener('pageshow', () => {
    refreshStore()
    notifyStoreChange('*')
  })
}
