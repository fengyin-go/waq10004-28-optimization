<template>
  <section class="page habitat-reception-page" data-module="habitat" data-testid="habitat-reception-page">
    <header class="page-head">
      <div>
        <h2>栖息地评估 · 归还托管凭据接收</h2>
        <p class="page-desc">
          用昆虫诱捕的上周归还托管凭据进入栖息地实际接收：先查清实物由谁保管，再按约定选择原秤单结案或待复称。
          上周旧托管凭据只对 2026-04-06 至 2026-04-12 实际采样的 T-28 生效。
        </p>
      </div>
    </header>

    <div class="scope-banner" data-testid="scope-banner">
      上周凭据 <strong>CUST-T28-W1</strong> 有效期：<strong>2026-04-06 至 2026-04-12</strong>；
      采样日 <strong>2026-04-12</strong> 的 T-28 上周件可办理，<strong>2026-04-13</strong> 的 T-28 本周件不能用上周批准入账，且不改动上周原签收日期。
    </div>

    <div class="habitat-grid">
      <div class="habitat-main">
        <section class="cred-entry card" data-testid="credential-entry">
          <h3>凭归还托管凭据进入接收</h3>
          <form class="cred-form" @submit.prevent="verifyInput">
            <input
              v-model="credInput"
              data-testid="credential-input"
              placeholder="输入凭据编号（CUST-T28-W1）或诱捕器编号（T-28）"
              autocomplete="off"
            />
            <button class="btn primary" type="submit" data-testid="credential-verify">核验并进入接收</button>
          </form>
          <p v-if="verifyMessage" class="verify-message" :class="verifyOk ? 'ok' : 'error'" data-testid="verify-message">
            {{ verifyMessage }}
          </p>
          <div v-if="candidates.length" class="candidate-list" data-testid="credential-candidates">
            <button
              v-for="cand in candidates"
              :key="String(cand.id)"
              class="candidate-btn"
              type="button"
              :data-testid="`candidate-${txt(cand, F.credential)}`"
              @click="selectCredential(txt(cand, F.credential))"
            >
              {{ txt(cand, F.trap) }} · {{ txt(cand, F.round) }} · {{ txt(cand, F.credential) }} · {{ txt(cand, F.custodyState) }}
            </button>
          </div>
        </section>

        <section class="t28-board card" data-testid="t28-board">
          <h3>T-28 两个相邻周 · 两件实际接收分别办理</h3>
          <div class="t28-cards">
            <article class="t28-card" data-testid="t28-last-week-card">
              <header>
                <strong>上周件</strong>
                <span class="state-pill" :data-state="lastWeek ? txt(lastWeek, F.custodyState) : ''">{{ lastWeek ? txt(lastWeek, F.custodyState) : '缺失' }}</span>
              </header>
              <p>凭据：<code>CUST-T28-W1</code></p>
              <p>采样 / 原回收日期：2026-04-12（窗口 04-06～04-12）</p>
              <p>入库秤单：6 克，签章可核；具名复称人：陆衡</p>
              <button class="btn primary" type="button" data-testid="select-t28-last-week" @click="selectCredential(T28_LAST_WEEK_CREDENTIAL)">
                办理上周 T-28（4月12日件）
              </button>
            </article>
            <article class="t28-card" data-testid="t28-this-week-card">
              <header>
                <strong>本周另一箱</strong>
                <span class="state-pill" :data-state="thisWeek ? txt(thisWeek, F.custodyState) : ''">{{ thisWeek ? txt(thisWeek, F.custodyState) : '缺失' }}</span>
              </header>
              <p>凭据：<code>CUST-T28-W2</code></p>
              <p>采样 / 原回收日期：2026-04-13（本周窗口 04-13～04-19）</p>
              <p>同一编号 T-28 的另一箱，独立凭据，仍待接；不得套用上周批准。</p>
              <button class="btn" type="button" data-testid="select-t28-this-week" @click="selectCredential(T28_THIS_WEEK_CREDENTIAL)">
                办理本周 T-28（4月13日件）
              </button>
            </article>
          </div>
        </section>

        <section v-if="selectedRound" class="date-check card" data-testid="date-check-panel">
          <h3>采样日核对（凭据 {{ txt(selectedRound, F.credential) }}）</h3>
          <div class="date-check-row">
            <label class="date-field">
              <span>核对采样日</span>
              <input v-model="checkDate" type="date" data-testid="check-sampling-date" />
            </label>
            <button class="btn" type="button" data-testid="run-date-check" @click="runDateCheck()">核对该日期</button>
            <button class="btn" type="button" data-testid="check-date-0412" @click="quickCheck(T28_LAST_SAMPLE_DATE)">
              核对 4月12日件
            </button>
            <button class="btn" type="button" data-testid="check-date-0413" @click="quickCheck(T28_THIS_SAMPLE_DATE)">
              核对 4月13日件
            </button>
          </div>
          <p
            v-if="dateResult"
            class="date-result"
            :class="dateResult.ok ? 'ok' : 'error'"
            role="status"
            data-testid="date-check-result"
          >
            {{ dateResult.message }}
          </p>
          <p class="date-note" data-testid="last-sign-date-note">
            上周原签收 / 原回收日期始终为 <strong>{{ T28_LAST_SAMPLE_DATE }}</strong>；任何被拒绝的核对都不会写入或改写该日期。
          </p>
        </section>

        <CustodyPanel
          v-if="selectedRound"
          :round-key="selectedRound.id"
          @changed="reload"
        />
        <section v-else class="card custody-placeholder" data-testid="custody-placeholder">
          请先选择一个归还托管凭据。
        </section>
      </div>

      <aside class="habitat-side">
        <section class="card directory-card" data-testid="credential-directory">
          <h3>关键凭据目录</h3>
          <input
            v-model="dirKeyword"
            data-testid="credential-directory-search"
            placeholder="检索全部 3200 条凭据 / 编号"
            autocomplete="off"
          />
          <div class="anchor-cred-list">
            <button
              v-for="cred in ANCHOR_CREDENTIALS"
              :key="cred"
              class="cred-row-btn"
              type="button"
              :data-testid="`credential-row-${cred}`"
              @click="selectCredential(cred)"
            >
              <span class="cred-id">{{ cred }}</span>
              <span class="cred-meta">{{ anchorMeta(cred) }}</span>
            </button>
          </div>
          <div v-if="dirResults.length" class="dir-results">
            <p class="dir-title">检索结果（最多 8 条）</p>
            <button
              v-for="item in dirResults"
              :key="String(item.id)"
              class="cred-row-btn compact"
              type="button"
              :data-testid="`dir-result-${item.id}`"
              @click="selectCredential(txt(item, F.credential))"
            >
              <span class="cred-id">{{ txt(item, F.credential) }}</span>
              <span class="cred-meta">{{ txt(item, F.trap) }} · {{ txt(item, F.recoverDate) }} · {{ txt(item, F.custodyState) }}</span>
            </button>
          </div>
        </section>

        <section class="card ledger-card" data-testid="ledger-card">
          <h3>重量入账台账</h3>
          <input v-model="ledgerKeyword" data-testid="ledger-search" placeholder="按凭据 / 编号筛选台账" />
          <table class="data-table ledger-table" data-testid="ledger-table">
            <thead>
              <tr><th>凭据 / 编号</th><th>克重</th><th>方式</th><th>时间</th></tr>
            </thead>
            <tbody>
              <tr
                v-for="entry in ledgerPage.items"
                :key="entry.credential + entry.bookedTime"
                :data-testid="`ledger-row-${entry.row.id}`"
              >
                <td>
                  <span class="cred-id">{{ entry.credential }}</span>
                  <span class="ledger-trap">{{ entry.trap }} · {{ entry.round }}</span>
                </td>
                <td><strong data-testid="ledger-weight">{{ entry.weight }} 克</strong></td>
                <td>{{ entry.method }}</td>
                <td>{{ entry.bookedTime }}</td>
              </tr>
              <tr v-if="!ledgerPage.items.length">
                <td colspan="4" class="empty-state">暂无入账记录</td>
              </tr>
            </tbody>
          </table>
          <div v-if="ledgerPage.pageCount > 1" class="ledger-pager">
            <button class="btn" type="button" data-testid="ledger-prev" :disabled="ledgerPage.page <= 1" @click="ledgerPageNo--">上一页</button>
            <span data-testid="ledger-pager-info">{{ ledgerPage.page }} / {{ ledgerPage.pageCount }}</span>
            <button class="btn" type="button" data-testid="ledger-next" :disabled="ledgerPage.page >= ledgerPage.pageCount" @click="ledgerPageNo++">下一页</button>
          </div>
        </section>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import CustodyPanel from '@/components/CustodyPanel.vue'
