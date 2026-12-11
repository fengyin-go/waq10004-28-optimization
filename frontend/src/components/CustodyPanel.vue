<template>
  <section class="custody-panel" data-testid="custody-panel" :data-credential="credential">
    <header class="custody-head">
      <div>
        <h3>归还托管凭据办理</h3>
        <p class="custody-cred-line">
          凭据编号
          <strong data-testid="credential-id">{{ credential || '—' }}</strong>
          <span class="custody-state-badge" :data-state="state" data-testid="custody-state">{{ state || '未找到轮次' }}</span>
        </p>
      </div>
      <RouterLink class="link custody-archive-link" :to="`/insect/round/${round?.id ?? roundKey}`">
        打开旧交接页面
      </RouterLink>
    </header>

    <div v-if="!round" class="custody-missing" data-testid="custody-missing">
      未找到凭据 {{ String(roundKey) }} 对应的回收轮次，请返回昆虫诱捕检索重新选择。
    </div>

    <template v-else>
      <dl class="custody-facts">
        <div><dt>诱捕器编号</dt><dd data-testid="custody-trap">{{ txt(round, F.trap) }}</dd></div>
        <div><dt>归还轮次</dt><dd>{{ txt(round, F.round) }}</dd></div>
        <div><dt>原回收日期</dt><dd data-testid="custody-recover-date">{{ txt(round, F.recoverDate) }}</dd></div>
        <div><dt>归还日期</dt><dd data-testid="custody-return-date">{{ txt(round, F.returnDate) }}</dd></div>
        <div><dt>交接班次（旧班）</dt><dd>{{ txt(round, F.shift) }}</dd></div>
        <div><dt>采样日期 / 窗口</dt><dd>{{ txt(round, F.sampleDate) }}<span v-if="txt(round, F.window)">（{{ txt(round, F.window) }}）</span></dd></div>
        <div><dt>实物由谁保管</dt><dd data-testid="custodian">{{ txt(round, F.custodian) }}</dd></div>
        <div><dt>后续去向</dt><dd>{{ txt(round, F.destination) }}</dd></div>
      </dl>

      <div class="custody-slip-grid">
        <article class="custody-card" data-testid="slip-card">
          <h4>入库秤单</h4>
          <p>秤单编号：<strong data-testid="slip-no">{{ txt(round, F.slipNo) || '无' }}</strong></p>
          <p>秤重：<strong data-testid="slip-weight">{{ slipWeightText }}</strong></p>
          <p>签章：<span data-testid="slip-seal">{{ txt(round, F.slipSeal) || '无签章秤单' }}</span></p>
          <p>状态：{{ txt(round, F.slipState) }}</p>
        </article>
        <article class="custody-card" data-testid="reweigher-card">
          <h4>具名授权复称</h4>
          <p>授权复称人：<strong data-testid="reweigher-name">{{ txt(round, F.reweigher) || '本件无具名复称授权' }}</strong></p>
          <p>任务状态：<span data-testid="reweigh-task">{{ txt(round, F.reweighTask) }}</span></p>
          <p v-if="txt(round, F.claimNo)">领件号：<strong data-testid="claim-no">{{ txt(round, F.claimNo) }}</strong></p>
          <p v-if="txt(round, F.claimer)">领取人 / 时间：{{ txt(round, F.claimer) }} · {{ txt(round, F.claimTime) }}</p>
          <p v-if="bookedWeight > 0">已入账：<strong data-testid="booked-weight">{{ bookedWeight }} 克</strong>（{{ txt(round, F.bookedBy) }}，{{ txt(round, F.bookedTime) }}）</p>
        </article>
      </div>

      <div class="custody-operator-row">
        <label class="custody-field">
          <span>验收经办人（接班员）</span>
          <input v-model="operator" data-testid="custody-operator" placeholder="接班员姓名" />
        </label>
        <label class="custody-field">
          <span>复称领取人（须为具名授权人）</span>
          <input v-model="claimant" data-testid="claimant-input" placeholder="具名复称人姓名" />
        </label>
      </div>

      <div class="custody-actions">
        <button class="btn primary" type="button" data-testid="custody-receive" @click="run({ kind: 'receive', operator: operator })">
          ① 查清保管人并实际接收
        </button>
        <button class="btn" type="button" data-testid="settle-slip" @click="run({ kind: 'settleSlip', operator: operator })">
          ② 按签章秤单结案入账<template v-if="slipWeight > 0">（{{ slipWeight }} 克）</template>
        </button>
        <button class="btn" type="button" data-testid="route-reweigh" @click="run({ kind: 'routeReweigh', operator: operator })">
          ②′ 原秤单列为待复称
        </button>
        <button class="btn" type="button" data-testid="claim-reweigh" @click="run({ kind: 'claim', claimant: claimant })">
          ③ 具名复称人领取这箱
        </button>
      </div>

      <div class="custody-reweigh-form">
        <label class="custody-field">
          <span>新秤单编号（交回秤单）</span>
          <input v-model="newSlipNo" data-testid="new-slip-no" placeholder="例如 SCALE-T28-W1-NEW" />
        </label>
        <label class="custody-field narrow">
          <span>复称重量（克）</span>
          <input v-model.number="weightGrams" type="number" min="0" step="0.1" data-testid="reweigh-weight" />
        </label>
        <button class="btn primary" type="button" data-testid="submit-reweigh" @click="submitReweigh">
          ④ 交回新秤单并核销重量
        </button>
      </div>

      <p
        v-if="message"
        class="custody-message"
        :class="messageKind === 'ok' ? 'ok' : 'error'"
        role="status"
        aria-live="polite"
        data-testid="custody-message"
      >
        {{ message }}
      </p>

      <div v-if="conclusion" class="custody-conclusion" data-testid="custody-conclusion" :data-conclusion-state="state">
        <strong>当前实际结论：</strong>{{ conclusion }}
      </div>

      <div class="custody-trail">
        <h4>交接轨迹（两页面重开以这里的持久化结论为准）</h4>
        <ol>
          <li v-for="(event, index) in trail" :key="index" data-testid="trail-event">
            <time>{{ event.at }}</time>
            <span>{{ event.text }}</span>
          </li>
        </ol>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { getRound, performCustody } from '@/api/insect-archive-service'
