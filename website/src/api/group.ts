import type { ApiElementKind, ApiIndexElement } from './types'

export interface ElementGroup {
  title: string
  items: ApiIndexElement[]
}

const KIND_TITLES: Record<ApiElementKind, string> = {
  class: 'Classes',
  interface: 'Interfaces',
  trait: 'Traits',
  enum: 'Enums',
}

/**
 * Groups elements for display. Classes whose name ends with `Exception` are listed
 * apart as Exceptions. This follows the naming convention, not the inheritance.
 */
export function groupElements(elements: ApiIndexElement[]): ElementGroup[] {
  const groups: ElementGroup[] = [
    { title: 'Classes', items: [] },
    { title: 'Exceptions', items: [] },
    { title: 'Interfaces', items: [] },
    { title: 'Traits', items: [] },
    { title: 'Enums', items: [] },
  ]
  const byTitle = new Map(groups.map(g => [g.title, g]))
  for (const e of [...elements].sort((a, b) => a.name.localeCompare(b.name))) {
    const title = e.kind === 'class' && e.name.endsWith('Exception') ? 'Exceptions' : KIND_TITLES[e.kind]
    byTitle.get(title)!.items.push(e)
  }
  return groups.filter(g => g.items.length)
}

/** The URL path of a namespace or element, below the version. */
export function namePath(name: string): string {
  return name.split('\\').join('/')
}
