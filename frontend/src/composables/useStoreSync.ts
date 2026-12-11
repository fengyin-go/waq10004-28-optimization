import { onMounted, onUnmounted } from 'vue'

import { subscribeStore } from '@/data/local-store'

/**
 * 订阅本地档案变化：本标签写入、其它标签的 localStorage storage 事件、
 * 页面重新显示 / 从 bfcache 恢复时都触发 reload，保证多个标签页看到同一次授权结论。
 */
export function useStoreSync(handler: (key?: string) => void): void {
  let unsubscribe: (() => void) | undefined

  const handleVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      handler()
    }
  }
  const handleFocus = () => handler()
  const handlePageShow = () => handler()

  onMounted(() => {
    unsubscribe = subscribeStore((key) => {
      if (!key || key === '*' || key === 'insect') handler(key)
    })
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisible)
    window.addEventListener('pageshow', handlePageShow)
  })

  onUnmounted(() => {
    unsubscribe?.()
    window.removeEventListener('focus', handleFocus)
    document.removeEventListener('visibilitychange', handleVisible)
    window.removeEventListener('pageshow', handlePageShow)
  })
}
