import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import InsectArchiveView from '@/views/insect/InsectArchiveView.vue'
import HandoverView from '@/views/insect/HandoverView.vue'
import HabitatReceptionView from '@/views/habitat/HabitatReceptionView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    // 昆虫诱捕：跨期回收检索（分页渲染，3200 条档案首屏只渲染当前页）
    { path: '/insect', name: 'insect-archive', component: InsectArchiveView },
    // 旧交接页面：单个回收轮次 / 托管凭据
    { path: '/insect/round/:id', name: 'insect-round', component: HandoverView },
    // 栖息地评估：凭归还托管凭据实际接收与裁决
    { path: '/habitat', name: 'habitat-reception', component: HabitatReceptionView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
