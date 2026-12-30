<script setup lang="ts">
import { computed, nextTick, shallowRef, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiKey, loadElement, loadManifest, namespaceToPath } from '../api/data'
import { namePath } from '../api/group'
import { setHead } from '../api/head'
import { loadAncestors } from '../api/inherit'
import { pathToName, resolvePath, type Resolved } from '../api/resolve'
import type { ApiElement, ApiManifest, ApiRoot } from '../api/types'
import ApiElementView from '../components/api/ApiElement.vue'
import ApiNamespace from '../components/api/ApiNamespace.vue'
import ApiSidebar from '../components/api/ApiSidebar.vue'

type Found = Exclude<Resolved, { type: 'notfound' }>

const route = useRoute()
const version = computed(() => apiKey(route.params))
const isAddon = computed(() => Boolean(route.params.slug))
const path = computed(() => String(route.params.path))

const manifest = shallowRef<ApiManifest | null>(null)
const found = shallowRef<Found | null>(null)
const element = shallowRef<ApiElement | null>(null)
const ancestors = shallowRef<ApiElement[]>([])
const missing = ref(false)
const loading = ref(false)
const mobileNavOpen = ref(false)
let token = 0

// Types are linked to the packages of this page, and for an add-on also to the
// standard libraries, which its signatures refer to.
const standardRoots = shallowRef<ApiRoot[]>([])
const roots = computed<ApiRoot[]>(() => [
  ...(manifest.value?.packages.map(p => ({ namespace: p.namespace, base: `/api/${version.value}` })) ?? []),
  ...(isAddon.value ? standardRoots.value : []),
])

const crumbs = computed(() => {
  const f = found.value
  if (!f) return []
  const v = version.value
  const items = [
    ...(isAddon.value
      ? [{ title: 'API', to: '/api/latest' }, { title: 'Add-ons', to: '/api/addons' }]
      : [{ title: 'API', to: `/api/${v}` }]),
    { title: f.pkg.name, to: `/api/${v}/${namespaceToPath(f.pkg.namespace)}` },
  ]
  if (f.node.name !== f.pkg.namespace) {
    items.push({ title: f.node.name, to: `/api/${v}/${namePath(f.node.name)}` })
  }
  if (f.type === 'element') {
    items.push({ title: f.entry.name, to: `/api/${v}/${namePath(f.node.name)}/${f.entry.name}` })
  }
  // The last item is the current page, so it is not a link.
  return items.map((c, i) => (i === items.length - 1 ? { title: c.title, disabled: true } : c))
})

const outline = computed(() => {
  const e = element.value
  if (!e || found.value?.type !== 'element') return []
  const section = (title: string, prefix: string, names: string[]) => ({
    title,
    items: names.map(n => ({ id: `${prefix}-${n}`, title: n })),
  })
  return [
    section('Cases', 'case', (e.cases ?? []).map(c => c.name)),
    section('Constants', 'constant', e.constants.map(c => c.name)),
    section('Properties', 'property', e.properties.map(p => p.name)),
    section('Methods', 'method', e.methods.map(m => m.name)),
  ].filter(s => s.items.length)
})

function clip(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? clean.slice(0, max - 1).trimEnd() + '…' : clean
}

function applyHead(f: Found, el: ApiElement | null) {
  const v = version.value
  const p = `/api/${v}/${path.value}`
  if (f.type === 'element' && el) {
    setHead({
      title: `${el.shortName} | ${el.namespace} | WebFiori API`,
      description: clip(el.summary || `The ${el.shortName} ${el.kind} of the ${f.pkg.name} library (${el.namespace}).`),
      path: p,
    })
  } else {
    setHead({
      title: `${f.node.name} | ${f.pkg.name} | WebFiori API`,
      description: clip(`Classes and interfaces in the ${f.node.name} namespace of the WebFiori ${f.pkg.name} library, version ${f.pkg.version}.`),
      path: p,
    })
  }
}

