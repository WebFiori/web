<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import Prism from 'prismjs'
import 'prismjs/components/prism-markup'
import 'prismjs/components/prism-markup-templating'
import 'prismjs/components/prism-bash'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-php'
import { namePath } from '../../api/group'
import { inheritedGroups } from '../../api/inherit'
import { renderMarkdown } from '../../api/markdown'
import type { ApiAttribute, ApiDoc, ApiElement, ApiMethod, ApiRef } from '../../api/types'
import ApiType from './ApiType.vue'

const props = defineProps<{
  version: string
  element: ApiElement
  /** The traits and parents of the element, the closest first. */
  ancestors: ApiElement[]
  roots: string[]
}>()

const base = computed(() => `/api/${props.version}`)
const root = ref<HTMLElement>()
const inherited = computed(() => inheritedGroups(props.element, props.ancestors))

function highlight() {
  nextTick(() => { if (root.value) Prism.highlightAllUnder(root.value) })
}
onMounted(highlight)
watch(() => props.element, highlight)

function link(name: string): string {
  return `${base.value}/${namePath(name)}`
}

function shortName(name: string): string {
  return name.slice(name.lastIndexOf('\\') + 1)
}

function attributeText(a: ApiAttribute): string {
  const args = a.arguments.map(x => (x.name ? `${x.name}: ${x.value}` : x.value)).join(', ')
  return `#[${shortName(a.name)}${args ? `(${args})` : ''}]`
}

function modifiers(m: ApiMethod): string[] {
  return [m.visibility, m.abstract ? 'abstract' : '', m.final ? 'final' : '', m.static ? 'static' : ''].filter(Boolean)
}

/** Relations of the element: only the ones it has. */
const relations = computed(() => {
  const e = props.element
  const own = (title: string, refs: ApiRef[] | undefined) => ({
    title,
    items: (refs ?? []).map(r => ({ name: r.name, linked: r.documented === true })),
  })
  const reverse = (title: string, names: string[]) => ({ title, items: names.map(name => ({ name, linked: true })) })
  return [
    own('Extends', e.extends),
    own('Implements', e.implements),
    own('Uses', e.uses),
    reverse('Extended by', e.extendedBy),
    reverse('Implemented by', e.implementedBy),
    reverse('Used by', e.usedBy),
  ].filter(r => r.items.length)
})

const kindLabel = computed(() => {
  const e = props.element
  const flags = [e.abstract ? 'abstract' : '', e.final ? 'final' : '', e.readonly ? 'readonly' : ''].filter(Boolean)
  return [...flags, e.kind].join(' ')
})

function docHtml(d: ApiDoc): string {
  return d.description ? renderMarkdown(d.description) : ''
}
</script>