import { getArchiveRows } from '@/api/insect-archive-service'
import { useStoreSync } from '@/composables/useStoreSync'
import type { EntryRow } from '@/data/types'
import {
  ANCHOR_CREDENTIALS,
  F,
  T28_LAST_SAMPLE_DATE,
  T28_LAST_WEEK_CREDENTIAL,
  T28_THIS_SAMPLE_DATE,
  T28_THIS_WEEK_CREDENTIAL,
  checkSamplingWindow,
  findRound,
  ledgerEntries,
  paginate,
  queryArchive,
  roundsForTrap,
  txt,
  type WindowCheck,
} from '@/domain/insect-archive'

const route = useRoute()
const router = useRouter()

const allRows = ref<EntryRow[]>([])
const selectedKey = ref<string>(String(route.query.credential ?? T28_LAST_WEEK_CREDENTIAL))
const credInput = ref('')
const candidates = ref<EntryRow[]>([])
const verifyMessage = ref('')
const verifyOk = ref(false)

const checkDate = ref(T28_LAST_SAMPLE_DATE)
const dateResult = ref<WindowCheck | null>(null)

const dirKeyword = ref('')
const ledgerKeyword = ref('')
const ledgerPageNo = ref(1)

const selectedRound = computed(() => findRound(allRows.value, selectedKey.value))
const lastWeek = computed(() => findRound(allRows.value, T28_LAST_WEEK_CREDENTIAL))
const thisWeek = computed(() => findRound(allRows.value, T28_THIS_WEEK_CREDENTIAL))

