<template>
  <section class="page insect-archive-page" data-module="insect" data-testid="insect-archive-page">
    <header class="page-head">
      <div>
        <h2>昆虫诱捕 · 跨期回收档案</h2>
        <p class="page-desc">
          按诱捕器编号查询跨期档案：同一编号的不同回收轮次各有实际归还轮次、原回收日期与独立归还托管凭据，
          不能仅凭编号替换行。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记本周补报
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出昆虫诱捕清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value" data-testid="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <form class="filter-bar archive-filter" @submit.prevent="applyQuery">
      <label class="filter-item">
        <span>诱捕器编号</span>
        <input
          v-model="trapFilter"
          data-testid="filter-诱捕器编号"
          placeholder="例如 H-3206、T-28"
          autocomplete="off"
          @input="scheduleLiveQuery"
        />
      </label>
      <label class="filter-item">
        <span>归还托管凭据</span>
        <input
          v-model="credentialFilter"
          data-testid="filter-credential"
          placeholder="例如 CUST-T28-W1"
          autocomplete="off"
          @input="scheduleLiveQuery"
        />
      </label>
      <label class="filter-item">
        <span>原回收 / 采样日期</span>
        <input v-model="dateFilter" type="date" data-testid="filter-原回收日期" @change="applyQuery" />
      </label>
      <button class="btn primary" data-testid="query" type="submit">查询跨期档案</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <p class="result-hint" data-testid="result-hint">
      {{ queryDescription }}；表格分页渲染，每页 {{ pageSize }} 条，当前仅渲染本页数据行。
    </p>

    <div class="table-scroll archive-table-scroll">
      <table class="data-table archive-table" data-testid="insect-archive-table">
        <thead>
          <tr>
            <th>诱捕器编号</th>
            <th>归还轮次</th>
            <th>原回收日期</th>
            <th>归还日期</th>
            <th>交接班次</th>
            <th>归还托管凭据</th>
            <th>托管状态</th>
            <th>秤单 / 复称</th>
            <th>后续去向</th>
            <th>登记状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in paged.items"
            :key="String(row.id)"
            :data-testid="`row-${row.id}`"
            :data-status="String(row.status)"
            :data-credential="txt(row, F.credential)"
          >
            <td class="cell-trap" data-testid="cell-trap">{{ txt(row, F.trap) }}</td>
            <td>{{ txt(row, F.round) }}<span v-if="txt(row, F.lastMark)" class="mark-tag">{{ txt(row, F.lastMark) }}</span></td>
            <td data-testid="cell-recover-date">{{ txt(row, F.recoverDate) }}</td>
            <td>{{ txt(row, F.returnDate) }}</td>
            <td>{{ txt(row, F.shift) }}</td>
            <td>
              <span class="credential-code" data-testid="cell-credential">{{ txt(row, F.credential) }}</span>
            </td>
            <td><span class="state-pill" :data-state="txt(row, F.custodyState)">{{ txt(row, F.custodyState) }}</span></td>
            <td class="cell-slip">
              <template v-if="num(row, F.slipWeight) > 0">
                {{ num(row, F.slipWeight) }} 克<span v-if="txt(row, F.slipSeal)"> · {{ txt(row, F.slipSeal) }}</span>
              </template>
              <template v-else>{{ txt(row, F.slipState) || '—' }}</template>
              <span v-if="txt(row, F.reweigher)" class="reweigher-line">具名复称：{{ txt(row, F.reweigher) }}（{{ txt(row, F.reweighTask) }}）</span>
            </td>
            <td class="cell-destination">{{ txt(row, F.destination) }}</td>
            <td><span class="reg-status" :data-status="String(row.status)">{{ row.status }}</span></td>
            <td class="row-actions">
              <button
                class="link"
                type="button"
                :data-testid="`open-handover-${txt(row, F.credential)}`"
                @click="openHandover(row)"
              >
                查看旧交接页面
              </button>
              <RouterLink
                class="link"
                :data-testid="`goto-habitat-${txt(row, F.credential)}`"
                :to="`/habitat?credential=${encodeURIComponent(txt(row, F.credential))}`"
              >
                栖息地接收
              </RouterLink>
            </td>
          </tr>
          <tr v-if="!paged.items.length">
            <td colspan="11" class="empty-state" data-testid="empty-archive">
              没有匹配的跨期回收记录；可调整诱捕器编号后重新查询，或登记一次补报轮次。
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="pager" data-testid="pager">
      <div class="pager-info" data-testid="pager-info">
        共 {{ paged.total }} 条跨期记录 · 第 {{ paged.page }} / {{ paged.pageCount }} 页
      </div>
      <div class="pager-controls">
        <label class="pager-size">
          每页
          <select v-model.number="pageSize" data-testid="page-size" @change="page = 1">
            <option :value="20">20</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
          </select>
          条
        </label>
        <button class="btn" type="button" data-testid="pager-prev" :disabled="paged.page <= 1" @click="goPage(paged.page - 1)">
          上一页
        </button>
        <button class="btn" type="button" data-testid="pager-next" :disabled="paged.page >= paged.pageCount" @click="goPage(paged.page + 1)">
          下一页
        </button>
      </div>
    </div>

    <footer class="page-foot">
      <span>数据保存在本机浏览器 localStorage（{{ storageKey() }}），多标签页实时同步</span>
      <span v-if="errorMessage" class="error-text" data-testid="archive-error">{{ errorMessage }}</span>
      <span v-if="exportMessage" class="ok-text" data-testid="export-message">{{ exportMessage }}</span>
    </footer>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal" @click.self="showCreate = false">
      <form class="modal archive-modal" @submit.prevent="submitCreate">
        <h3>登记昆虫诱捕补报轮次</h3>
        <p class="modal-tip">同一诱捕器编号的新轮次会获得独立归还托管凭据，不会覆盖历史轮次。</p>
        <div class="create-grid">
          <label class="create-field">
            <span>诱捕器编号 *</span>
            <input v-model="createForm.trap" data-testid="create-诱捕器编号" required placeholder="例如 T-28" />
          </label>
          <label class="create-field">
            <span>归还轮次名称</span>
            <input v-model="createForm.round" data-testid="create-round" placeholder="例如 本周补报轮（2026-W16）" />
          </label>
          <label class="create-field">
            <span>采样日期</span>
            <input v-model="createForm.sampleDate" type="date" data-testid="create-sample-date" />
          </label>
          <label class="create-field">
            <span>原回收日期 *</span>
            <input v-model="createForm.recoverDate" type="date" data-testid="create-recover-date" required />
          </label>
          <label class="create-field">
            <span>归还日期</span>
            <input v-model="createForm.returnDate" type="date" data-testid="create-return-date" />
          </label>
          <label class="create-field">
            <span>交接班次</span>
            <input v-model="createForm.shift" data-testid="create-shift" placeholder="例如 本周补报班·祁舟" />
          </label>
          <label class="create-field">
            <span>负责人</span>
            <input v-model="createForm.owner" data-testid="create-owner" />
          </label>
          <label class="create-field">
            <span>诱捕方式</span>
            <input v-model="createForm.method" data-testid="create-method" list="method-options" />
            <datalist id="method-options">
              <option value="马氏网诱捕"></option>
              <option value="诱光灯诱捕"></option>
              <option value="醋饵诱捕"></option>
              <option value="信息素诱捕器"></option>
            </datalist>
          </label>
          <label class="create-field">
            <span>捕获数量</span>
            <input v-model="createForm.count" type="number" min="0" data-testid="create-count" />
          </label>
          <label class="create-field">
            <span>实物保管人</span>
            <input v-model="createForm.custodian" data-testid="create-custodian" />
          </label>
          <label class="create-field span-2">
            <span>附注</span>
            <input v-model="createForm.note" data-testid="create-note" />
          </label>
        </div>
        <p v-if="createMessage" class="custody-message ok" data-testid="create-success">{{ createMessage }}</p>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记并签发凭据' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { createRound, downloadArchiveCsv, searchArchive } from '@/api/insect-archive-service'
