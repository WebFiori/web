const SITE_URL = 'https://webfiori.com'

export interface HeadOptions {
  title: string
  description: string
  /** Path of the page, such as `/api/latest`. */
  path: string
  noindex?: boolean
}

function setMeta(attr: 'name' | 'property', key: string, content: string | null): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (content === null) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function setCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

/**
 * Updates the head for client-side navigation. Crawlers get the same values from the
 * prerendered HTML of the page (ADR-0068).
 */
export function setHead(options: HeadOptions): void {
  const url = SITE_URL + options.path
  document.title = options.title
  setMeta('name', 'description', options.description)
  setMeta('name', 'robots', options.noindex ? 'noindex' : null)
  setMeta('property', 'og:title', options.title)
  setMeta('property', 'og:description', options.description)
  setMeta('property', 'og:url', url)
  setMeta('property', 'og:type', 'website')
  setCanonical(url)
}
