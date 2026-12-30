import { loadElement } from './data'
import type { ApiConstant, ApiElement, ApiMethod, ApiProperty, ApiRef } from './types'

export interface InheritedGroup {
  /** The ancestor, a parent class or a trait, that declares the members. */
  from: ApiElement
  methods: ApiMethod[]
  properties: ApiProperty[]
  constants: ApiConstant[]
}

function parentsOf(el: ApiElement): ApiRef[] {
  // Own traits come before the parent class, which is the order PHP resolves a member in.
  return [...(el.uses ?? []), ...(el.extends ?? [])]
}

/**
 * Loads the ancestors of an element: its traits, its parent classes (or parent
 * interfaces) and their traits, the closest first. Names that are not documented are
 * skipped, as are ancestors that cannot be loaded. Interfaces implemented by a class
 * are not included.
 */
export async function loadAncestors(version: string, el: ApiElement): Promise<ApiElement[]> {
  const result: ApiElement[] = []
  const seen = new Set([el.name])
  const queue = [...parentsOf(el)]
  while (queue.length) {
    const ref = queue.shift()!
    if (ref.documented !== true || seen.has(ref.name)) continue
    seen.add(ref.name)
    try {
      const ancestor = await loadElement(version, ref.name)
      result.push(ancestor)
      queue.push(...parentsOf(ancestor))
    } catch {
      // A missing ancestor only means its members are not listed.
    }
  }
  return result
}

/**
 * The members an element gets from its ancestors. A member that the element, or an
 * ancestor closer to it, declares with the same name is not listed again.
 */
export function inheritedGroups(el: ApiElement, ancestors: ApiElement[]): InheritedGroup[] {
  const seen = {
    methods: new Set(el.methods.map(m => m.name)),
    properties: new Set(el.properties.map(p => p.name)),
    constants: new Set(el.constants.map(c => c.name)),
  }
  const groups: InheritedGroup[] = []
  for (const a of ancestors) {
    const take = <T extends { name: string }>(items: T[], names: Set<string>): T[] => {
      const fresh = items.filter(i => !names.has(i.name))
      fresh.forEach(i => names.add(i.name))
      return fresh
    }
    const group: InheritedGroup = {
      from: a,
      methods: take(a.methods, seen.methods),
      properties: take(a.properties, seen.properties),
      constants: take(a.constants, seen.constants),
    }
    if (group.methods.length || group.properties.length || group.constants.length) {
      groups.push(group)
    }
  }
  return groups
}