const dirResults = computed(() => {
  const kw = dirKeyword.value.trim()
  if (!kw) return []
  return queryArchive(allRows.value, { keyword: kw }).slice(0, 8)
})

const ledgerList = computed(() => {
  const kw = ledgerKeyword.value.trim()
  if (kw) {
    return ledgerEntries(queryArchive(allRows.value, { keyword: kw }))
  }
  // 默认只展示关键锚点轮次的台账，避免 3200 条台账一次性渲染。
  const anchorRows = ANCHOR_CREDENTIALS.map((cred) => findRound(allRows.value, cred)).filter(
    (row): row is EntryRow => Boolean(row),
  )
  return ledgerEntries(anchorRows)
})
const ledgerPage = computed(() => paginate(ledgerList.value, ledgerPageNo.value, 10))

function anchorMeta(cred: string): string {
  const row = findRound(allRows.value, cred)
  if (!row) return '档案中缺失'
  return `${txt(row, F.trap)} · ${txt(row, F.recoverDate)} · ${txt(row, F.custodyState)}`
}

function reload() {
  allRows.value = getArchiveRows()
  const current = findRound(allRows.value, selectedKey.value)
  if (current && !dateResult.value) {
    checkDate.value = txt(current, F.sampleDate) || T28_LAST_SAMPLE_DATE
  }
}

useStoreSync(reload)
reload()

function selectCredential(key: string) {
  selectedKey.value = key
  candidates.value = []
  verifyMessage.value = ''
  dateResult.value = null
  const row = findRound(allRows.value, key)
  if (row) {
    checkDate.value = txt(row, F.sampleDate) || T28_LAST_SAMPLE_DATE
  }
  void router.replace({ query: { credential: key } })
}

function verifyInput() {
  const key = credInput.value.trim()
  if (!key) {
    verifyOk.value = false
    verifyMessage.value = '请输入凭据编号或诱捕器编号。'
    return
  }
  // 凭据编号 / 登记编号 / 行 id 可以精确定位到唯一轮次。
  // 注意：裸诱捕器编号可能对应多个相邻周轮次，不能在这里按编号静默取第一条。
  const precise =
    allRows.value.find((row) => txt(row, F.credential) === key) ??
    allRows.value.find((row) => txt(row, F.regNo) === key) ??
    allRows.value.find((row) => String(row.id) === key)
  if (precise) {
    verifyOk.value = true
    verifyMessage.value = `已核验凭据 ${txt(precise, F.credential)}，载入对应轮次。`
    selectCredential(txt(precise, F.credential))
    return
  }
  const matches = roundsForTrap(allRows.value, key)
  if (matches.length === 1) {
    verifyOk.value = true
    verifyMessage.value = `按诱捕器编号「${key}」找到唯一轮次 ${txt(matches[0], F.credential)}。`
    selectCredential(txt(matches[0], F.credential))
    return
  }
  if (matches.length > 1) {
    candidates.value = matches
    verifyOk.value = false
    verifyMessage.value = `编号「${key}」有 ${matches.length} 个不同回收轮次，各有独立凭据，请选择要办理的那一件（不可仅凭编号替换行）。`
    return
  }
  candidates.value = []
  verifyOk.value = false
  verifyMessage.value = `没有找到编号或凭据包含「${key}」的回收轮次。`
}