<template>
  <div ref="root">
    <div class="d-flex align-center flex-wrap ga-2 mb-1">
      <h1 class="text-h4 font-weight-bold">{{ element.shortName }}</h1>
      <v-chip size="small" variant="tonal">{{ kindLabel }}</v-chip>
      <v-chip v-if="element.deprecated" size="small" color="warning" variant="tonal">Deprecated</v-chip>
    </div>
    <div class="text-body-2 text-medium-emphasis mb-4 api-mono">{{ element.name }}</div>

    <div v-for="a in element.attributes" :key="a.name" class="api-mono text-body-2 mb-1">{{ attributeText(a) }}</div>

    <p v-if="element.summary" class="text-body-1 mb-2">{{ element.summary }}</p>
    <div v-if="element.description" class="api-desc doc-content mb-4" v-html="docHtml(element)" />
    <v-alert v-if="element.deprecated" type="warning" variant="tonal" density="compact" class="mb-4">
      Deprecated. {{ element.deprecated.description }}
    </v-alert>

    <v-table v-if="relations.length" density="compact" class="mb-6">
      <tbody>
        <tr v-for="r in relations" :key="r.title">
          <td class="text-no-wrap font-weight-medium" style="width: 1%">{{ r.title }}</td>
          <td class="api-mono text-body-2">
            <template v-for="(item, i) in r.items" :key="item.name">
              <router-link v-if="item.linked" :to="link(item.name)" :title="item.name" class="api-type-link">{{ shortName(item.name) }}</router-link>
              <span v-else :title="item.name">{{ shortName(item.name) }}</span>
              <span v-if="i < r.items.length - 1">, </span>
            </template>
          </td>
        </tr>
      </tbody>
    </v-table>

    <section v-if="element.cases?.length" class="mb-6">
      <h2 class="text-h5 font-weight-bold mb-2">Cases<span v-if="element.backedType" class="text-body-2 text-medium-emphasis ml-2 api-mono">backed by {{ element.backedType }}</span></h2>
      <v-table density="compact">
        <tbody>
          <tr v-for="c in element.cases" :id="`case-${c.name}`" :key="c.name">
            <td class="api-mono font-weight-medium text-no-wrap" style="width: 1%">{{ c.name }}</td>
            <td class="api-mono text-body-2 text-no-wrap" style="width: 1%">{{ c.value ?? '' }}</td>
            <td class="text-body-2 text-medium-emphasis">{{ c.summary }}</td>
          </tr>
        </tbody>
      </v-table>
    </section>

    <section v-if="element.constants.length" class="mb-6">
      <h2 class="text-h5 font-weight-bold mb-2">Constants</h2>
      <v-table density="compact">
        <tbody>
          <tr v-for="c in element.constants" :id="`constant-${c.name}`" :key="c.name">
            <td class="api-mono font-weight-medium text-no-wrap" style="width: 1%">{{ c.name }}</td>
            <td class="api-mono text-body-2">{{ c.value ?? '' }}</td>
            <td class="text-body-2 text-medium-emphasis">
              {{ c.summary }}
              <v-chip v-if="c.deprecated" size="x-small" color="warning" variant="tonal" class="ml-1">Deprecated</v-chip>
            </td>
          </tr>
        </tbody>
      </v-table>
    </section>

    <section v-if="element.properties.length" class="mb-6">
      <h2 class="text-h5 font-weight-bold mb-2">Properties</h2>
      <div v-for="p in element.properties" :id="`property-${p.name}`" :key="p.name" class="api-member">
        <div class="api-mono api-sig">
          <span class="api-mod">{{ [p.visibility, p.static ? 'static' : '', p.readonly ? 'readonly' : ''].filter(Boolean).join(' ') }}</span>
          <template v-if="p.type">{{ ' ' }}<ApiType :type="p.type" :version="version" :roots="roots" /></template>
          <span class="font-weight-bold"> ${{ p.name }}</span><span v-if="p.default !== null"> = {{ p.default }}</span>
        </div>
        <div v-for="a in p.attributes" :key="a.name" class="api-mono text-caption">{{ attributeText(a) }}</div>
        <p v-if="p.summary" class="text-body-2 mb-0">{{ p.summary }}</p>
        <v-chip v-if="p.deprecated" size="x-small" color="warning" variant="tonal">Deprecated</v-chip>
      </div>
    </section>

    <section v-if="element.methods.length" class="mb-6">
      <h2 class="text-h5 font-weight-bold mb-2">Methods</h2>
      <div v-for="m in element.methods" :id="`method-${m.name}`" :key="m.name" class="api-member">
        <div class="api-mono api-sig">
          <span class="api-mod">{{ modifiers(m).join(' ') }} function </span><span class="font-weight-bold">{{ m.name }}</span>(<template v-for="(p, i) in m.params" :key="p.name"><ApiType :type="p.type" :version="version" :roots="roots" /><template v-if="p.type">{{ ' ' }}</template>{{ p.byReference ? '&' : '' }}{{ p.variadic ? '...' : '' }}${{ p.name }}<template v-if="p.default !== null"> = {{ p.default }}</template><template v-if="i < m.params.length - 1">, </template></template>)<template v-if="m.returnType">: <ApiType :type="m.returnType" :version="version" :roots="roots" /></template>
        </div>
        <div v-for="a in m.attributes" :key="a.name" class="api-mono text-caption">{{ attributeText(a) }}</div>
        <v-chip v-if="m.deprecated" size="x-small" color="warning" variant="tonal" class="mt-1">Deprecated</v-chip>
        <p v-if="m.summary" class="text-body-2 mt-1 mb-1">{{ m.summary }}</p>
        <div v-if="m.description" class="api-desc doc-content text-body-2 mb-1" v-html="docHtml(m)" />
        <p v-if="m.deprecated?.description" class="text-body-2 text-warning mb-1">{{ m.deprecated.description }}</p>

        <v-table v-if="m.params.some(p => p.description)" density="compact" class="api-params mb-1">
          <tbody>
            <tr v-for="p in m.params.filter(x => x.description)" :key="p.name">
              <td class="api-mono text-no-wrap" style="width: 1%">${{ p.name }}</td>
              <td class="text-body-2">{{ p.description }}</td>
            </tr>
          </tbody>
        </v-table>
        <div v-if="m.returnDescription" class="text-body-2"><span class="font-weight-medium">Returns</span> {{ m.returnDescription }}</div>
        <div v-for="(t, i) in m.throws" :key="i" class="text-body-2">
          <span class="font-weight-medium">Throws</span> <ApiType :type="t.type" :version="version" :roots="roots" /> {{ t.description }}
        </div>
      </div>
    </section>

    <section v-if="inherited.length" class="mb-6">
      <h2 class="text-h5 font-weight-bold mb-2">Inherited members</h2>
      <div v-for="g in inherited" :key="g.from.name" class="api-member">
        <div class="text-body-2 mb-1">
          From <router-link :to="link(g.from.name)" class="api-type-link api-mono" :title="g.from.name">{{ g.from.shortName }}</router-link>
          <span class="text-medium-emphasis"> ({{ g.from.kind }})</span>
        </div>
        <template v-for="group in [
          { label: 'Methods', prefix: 'method', items: g.methods },
          { label: 'Properties', prefix: 'property', items: g.properties },
          { label: 'Constants', prefix: 'constant', items: g.constants },
        ]" :key="group.label">
          <div v-if="group.items.length" class="api-inherited-list text-body-2">
            <span class="text-medium-emphasis mr-1">{{ group.label }}</span>
            <router-link
              v-for="m in group.items"
              :key="m.name"
              :to="`${link(g.from.name)}#${group.prefix}-${m.name}`"
              :title="m.summary"
              class="api-type-link api-mono"
            >{{ m.name }}</router-link>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style>
.api-inherited-list { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; margin-bottom: 4px; }
.api-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.api-desc > :last-child { margin-bottom: 0; }
.api-member { padding: 12px 0; border-top: 1px solid rgba(128, 128, 128, 0.2); scroll-margin-top: 80px; }
.api-sig { font-size: 0.9rem; overflow-wrap: anywhere; }
.api-mod { opacity: 0.7; }
.api-params td { border-bottom: none !important; }
section[id], tr[id] { scroll-margin-top: 80px; }
</style>