async function load() {
  const mine = ++token
  loading.value = true
  try {
    const m = await loadManifest(version.value)
    if (isAddon.value && !standardRoots.value.length) {
      try {
        const standard = await loadManifest('latest')
        standardRoots.value = standard.packages.map(p => ({ namespace: p.namespace, base: '/api/latest' }))
      } catch { /* the types are then shown without links */ }
    }
    const r = await resolvePath(version.value, m, path.value)
    const el = r.type === 'element' ? await loadElement(version.value, pathToName(path.value)) : null
    const parents = el ? await loadAncestors(version.value, el) : []
    if (mine !== token) return
    manifest.value = m
    if (r.type === 'notfound') {
      found.value = null
      element.value = null
      missing.value = true
      setHead({
        title: 'Not found | WebFiori API',
        description: 'This page of the API reference does not exist.',
        path: `/api/${version.value}/${path.value}`,
        noindex: true,
      })
    } else {
      found.value = r
      element.value = el
      ancestors.value = parents
      missing.value = false
      applyHead(r, el)
      await nextTick()
      if (route.hash) document.getElementById(decodeURIComponent(route.hash.slice(1)))?.scrollIntoView()
    }
  } catch {
    if (mine !== token) return
    found.value = null
    element.value = null
    missing.value = true
    setHead({
      title: 'Not found | WebFiori API',
      description: 'This page of the API reference does not exist.',
      path: `/api/${version.value}/${path.value}`,
      noindex: true,
    })
  } finally {
    if (mine === token) loading.value = false
  }
}

watch([version, path], load, { immediate: true })
watch(path, () => { mobileNavOpen.value = false })
</script>

<template>
  <v-container fluid class="py-6">
    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" aria-label="Loading" />

    <!-- On small screens the sidebar is opened on request, above the content. -->
    <v-row v-if="found && manifest && !missing" class="d-md-none">
      <v-col cols="12">
        <v-btn variant="tonal" size="small" block prepend-icon="mdi-file-tree" :aria-expanded="mobileNavOpen" @click="mobileNavOpen = !mobileNavOpen">
          Browse {{ found.pkg.name }}
        </v-btn>
        <ApiSidebar
          v-if="mobileNavOpen"
          class="mt-2"
          :version="version"
          :packages="manifest.packages"
          :pkg="found.pkg"
          :tree="found.tree"
          :active="found.node"
        />
      </v-col>
    </v-row>

    <v-row v-if="found && manifest && !missing">
      <v-col cols="12" md="3" class="d-none d-md-block">
        <ApiSidebar :version="version" :packages="manifest.packages" :pkg="found.pkg" :tree="found.tree" :active="found.node" />
      </v-col>

      <v-col cols="12" :md="found.type === 'element' ? 7 : 9">
        <v-breadcrumbs :items="crumbs" density="compact" class="px-0 pt-0" />
        <ApiElementView v-if="found.type === 'element' && element" :version="version" :element="element" :ancestors="ancestors" :roots="roots" />
        <ApiNamespace v-else-if="found.type === 'namespace'" :version="version" :pkg="found.pkg" :node="found.node" />
      </v-col>

      <v-col v-if="outline.length" cols="12" md="2" class="d-none d-md-block">
        <div class="sticky-sidebar">
          <div class="text-caption text-medium-emphasis font-weight-bold mb-2">ON THIS PAGE</div>
          <nav class="toc-nav">
            <template v-for="s in outline" :key="s.title">
              <div class="text-caption text-medium-emphasis mt-2">{{ s.title }}</div>
              <a v-for="i in s.items" :key="i.id" :href="`#${i.id}`" class="toc-link text-body-2">{{ i.title }}</a>
            </template>
          </nav>
        </div>
      </v-col>
    </v-row>

    <v-container v-else-if="missing">
      <h1 class="text-h4 font-weight-bold mb-2">Not found</h1>
      <p class="text-medium-emphasis mb-4">There is nothing at this address in the API reference.</p>
      <v-btn :to="`/api/${version}`" color="primary" variant="tonal">Back to the API reference</v-btn>
    </v-container>
  </v-container>
</template>