function runDateCheck(dateOverride?: string) {
  const row = selectedRound.value
  if (!row) {
    dateResult.value = { ok: false, message: '请先选择归还托管凭据。' }
    return
  }
  const date = (dateOverride ?? checkDate.value).trim()
  if (dateOverride) checkDate.value = dateOverride
  dateResult.value = checkSamplingWindow(row, date)
}

function quickCheck(date: string) {
  runDateCheck(date)
}
</script>

<style scoped>
.scope-banner {
  background: #fff8ec;
  border: 1px solid #f0d9a8;
  color: #7c4a12;
  border-radius: 10px;
  padding: 12px 16px;
  font-size: 13.5px;
  line-height: 1.7;
  margin-bottom: 14px;
}
.habitat-grid { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 16px; align-items: start; }
.card { background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 12px; padding: 16px 18px; margin-bottom: 14px; }
.card h3 { margin: 0 0 12px; font-size: 16px; }
.cred-form { display: flex; gap: 8px; flex-wrap: wrap; }
.cred-form input { flex: 1 1 260px; border: 1px solid #9eafa4; border-radius: 6px; padding: 9px 10px; font: inherit; font-size: 13px; }
.verify-message { font-size: 13px; margin: 10px 0 0; line-height: 1.6; }
.verify-message.ok { color: #047857; }
.verify-message.error { color: #991b1b; }
.candidate-list { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
.candidate-btn { text-align: left; border: 1px solid #c7d8ff; background: #f5f8ff; color: #1e40af; border-radius: 8px; padding: 8px 10px; font-size: 12.5px; cursor: pointer; }
.t28-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.t28-card { border: 1px solid var(--border, #cfdbd5); border-radius: 10px; padding: 12px; background: #fcfdfc; display: flex; flex-direction: column; gap: 6px; }
.t28-card header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.t28-card p { margin: 0; font-size: 12.5px; line-height: 1.6; color: #334155; }
.t28-card code { background: #eef4ff; color: #1e40af; padding: 1px 6px; border-radius: 5px; font-size: 12px; }
.t28-card .btn { margin-top: auto; }
.state-pill { display: inline-block; border-radius: 999px; padding: 2px 10px; font-size: 11.5px; font-weight: 700; background: #eef2f7; color: #334155; border: 1px solid #d8dee6; white-space: nowrap; }
.state-pill[data-state='待接收'] { background: #fff7ed; color: #9a3412; border-color: #fdba74; }
.state-pill[data-state='待裁决'] { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }
.state-pill[data-state='待复称'] { background: #fefce8; color: #a16207; border-color: #fde047; }
.state-pill[data-state='已转交复称人'] { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; }
.state-pill[data-state='已结案·原秤单入账'],
.state-pill[data-state='已结案·新秤单核销'] { background: #ecfdf5; color: #047857; border-color: #6ee7b7; }
.date-check-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-end; }
.date-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted, #50665e); }
.date-field input { border: 1px solid #9eafa4; border-radius: 6px; padding: 7px 9px; font: inherit; }
.date-result { margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.7; }
.date-result.ok { background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; }
.date-result.error { background: #fef2f2; border: 1px solid #fca5a5; color: #991b1b; }
.date-note { font-size: 12px; color: var(--muted, #50665e); margin: 10px 0 0; line-height: 1.6; }
.custody-placeholder { color: var(--muted, #50665e); text-align: center; padding: 28px; }
.directory-card input, .ledger-card input { width: 100%; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px 10px; font: inherit; font-size: 13px; margin-bottom: 10px; }
.anchor-cred-list, .dir-results { display: flex; flex-direction: column; gap: 6px; }
.dir-title { font-size: 12px; color: var(--muted, #50665e); margin: 10px 0 4px; }
.cred-row-btn { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; text-align: left; border: 1px solid var(--border, #cfdbd5); background: #fcfdfc; border-radius: 8px; padding: 8px 10px; cursor: pointer; }
.cred-row-btn:hover { border-color: var(--brand, #175849); }
.cred-row-btn.compact { padding: 6px 9px; }
.cred-id { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; color: #1e40af; word-break: break-all; }
.cred-meta { font-size: 11.5px; color: var(--muted, #50665e); line-height: 1.5; }
.ledger-table { font-size: 12px; }
.ledger-trap { display: block; color: var(--muted, #50665e); font-size: 11px; }
.ledger-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; font-size: 12px; }
@media (max-width: 1100px) {
  .habitat-grid { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .t28-cards { grid-template-columns: 1fr; }
}
</style>
