import MarkdownIt from 'markdown-it'

// Raw HTML in a docblock is shown as text, not rendered. markdown-it also refuses
// `javascript:` and similar link targets by default.
const md = new MarkdownIt({ html: false, linkify: true })

/** Renders a docblock description, which is written in Markdown. */
export function renderMarkdown(text: string): string {
  return md.render(text)
}
