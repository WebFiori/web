<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiKey, loadManifest, namespaceToPath } from '../api/data'
import { setHead } from '../api/head'
import type { ApiManifest } from '../api/types'
import { packages as catalog, type WebFioriPackage } from '../data/packages'

const route = useRoute()
const version = computed(() => apiKey(route.params))

const manifest = ref<ApiManifest | null>(null)
const failed = ref(false)

const GROUP_ICONS: Record<string, string> = {
  Core: 'mdi-cube-outline',
  Data: 'mdi-database',
  Output: 'mdi-palette',
  Tooling: 'mdi-wrench',
  Utility: 'mdi-toolbox',
}

interface Card {
  info: WebFioriPackage
  version: string
  elements: number
  to: string
}

// Packages come from the manifest of the release, grouped by the catalog. A package
// that the release does not contain is not listed.
const groups = computed(() => {
  if (!manifest.value) return []
  const built = new Map(manifest.value.packages.map(p => [p.slug, p]))
  const result: { name: string; icon: string; cards: Card[] }[] = []
  for (const info of catalog) {
    const entry = built.get(info.slug)
    if (!entry) continue
    let group = result.find(g => g.name === info.group)
    if (!group) {
      group = { name: info.group, icon: GROUP_ICONS[info.group] ?? 'mdi-package-variant', cards: [] }
      result.push(group)
    }
    group.cards.push({
      info,
      version: entry.version,
      elements: entry.elements,
      to: `/api/${version.value}/${namespaceToPath(info.namespace)}`,
    })
  }
  return result
})

const heading = computed(() => {
  const m = manifest.value
  if (!m) return 'API Reference'
  if (m.frameworkVersion) return `API Reference for WebFiori ${m.frameworkVersion}`
  // An add-on has one package and no framework version.
  const p = m.packages[0]
  return p ? `API Reference for WebFiori ${p.name} ${p.version}` : 'API Reference'
})

const isAddon = computed(() => manifest.value !== null && !manifest.value.frameworkVersion)

watch(
  version,
  async (v) => {
    manifest.value = null
    failed.value = false
    try {
      manifest.value = await loadManifest(v)
      const m = manifest.value
      const addon = m.frameworkVersion ? null : m.packages[0]
      setHead({
        title: addon
          ? `API Reference | WebFiori ${addon.name} ${m.releaseLine ?? ''}`.trim()
          : `API Reference | WebFiori ${m.releaseLine ?? ''}`.trim(),
        description: addon
          ? `Classes, interfaces and methods of the WebFiori ${addon.name} library ${addon.version}.`
          : `Classes, interfaces and methods of the WebFiori framework ${m.frameworkVersion ?? ''} and its standard libraries.`.replace(/\s+/g, ' '),
        path: `/api/${v}`,
      })
    } catch {
      failed.value = true
      // A version that does not exist is not a page, even though the host answers 200.
      setHead({
        title: 'API Reference not found | WebFiori',
        description: 'This version of the API reference does not exist.',
        path: `/api/${v}`,
        noindex: true,
      })
    }
  },
  { immediate: true }
)
</script>

<template>
  <v-container class="py-12">
    <template v-if="manifest">
      <h1 class="text-h3 font-weight-bold mb-2">{{ heading }}</h1>
      <p v-if="isAddon" class="text-medium-emphasis mb-8">
        An optional library with its own release cycle. It is not part of a framework release.
      </p>
      <p v-else class="text-medium-emphasis mb-8">
        Classes, interfaces and methods of the framework and its standard libraries, as shipped with this release.
        Each library lists the version this release installs.
      </p>

      <div v-for="group in groups" :key="group.name" class="mb-8">
        <h2 class="text-h5 font-weight-bold mb-4">{{ group.name }}</h2>
        <v-row>
          <v-col v-for="card in group.cards" :key="card.info.slug" cols="12" sm="6" md="4">
            <v-card height="100%" variant="outlined" class="pa-3" :to="card.to">
              <div class="d-flex align-center mb-2">
                <v-icon :icon="group.icon" color="primary" class="mr-2" />
                <span class="text-body-1 font-weight-bold">{{ card.info.name }}</span>
                <v-spacer />
                <v-chip size="x-small" variant="tonal">{{ card.version }}</v-chip>
              </div>
              <code class="text-caption text-medium-emphasis">{{ card.info.namespace }}</code>
              <v-card-text class="px-0 pb-0 text-body-2">{{ card.info.description }}</v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </div>
    </template>

    <template v-else-if="failed">
      <h1 class="text-h4 font-weight-bold mb-2">API reference not found</h1>
      <p class="text-medium-emphasis mb-4">There is no API reference for the version “{{ version }}”.</p>
      <v-btn to="/api/latest" color="primary" variant="tonal">Go to the latest version</v-btn>
    </template>

    <v-progress-linear v-else indeterminate color="primary" aria-label="Loading the API reference" />
  </v-container>
</template>