import { storageKey } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import { useStoreSync } from '@/composables/useStoreSync'
import {
  DEFAULT_PAGE_SIZE,
  F,
  isActiveCustody,
  paginate,
  txt,
  num,
  type ArchiveQuery,
} from '@/domain/insect-archive'

const router = useRouter()

const trapFilter = ref('')
const credentialFilter = ref('')
const dateFilter = ref('')
const appliedQuery = ref<ArchiveQuery>({})
const page = ref(1)
const pageSize = ref(DEFAULT_PAGE_SIZE)

const matchedRows = ref<EntryRow[]>([])
const errorMessage = ref('')
const exportMessage = ref('')

const showCreate = ref(false)
const creating = ref(false)
const createMessage = ref('')
const createForm = reactive({
  trap: '',
  round: '',
  sampleDate: '',
  recoverDate: '',
  returnDate: '',
  shift: '',
  owner: '',
  method: '信息素诱捕器',
  count: '',
  custodian: '',
  note: '',
})

const paged = computed(() => paginate(matchedRows.value, page.value, pageSize.value))

const totalArchiveCount = ref(0)
const hasQuery = computed(
  () =>
    Boolean(appliedQuery.value.trap?.trim()) ||
    Boolean(appliedQuery.value.credential?.trim()) ||
    Boolean(appliedQuery.value.date?.trim()),
)

