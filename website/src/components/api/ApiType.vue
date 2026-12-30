<script setup lang="ts">
import { computed } from 'vue'
import { namePath } from '../../api/group'

/**
 * A PHP type as text, with the names of documented classes as links. A name is linked
 * when it is inside the root namespace of a package of the release.
 */
const props = defineProps<{ type: string | null; version: string; roots: string[] }>()

interface Part {
  text: string
  title?: string
  to?: string
}

const NAME = /\\?[A-Za-z_][A-Za-z0-9_]*(?:\\[A-Za-z_][A-Za-z0-9_]*)*/g

const parts = computed<Part[]>(() => {
  const type = props.type
  if (!type) return []
  const result: Part[] = []
  let last = 0
  for (const m of type.matchAll(NAME)) {
    const start = m.index ?? 0
    if (start > last) result.push({ text: type.slice(last, start) })
    const full = m[0].replace(/^\\/, '')
    const short = full.slice(full.lastIndexOf('\\') + 1)
    const owned = full.includes('\\') && props.roots.some(r => full === r || full.startsWith(r + '\\'))
    result.push(
      owned
        ? { text: short, title: full, to: `/api/${props.version}/${namePath(full)}` }
        : { text: short, title: full.includes('\\') ? full : undefined }
    )
    last = start + m[0].length
  }
  if (last < type.length) result.push({ text: type.slice(last) })
  return result
})
</script>

<template>
  <span class="api-type">
    <template v-for="(p, i) in parts" :key="i">
      <router-link v-if="p.to" :to="p.to" :title="p.title" class="api-type-link">{{ p.text }}</router-link>
      <span v-else :title="p.title">{{ p.text }}</span>
    </template>
  </span>
</template>

<style>
.api-type-link { color: rgb(var(--v-theme-primary)); text-decoration: none; }
.api-type-link:hover { text-decoration: underline; }
</style>
