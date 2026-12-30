<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { loadManifest } from '../api/data'
import { setHead } from '../api/head'
import type { ApiManifest } from '../api/types'
import { addons, type WebFioriPackage } from '../data/packages'

interface Entry {
  info: WebFioriPackage
  manifest: ApiManifest
}

const entries = ref<Entry[]>([])
const loading = ref(true)

onMounted(async () => {
  setHead({
    title: 'Add-on libraries | WebFiori API Reference',
    description: 'API reference of the optional WebFiori libraries, which have their own release cycle and are not part of a framework release.',
    path: '/api/addons',
  })
  // An add-on that has not been built is left out.
  const results = await Promise.all(addons.map(async (info): Promise<Entry | null> => {
    try {
      return { info, manifest: await loadManifest(`addons/${info.slug}/latest`) }
    } catch {
      return null
    }
  }))
  entries.value = results.filter((e): e is Entry => e !== null)
  loading.value = false
})
</script>

<template>
  <v-container class="py-12">
    <h1 class="text-h3 font-weight-bold mb-2">Add-on libraries</h1>
    <p class="text-medium-emphasis mb-8">
      Optional libraries with their own release cycle. They are not part of a framework release.
    </p>
    <v-progress-linear v-if="loading" indeterminate color="primary" aria-label="Loading" />
    <v-row v-else>
      <v-col v-for="e in entries" :key="e.info.slug" cols="12" sm="6" md="4">
        <v-card height="100%" variant="outlined" class="pa-3" :to="`/api/addons/${e.info.slug}/latest`">
          <div class="d-flex align-center mb-2">
            <v-icon icon="mdi-puzzle-outline" color="primary" class="mr-2" />
            <span class="text-body-1 font-weight-bold">{{ e.info.name }}</span>
            <v-spacer />
            <v-chip size="x-small" variant="tonal">{{ e.manifest.packages[0]?.version }}</v-chip>
          </div>
          <code class="text-caption text-medium-emphasis">{{ e.info.namespace }}</code>
          <v-card-text class="px-0 pb-0 text-body-2">{{ e.info.description }}</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