const stats = computed(() => [
  { label: '档案回收记录总数', value: totalArchiveCount.value },
  { label: hasQuery.value ? '当前检索命中轮次' : '档案轮次总数', value: matchedRows.value.length },
  { label: '待接收 / 办理中', value: matchedRows.value.filter((row) => isActiveCustody(row)).length },
  { label: '已撤回登记', value: matchedRows.value.filter((row) => String(row.status) === '已撤回').length },
])

// 无筛选时统计卡片展示全档案总量；有筛选时展示命中量。
const queryDescription = computed(() => {
  const parts: string[] = []
  if (appliedQuery.value.trap) parts.push(`诱捕器编号包含「${appliedQuery.value.trap}」`)
  if (appliedQuery.value.credential) parts.push(`凭据包含「${appliedQuery.value.credential}」`)
  if (appliedQuery.value.date) parts.push(`日期包含「${appliedQuery.value.date}」`)
  return parts.length ? `检索条件：${parts.join('，')}` : '未加筛选：展示全部跨期回收档案（分页）'
})

function reload() {
  try {
    matchedRows.value = searchArchive(appliedQuery.value)
    totalArchiveCount.value = searchArchive({}).length
    const slice = paginate(matchedRows.value, page.value, pageSize.value)
    page.value = slice.page
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '跨期档案读取失败'
  }
}

useStoreSync(reload)
reload()

function applyQuery() {
  exportMessage.value = ''
  appliedQuery.value = {
    trap: trapFilter.value.trim(),
    credential: credentialFilter.value.trim(),
    date: dateFilter.value.trim(),
  }
  page.value = 1
  reload()
}

// 输入即检索（防抖）；显式「查询」按钮与回车走同一个 applyQuery。
let liveTimer: ReturnType<typeof setTimeout> | undefined
function scheduleLiveQuery() {
  if (liveTimer) clearTimeout(liveTimer)
  liveTimer = setTimeout(() => applyQuery(), 220)
}
onUnmounted(() => {
  if (liveTimer) clearTimeout(liveTimer)
})

function resetFilters() {
  trapFilter.value = ''
  credentialFilter.value = ''
  dateFilter.value = ''
  appliedQuery.value = {}
  page.value = 1
  exportMessage.value = ''
  reload()
}

function goPage(next: number) {
  page.value = next
}

function openHandover(row: EntryRow) {
  void router.push(`/insect/round/${row.id}`)
}