import { useStoreSync } from '@/composables/useStoreSync'
import type { EntryRow } from '@/data/types'
import {
  AUTHORIZED_REWEIGHER,
  CST,
  F,
  readTrail,
  txt,
  num,
  type CustodyActionInput,
  type TrailEvent,
} from '@/domain/insect-archive'

const props = defineProps<{ roundKey: string | number }>()
const emit = defineEmits<{ changed: [] }>()

const round = ref<EntryRow | null>(null)
const message = ref('')
const messageKind = ref<'ok' | 'error'>('ok')
const operator = ref('接班员')
const claimant = ref('')
const newSlipNo = ref('')
const weightGrams = ref<number | string>(6)

const credential = computed(() => (round.value ? txt(round.value, F.credential) : String(props.roundKey)))
const state = computed(() => (round.value ? txt(round.value, F.custodyState) : ''))
const trail = computed<TrailEvent[]>(() => (round.value ? readTrail(round.value) : []))
const slipWeight = computed(() => num(round.value, F.slipWeight))
const bookedWeight = computed(() => num(round.value, F.bookedWeight))
const slipWeightText = computed(() => {
  if (!round.value) return '—'
  const raw = round.value[F.slipWeight]
  return raw === '' || raw === undefined || raw === null ? '未登记' : `${String(raw)} 克`
})

const conclusion = computed(() => {
  if (!round.value) return ''
  switch (state.value) {
    case CST.SLIP_CLOSED:
      return `已沿原签章秤单结案并入账 ${bookedWeight.value} 克；具名复称人的同号称量任务已关闭，不能再领取。`
    case CST.WRITTEN_OFF:
      return `复称领件已归还并交回新秤单，重量 ${bookedWeight.value} 克已核销，本凭据结案。`
    case CST.TRANSFERRED:
      return `复称有效领件已发出，箱子已转交具名复称人「${txt(round.value, F.claimer)}」；在箱子归还并交回新秤单前，旧秤单销账被锁定。`
    case CST.REWEIGH_PENDING:
      return `原秤单已列为待复称，等待具名授权复称人「${txt(round.value, F.reweigher) || AUTHORIZED_REWEIGHER}」领取。`
    case CST.DECIDING:
      return '实物已实际接收并核对保管人，等待选择「原秤单结案」或「列为待复称」。'
    case CST.PENDING:
      return '凭据有效、实物在保管中，尚未实际接收。'
    default:
      return ''
  }
})

function reload() {
  const latest = getRound(props.roundKey)
  round.value = latest ?? null
  // 领取人默认填入本件凭据上具名授权的复称人；没有授权人的轮次留空，
  // 不能把 T-28 上周件的具名复称人带到其它轮次。
  claimant.value = latest ? txt(latest, F.reweigher) : ''
}

