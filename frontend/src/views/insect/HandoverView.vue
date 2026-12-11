<template>
  <section class="page handover-page" data-testid="handover-page">
    <header class="page-head">
      <div>
        <RouterLink class="back-link" data-testid="back-to-archive" to="/insect">← 返回昆虫诱捕检索</RouterLink>
        <h2>旧交接页面 · {{ trapCode || '跨期回收轮次' }}</h2>
        <p class="page-desc">
          找到上周回收后重新打开的旧交接页：这里保留旧班、原回收日期、归还日期、独立托管凭据与后续去向；
          两个标签页 / 重开页面都以同一份持久化授权结论为准。
        </p>
      </div>
    </header>

    <div v-if="!round" class="handover-missing" data-testid="handover-missing">
      未找到该交接轮次（{{ String(route.params.id) }}）。
      <RouterLink to="/insect">回到昆虫诱捕检索</RouterLink>
    </div>

    <template v-else>
      <section class="handover-identity" data-testid="handover-identity">
        <div class="identity-main">
          <span class="identity-code" data-testid="handover-trap">{{ txt(round, F.trap) }}</span>
          <span class="identity-round" data-testid="handover-round">{{ txt(round, F.round) }}</span>
          <span class="state-pill" :data-state="txt(round, F.custodyState)">{{ txt(round, F.custodyState) }}</span>
        </div>
        <dl class="identity-facts">
          <div><dt>归还托管凭据</dt><dd data-testid="handover-credential">{{ txt(round, F.credential) }}</dd></div>
          <div><dt>原回收日期</dt><dd data-testid="handover-recover-date">{{ txt(round, F.recoverDate) }}</dd></div>
          <div><dt>原归还日期</dt><dd data-testid="handover-return-date">{{ txt(round, F.returnDate) }}</dd></div>
          <div><dt>旧班 / 交接班次</dt><dd data-testid="handover-shift">{{ txt(round, F.shift) }}</dd></div>
          <div><dt>实物保管人</dt><dd>{{ txt(round, F.custodian) }}</dd></div>
          <div><dt>后续去向</dt><dd data-testid="handover-destination">{{ txt(round, F.destination) }}</dd></div>
          <div v-if="txt(round, F.sampleDate)"><dt>采样日期 / 窗口</dt><dd>{{ txt(round, F.sampleDate) }}<span v-if="txt(round, F.window)">（{{ txt(round, F.window) }}）</span></dd></div>
        </dl>
      </section>

      <section v-if="siblings.length > 1" class="sibling-rounds" data-testid="sibling-rounds">
        <h3>同编号跨期轮次（独立凭据，不可替换）</h3>
        <div class="sibling-list">
          <RouterLink
            v-for="sib in siblings"
            :key="String(sib.id)"
            class="sibling-card"
            :class="{ active: String(sib.id) === String(round.id) }"
            :data-testid="`sibling-${txt(sib, F.credential)}`"
            :to="`/insect/round/${sib.id}`"
          >
            <span class="sibling-round-name">{{ txt(sib, F.round) }}</span>
            <span class="sibling-date">{{ txt(sib, F.recoverDate) }}</span>
            <span class="sibling-cred">{{ txt(sib, F.credential) }}</span>
            <span class="state-pill" :data-state="txt(sib, F.custodyState)">{{ txt(sib, F.custodyState) }}</span>
          </RouterLink>
        </div>
      </section>

      <section class="history-timeline-card" data-testid="trap-history">
        <div class="history-head">
          <h3>该诱捕器的跨期历史（末条历史按原回收日期定位）</h3>
          <button class="btn" type="button" data-testid="locate-last-history" @click="locateLast">定位末条历史</button>
        </div>
        <ol class="history-list">
          <li
            v-for="(item, index) in siblings"
            :id="`history-${item.id}`"
            :key="String(item.id)"
            class="history-item"
            :class="{ 'history-last': index === siblings.length - 1 }"
            :data-testid="index === siblings.length - 1 ? 'history-last' : `history-item-${item.id}`"
          >
            <span class="history-dot"></span>
            <div class="history-body">
              <strong>{{ txt(item, F.round) }}</strong>
              <span class="history-date" data-testid="history-date">{{ txt(item, F.recoverDate) }}</span>
              <span class="history-cred">{{ txt(item, F.credential) }}</span>
              <span class="history-state">{{ txt(item, F.custodyState) }} · 登记{{ item.status }}</span>
            </div>
          </li>
        </ol>
      </section>

      <CustodyPanel :round-key="round.id" @changed="reload" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

