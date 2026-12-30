import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import Home from './pages/Home.vue'
import Features from './pages/Features.vue'
import GettingStarted from './pages/GettingStarted.vue'
import Documentation from './pages/Documentation.vue'
import DocViewer from './pages/DocViewer.vue'
import Libraries from './pages/Libraries.vue'
import Contributing from './pages/Contributing.vue'
import V3Release from './pages/V3Release.vue'
import Blog from './pages/Blog.vue'
import BlogPost from './pages/BlogPost.vue'

const routes: RouteRecordRaw[] = [
  { path: '/', component: Home },
  { path: '/v3', component: V3Release },
  { path: '/features', component: Features },
  { path: '/getting-started', component: GettingStarted },
  { path: '/docs', component: Documentation },
  { path: '/docs/:slug', component: DocViewer },
  { path: '/blog', component: Blog },
  { path: '/blog/:slug', component: BlogPost },
  { path: '/libraries', component: Libraries },
  { path: '/api', redirect: '/api/latest' },
  { path: '/api/addons', component: () => import('./pages/ApiAddons.vue') },
  { path: '/api/addons/:slug', redirect: to => `/api/addons/${String(to.params.slug)}/latest` },
  { path: '/api/addons/:slug/:version', component: () => import('./pages/ApiIndex.vue') },
  { path: '/api/addons/:slug/:version/:path(.+)', component: () => import('./pages/ApiBrowser.vue') },
  { path: '/api/:version', component: () => import('./pages/ApiIndex.vue') },
  { path: '/api/:version/:path(.+)', component: () => import('./pages/ApiBrowser.vue') },
  { path: '/contributing', component: Contributing },
]

export default createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    // A link to an anchor of the same page scrolls to the anchor. On a new page the
    // anchor may not be rendered yet, so such a page scrolls itself once it has loaded.
    if (to.hash && to.path === from.path) {
      let id = to.hash.slice(1)
      try { id = decodeURIComponent(id) } catch { /* keep the raw value */ }
      const el = document.getElementById(id)
      if (el) return { el, top: 80 }
    }
    return { top: 0 }
  },
})
