<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { namespaceToPath } from '../../api/data'
import { groupElements, namePath } from '../../api/group'
import type { NamespaceNode } from '../../api/resolve'
import type { ApiManifestPackage } from '../../api/types'

const props = defineProps<{
  version: string
  packages: ApiManifestPackage[]
  pkg: ApiManifestPackage
  tree: NamespaceNode
  /** The namespace being viewed, or the one that holds the element being viewed. */
  active: NamespaceNode
}>()

const router = useRouter()

const flat = computed(() => {
  const rows: { node: NamespaceNode; depth: number }[] = []
  const walk = (n: NamespaceNode, depth: number) => {
    rows.push({ node: n, depth })
    n.children.forEach(c => walk(c, depth + 1))
  }
  walk(props.tree, 0)
  return rows
})

const groups = computed(() => groupElements(props.active.elements))

function selectPackage(slug: string) {
  const target = props.packages.find(p => p.slug === slug)
  if (target) router.push(`/api/${props.version}/${namespaceToPath(target.namespace)}`)
}
</script>

<template>
  <v-card variant="outlined" class="sticky-sidebar">
    <div v-if="packages.length > 1" class="pa-3">
      <v-select
        :model-value="pkg.slug"
        :items="packages"
        item-title="name"
        item-value="slug"
        label="Package"
        density="compact"
        variant="outlined"
        hide-details
        @update:model-value="selectPackage"
      />
    </div>
    <v-list density="compact" nav>
      <v-list-subheader>Namespaces</v-list-subheader>
      <v-list-item
        v-for="row in flat"
        :key="row.node.name"
        :to="`/api/${version}/${namePath(row.node.name)}`"
        :active="row.node.name === active.name"
        :style="{ paddingInlineStart: `${12 + row.depth * 12}px` }"
        :title="row.node.label"
      />
      <template v-for="g in groups" :key="g.title">
        <v-divider class="my-1" />
        <v-list-subheader>{{ g.title }}</v-list-subheader>
        <v-list-item
          v-for="e in g.items"
          :key="e.name"
          :to="`/api/${version}/${namePath(active.name)}/${e.name}`"
          :title="e.name"
        />
      </template>
    </v-list>
  </v-card>
</template>