// 父页面切换凭据 / 轮次时，面板必须载入新轮次（组件实例会被复用）。
watch(
  () => props.roundKey,
  () => {
    message.value = ''
    messageKind.value = 'ok'
    newSlipNo.value = ''
    weightGrams.value = 6
    reload()
  },
)

useStoreSync(reload)
reload()

async function run(action: CustodyActionInput) {
  message.value = ''
  try {
    const result = performCustody(props.roundKey, action)
    messageKind.value = result.ok ? 'ok' : 'error'
    message.value = result.message
    if (result.round) round.value = result.round
    if (result.ok) emit('changed')
    // 以落盘后的最新行刷新（跨标签结论也会经 storage 事件再次同步）。
    reload()
  } catch (error) {
    messageKind.value = 'error'
    message.value = error instanceof Error ? error.message : '托管动作执行失败'
  }
}

function submitReweigh() {
  const weight = Number(weightGrams.value)
  void run({
    kind: 'submitReweigh',
    newSlipNo: newSlipNo.value,
    weightGrams: Number.isFinite(weight) ? weight : 0,
    operator: operator.value,
  })
}
</script>

<style scoped>
.custody-panel {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 12px;
  padding: 18px;
  margin: 14px 0;
}
.custody-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.custody-head h3 { margin: 0 0 6px; font-size: 18px; }
.custody-cred-line { margin: 0; font-size: 14px; color: #334155; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.custody-state-badge {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 12px;
  font-size: 12px;
  font-weight: 700;
  background: #eef2f7;
  color: #334155;
  border: 1px solid var(--border, #cfdbd5);
}
.custody-state-badge[data-state='待接收'] { background: #fff7ed; color: #9a3412; border-color: #fdba74; }
.custody-state-badge[data-state='待裁决'] { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }
.custody-state-badge[data-state='待复称'] { background: #fefce8; color: #a16207; border-color: #fde047; }
.custody-state-badge[data-state='已转交复称人'] { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; }
.custody-state-badge[data-state='已结案·原秤单入账'],
.custody-state-badge[data-state='已结案·新秤单核销'] { background: #ecfdf5; color: #047857; border-color: #6ee7b7; }
.custody-missing { color: #b42318; padding: 12px 0; }
.custody-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px 16px;
  margin: 14px 0;
}
.custody-facts div { background: #f8faf8; border: 1px solid #e4ebe6; border-radius: 8px; padding: 8px 10px; }
.custody-facts dt { font-size: 12px; color: var(--muted, #50665e); margin-bottom: 2px; }
.custody-facts dd { margin: 0; font-size: 13px; line-height: 1.5; word-break: break-all; }
.custody-slip-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.custody-card { border: 1px solid var(--border, #cfdbd5); border-radius: 10px; padding: 12px; background: #fcfdfc; }
.custody-card h4 { margin: 0 0 8px; font-size: 14px; color: #173c32; }
.custody-card p { margin: 4px 0; font-size: 13px; line-height: 1.5; }
.custody-operator-row { display: flex; gap: 12px; flex-wrap: wrap; margin: 14px 0 10px; }
.custody-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted, #50665e); flex: 1 1 240px; }
.custody-field.narrow { flex: 0 0 150px; }
.custody-field input { border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; font: inherit; font-size: 13px; }
.custody-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.custody-reweigh-form { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; margin-top: 12px; padding: 12px; background: #f6f8f5; border-radius: 10px; border: 1px dashed var(--border, #cfdbd5); }
.custody-reweigh-form .custody-field { margin: 0; }
.custody-message { margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.6; }
.custody-message.ok { background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; }
.custody-message.error { background: #fef2f2; border: 1px solid #fca5a5; color: #991b1b; }
.custody-conclusion { margin-top: 10px; padding: 10px 12px; border-radius: 8px; background: #eef4ff; border: 1px solid #bfd3ff; color: #1e3a8a; font-size: 13px; line-height: 1.6; }
.custody-trail { margin-top: 14px; border-top: 1px solid var(--border, #cfdbd5); padding-top: 10px; }
.custody-trail h4 { font-size: 14px; margin: 0 0 8px; }
.custody-trail ol { margin: 0; padding-left: 0; list-style: none; }
.custody-trail li { display: grid; grid-template-columns: 150px 1fr; gap: 10px; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; font-size: 12.5px; line-height: 1.6; }
.custody-trail time { color: var(--muted, #50665e); font-family: 'IBM Plex Mono', monospace; }
.custody-archive-link { font-size: 13px; white-space: nowrap; }
@media (max-width: 720px) {
  .custody-trail li { grid-template-columns: 1fr; gap: 2px; }
}
</style>