import CustodyPanel from '@/components/CustodyPanel.vue'
import { getArchiveRows, getRound } from '@/api/insect-archive-service'
import { useStoreSync } from '@/composables/useStoreSync'
import type { EntryRow } from '@/data/types'
import { F, roundsForTrap, txt } from '@/domain/insect-archive'

const route = useRoute()
const round = ref<EntryRow | null>(null)

const trapCode = computed(() => (round.value ? txt(round.value, F.trap) : ''))
const siblings = ref<EntryRow[]>([])

function reload() {
  const current = getRound(route.params.id as string) ?? null
  round.value = current
  if (current) {
    siblings.value = roundsForTrap(getArchiveRows(), txt(current, F.trap))
  } else {
    siblings.value = []
  }
}

useStoreSync(reload)
reload()

function locateLast() {
  if (!siblings.value.length) return
  const last = siblings.value[siblings.value.length - 1]
  document.getElementById(`history-${last.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
</script>

<style scoped>
.back-link { display: inline-block; margin-bottom: 10px; font-size: 13px; color: var(--brand, #175849); text-decoration: none; }
.handover-missing { background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 10px; padding: 24px; color: #991b1b; }
.handover-identity { background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 12px; padding: 18px; }
.identity-main { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.identity-code { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; color: #173c32; }
.identity-round { font-size: 15px; color: #334155; font-weight: 600; }
.identity-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 16px; margin: 0; }
.identity-facts div { background: #f8faf8; border: 1px solid #e4ebe6; border-radius: 8px; padding: 8px 10px; }
.identity-facts dt { font-size: 12px; color: var(--muted, #50665e); }
.identity-facts dd { margin: 2px 0 0; font-size: 13px; line-height: 1.5; word-break: break-all; }
.sibling-rounds, .history-timeline-card { background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 12px; padding: 16px 18px; margin-top: 14px; }
.sibling-rounds h3, .history-head h3 { font-size: 15px; margin: 0; }
.sibling-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; margin-top: 12px; }
.sibling-card { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--border, #cfdbd5); border-radius: 10px; padding: 10px 12px; text-decoration: none; color: inherit; background: #fcfdfc; }
.sibling-card.active { border-color: var(--brand, #175849); box-shadow: 0 0 0 2px rgb(23 88 73 / 18%); background: #f2f7f3; }
.sibling-round-name { font-weight: 700; font-size: 13.5px; }
.sibling-date { font-family: 'IBM Plex Mono', monospace; font-size: 12.5px; color: #173c32; }
.sibling-cred { font-family: 'IBM Plex Mono', monospace; font-size: 11.5px; color: #1e40af; word-break: break-all; }
.history-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.history-list { list-style: none; margin: 14px 0 0; padding: 0 0 0 6px; }
.history-item { position: relative; display: flex; gap: 12px; padding: 0 0 14px 18px; border-left: 2px solid #d8e2db; margin-left: 6px; }
.history-item:last-child { border-left-color: transparent; padding-bottom: 0; }
.history-dot { position: absolute; left: -7px; top: 4px; width: 12px; height: 12px; border-radius: 50%; background: #708c70; border: 2px solid #fff; box-shadow: 0 0 0 1px #708c70; }
.history-last .history-dot { background: #ab6e29; box-shadow: 0 0 0 1px #ab6e29; }
.history-last { background: #fff8ec; border-radius: 8px; }
.history-body { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
.history-date { font-family: 'IBM Plex Mono', monospace; font-weight: 700; color: #173c32; }
.history-cred { font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #1e40af; }
.history-state { font-size: 12px; color: var(--muted, #50665e); }
.state-pill { display: inline-block; border-radius: 999px; padding: 1px 10px; font-size: 11.5px; font-weight: 700; background: #eef2f7; color: #334155; border: 1px solid #d8dee6; align-self: flex-start; }
.state-pill[data-state='待接收'] { background: #fff7ed; color: #9a3412; border-color: #fdba74; }
.state-pill[data-state='待裁决'] { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }
.state-pill[data-state='待复称'] { background: #fefce8; color: #a16207; border-color: #fde047; }
.state-pill[data-state='已转交复称人'] { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; }
.state-pill[data-state='已结案·原秤单入账'],
.state-pill[data-state='已结案·新秤单核销'] { background: #ecfdf5; color: #047857; border-color: #6ee7b7; }
</style>
