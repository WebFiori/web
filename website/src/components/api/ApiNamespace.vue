<script setup lang="ts">
import { computed } from 'vue'
import { groupElements, namePath } from '../../api/group'
import type { NamespaceNode } from '../../api/resolve'
import type { ApiManifestPackage } from '../../api/types'
import { packages as catalog } from '../../data/packages'

const props = defineProps<{
  version: string
  pkg: ApiManifestPackage
  node: NamespaceNode
}>()

const isRoot = computed(() => props.node.name === props.pkg.namespace)
const info = computed(() => catalog.find(p => p.slug === props.pkg.slug))
const groups = computed(() => groupElements(props.node.elements))
const base = computed(() => `/api/${props.version}`)
</script>

<template>
  <div>
    <div class="d-flex align-center flex-wrap ga-2 mb-2">
      <h1 class="text-h4 font-weight-bold">{{ node.name }}</h1>
      <v-chip v-if="isRoot" size="small" variant="tonal">{{ pkg.name }} {{ pkg.version }}</v-chip>
    </div>

    <template v-if="isRoot">
      <p v-if="info" class="text-medium-emphasis mb-4">{{ info.description }}</p>
      <pre class="api-install pa-3 mb-6"><code>composer require {{ pkg.composer }}</code></pre>
    </template>

    <template v-if="node.children.length">
      <h2 class="text-h6 font-weight-bold mb-2">Namespaces</h2>
      <v-list density="compact" class="mb-6">
        <v-list-item
          v-for="c in node.children"
          :key="c.name"
          :to="`${base}/${namePath(c.name)}`"
          :title="c.name"
          prepend-icon="mdi-folder-outline"
        />
      </v-list>
    </template>

    <div v-for="g in groups" :key="g.title" class="mb-6">
      <h2 class="text-h6 font-weight-bold mb-2">{{ g.title }}</h2>
      <v-table density="compact">
        <tbody>
          <tr v-for="e in g.items" :key="e.name">
            <td class="text-no-wrap" style="width: 1%">
              <router-link :to="`${base}/${namePath(node.name)}/${e.name}`" class="api-type-link font-weight-medium">{{ e.name }}</router-link>
              <v-chip v-if="e.deprecated" size="x-small" color="warning" variant="tonal" class="ml-2">Deprecated</v-chip>
              <v-chip v-if="e.abstract" size="x-small" variant="tonal" class="ml-2">abstract</v-chip>
            </td>
            <td class="text-body-2 text-medium-emphasis">{{ e.summary }}</td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <p v-if="!node.children.length && !groups.length" class="text-medium-emphasis">This namespace has no documented elements.</p>
  </div>
</template>

<style>
.api-install { border: 1px solid rgba(128, 128, 128, 0.3); border-radius: 8px; overflow-x: auto; font-family: monospace; }
</style>
