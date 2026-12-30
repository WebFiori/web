<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { apiKey } from '../../api/data'
import { entryTitle, loadSearchIndex, searchEntries, type SearchHit } from '../../api/search'
import type { ApiSearchEntry, ApiSearchKind } from '../../api/types'

const route = useRoute()
const router = useRouter()
const version = computed(() => apiKey(route.params))

const field = ref<any>(null)
const query = ref('')
const entries = shallowRef<ApiSearchEntry[]>([])
const state = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')
const active = ref(0)

// On a phone the box is an icon that opens a bar over the header.
const { xs } = useDisplay()
const expanded = ref(false)
const shown = computed(() => !xs.value || expanded.value)

async function expand() {
  expanded.value = true
  await nextTick()
  field.value?.focus()
}

function collapse() {
  if (xs.value && query.value.trim() === '') expanded.value = false
}

const KIND_ICONS: Record<ApiSearchKind, string> = {
  class: 'mdi-alpha-c-box-outline',
  interface: 'mdi-alpha-i-box-outline',
  trait: 'mdi-alpha-t-box-outline',
  enum: 'mdi-alpha-e-box-outline',
  namespace: 'mdi-folder-outline',
  method: 'mdi-function',
  property: 'mdi-variable',
  constant: 'mdi-pound',
  case: 'mdi-format-list-bulleted',
}

const hits = computed<SearchHit[]>(() =>
  state.value === 'ready' ? searchEntries(entries.value, version.value, query.value) : []
)
const open = computed(() => query.value.trim() !== '')

// The index is loaded when the box is first used, not with the page.
async function ensureLoaded() {
  if (state.value === 'ready' || state.value === 'loading') return
  state.value = 'loading'
  try {
    entries.value = await loadSearchIndex(version.value)
    state.value = 'ready'
  } catch {
    state.value = 'failed'
  }
}

watch(query, (q) => { active.value = 0; if (q.trim()) ensureLoaded() })
watch(version, () => { state.value = 'idle'; entries.value = [] })

function go(hit: SearchHit | undefined) {
  if (!hit) return
  query.value = ''
  expanded.value = false
  router.push(hit.to)
}

function onFieldKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') { e.preventDefault(); active.value = Math.min(active.value + 1, hits.value.length - 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active.value = Math.max(active.value - 1, 0) }
  else if (e.key === 'Enter') { e.preventDefault(); go(hits.value[active.value]) }
  else if (e.key === 'Escape') { query.value = ''; expanded.value = false }
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault()
    if (shown.value) field.value?.focus()
    else expand()
  }
}
onMounted(() => document.addEventListener('keydown', onGlobalKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onGlobalKeydown))
</script>

<template>
  <div>
    <v-btn v-if="!shown" icon="mdi-magnify" variant="text" aria-label="Search the API reference" @click="expand" />
    <div v-else :class="{ 'api-search-bar': xs }" style="position: relative;">
    <v-text-field
      ref="field"
      v-model="query"
      placeholder="Search API"
      prepend-inner-icon="mdi-magnify"
      variant="outlined"
      density="compact"
      hide-details
      clearable
      autocomplete="off"
      aria-label="Search the API reference"
      class="api-search-field"
      @focus="ensureLoaded"
      @blur="collapse"
      @keydown="onFieldKeydown"
    />
    <v-menu
      :model-value="open"
      activator="parent"
      :close-on-content-click="false"
      :open-on-click="false"
      :open-on-focus="false"
      :retain-focus="false"
      :location="xs ? 'bottom' : 'bottom end'"
      offset="4"
      max-height="440"
      :width="xs ? '96vw' : 460"
    >
      <v-list v-if="hits.length" density="compact">
        <v-list-item
          v-for="(h, i) in hits"
          :key="h.to + h.entry.kind"
          :active="i === active"
          @click="go(h)"
          @mouseenter="active = i"
        >
          <template #prepend>
            <v-icon :icon="KIND_ICONS[h.entry.kind]" size="small" color="primary" class="mr-3" />
          </template>
          <v-list-item-title class="text-body-2 font-weight-medium">
            {{ h.entry.name }}
            <v-chip v-if="h.entry.deprecated" size="x-small" color="warning" variant="tonal" class="ml-1">Deprecated</v-chip>
          </v-list-item-title>
          <v-list-item-subtitle class="text-caption">{{ entryTitle(h.entry) }}</v-list-item-subtitle>
          <v-list-item-subtitle v-if="h.entry.summary" class="text-caption text-truncate">{{ h.entry.summary }}</v-list-item-subtitle>
        </v-list-item>
      </v-list>
      <v-card v-else>
        <v-card-text class="text-body-2 text-medium-emphasis">
          <template v-if="state === 'loading' || state === 'idle'">Loading the search index…</template>
          <template v-else-if="state === 'failed'">Search is not available right now.</template>
          <template v-else>No results found.</template>
        </v-card-text>
      </v-card>
    </v-menu>
    </div>
  </div>
</template>

<style>
.api-search-field { width: clamp(140px, 22vw, 260px); }
.api-search-bar {
  position: fixed !important;
  top: 0;
  left: 0;
  right: 0;
  height: 64px;
  z-index: 2500;
  display: flex;
  align-items: center;
  padding: 0 8px;
  background: rgb(var(--v-theme-surface));
}
.api-search-bar .api-search-field { width: 100%; }
</style>