async function exportRows() {
  errorMessage.value = ''
  exportMessage.value = ''
  try {
    const result = downloadArchiveCsv(appliedQuery.value)
    exportMessage.value = `已下载 ${result.filename}，含 ${result.count} 条命中轮次（全部页码）`
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '清单导出失败'
  }
}

function openCreate() {
  createMessage.value = ''
  Object.assign(createForm, {
    trap: '',
    round: '',
    sampleDate: '',
    recoverDate: '',
    returnDate: '',
    shift: '',
    owner: '',
    method: '信息素诱捕器',
    count: '',
    custodian: '',
    note: '',
  })
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  createMessage.value = ''
  try {
    const result = createRound({ ...createForm, count: createForm.count === '' ? undefined : Number(createForm.count) })
    if (!result.ok) throw new Error(result.message)
    createMessage.value = result.message
    // 用新编号作为筛选条件，让新轮次立即出现在结果第一页。
    trapFilter.value = createForm.trap.trim()
    credentialFilter.value = ''
    dateFilter.value = ''
    appliedQuery.value = { trap: trapFilter.value }
    page.value = 1
    reload()
    setTimeout(() => {
      showCreate.value = false
    }, 1200)
  } catch (error) {
    createMessage.value = error instanceof Error ? error.message : '补报登记失败'
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.archive-filter { align-items: flex-end; }
.result-hint { font-size: 12.5px; color: var(--muted, #50665e); margin: 0 0 10px; }
.archive-table-scroll { max-height: none; }
.archive-table { min-width: 1180px; }
.archive-table th, .archive-table td { vertical-align: top; }
.cell-trap { font-weight: 700; white-space: nowrap; }
.credential-code {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  background: #eef4ff;
  border: 1px solid #c7d8ff;
  color: #1e40af;
  border-radius: 6px;
  padding: 2px 7px;
  white-space: nowrap;
}
.mark-tag {
  display: inline-block;
  margin-left: 6px;
  font-size: 11px;
  background: #dce9cc;
  color: #163e32;
  border-radius: 999px;
  padding: 0 8px;
}
.state-pill {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  background: #eef2f7;
  color: #334155;
  border: 1px solid #d8dee6;
}
.state-pill[data-state='待接收'] { background: #fff7ed; color: #9a3412; border-color: #fdba74; }
.state-pill[data-state='待裁决'] { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }
.state-pill[data-state='待复称'] { background: #fefce8; color: #a16207; border-color: #fde047; }
.state-pill[data-state='已转交复称人'] { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; }
.state-pill[data-state='已结案·原秤单入账'],
.state-pill[data-state='已结案·新秤单核销'] { background: #ecfdf5; color: #047857; border-color: #6ee7b7; }
.reg-status { font-size: 12px; border-radius: 6px; padding: 2px 8px; background: #eef2f7; white-space: nowrap; }
.reg-status[data-status='已撤回'] { background: #fee2e2; color: #991b1b; }
.reg-status[data-status='已确认'] { background: #dcfce7; color: #166534; }
.reg-status[data-status='待确认'] { background: #fef9c3; color: #854d0e; }
.reg-status[data-status='草稿'] { background: #f1f5f9; color: #475569; }
.cell-slip { min-width: 170px; font-size: 12.5px; line-height: 1.5; }
.reweigher-line { display: block; color: #6d28d9; margin-top: 2px; }
.cell-destination { min-width: 150px; color: #334155; }
.pager {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  padding: 10px 14px;
}
.pager-info { font-size: 13px; color: #334155; }
.pager-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pager-size { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted, #50665e); }
.pager-size select { padding: 4px 6px; border: 1px solid #9eafa4; border-radius: 6px; font: inherit; }
.ok-text { color: #047857; }
.archive-modal { width: min(820px, 100%); }
.modal-tip { font-size: 12.5px; color: var(--muted, #50665e); margin: 0 0 12px; }
.create-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.create-field.span-2 { grid-column: 1 / -1; }
.create-grid .create-field input { width: 100%; }
@media (max-width: 720px) {
  .create-grid { grid-template-columns: 1fr; }
}
</style>
