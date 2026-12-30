<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

// Namespaces that are open. The path to the page being viewed is always opened, so
// the page can be found in the tree. Other branches stay as the user left them.
const expanded = ref(new Set<string>([props.tree.name]))

function pathTo(node: NamespaceNode, name: string): NamespaceNode[] {
  if (node.name === name) return [node]
  for (const child of node.children) {
    const found = pathTo(child, name)
    if (found.length) return [node, ...found]
  }
  return []
}

watch(
  () => [props.tree, props.active.name] as const,
  () => {
    const next = new Set(expanded.value)
    next.add(props.tree.name)
    pathTo(props.tree, props.active.name).forEach(n => next.add(n.name))
    expanded.value = next
  },
  { immediate: true }
)

function toggle(name: string) {
  const next = new Set(expanded.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  expanded.value = next
}

const flat = computed(() => {
  const rows: { node: NamespaceNode; depth: number }[] = []
  const walk = (n: NamespaceNode, depth: number) => {
    rows.push({ node: n, depth })
    if (expanded.value.has(n.name)) n.children.forEach(c => walk(c, depth + 1))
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
      >
        <template v-if="row.node.children.length && row.depth > 0" #append>
          <v-btn
            :icon="expanded.has(row.node.name) ? 'mdi-chevron-down' : 'mdi-chevron-right'"
            size="x-small"
            variant="text"
            :aria-label="`${expanded.has(row.node.name) ? 'Collapse' : 'Expand'} ${row.node.name}`"
            :aria-expanded="expanded.has(row.node.name)"
            @click.prevent.stop="toggle(row.node.name)"
          />
        </template>
      </v-list-item>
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
