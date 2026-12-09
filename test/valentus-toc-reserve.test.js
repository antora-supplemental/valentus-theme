'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const layoutCss = path.join(root, 'packages/valentus-layout/supplemental-ui/css/site-visual.css')
const moduleCss = path.join(root, 'ui-modules/packages/doc-layout/ui/css/site-visual.css')
const layoutTocJs = path.join(root, 'packages/valentus-layout/supplemental-ui/js/site-page-toc.js')
const moduleTocJs = path.join(root, 'ui-modules/packages/doc-layout/ui/js/site-page-toc.js')

describe('valentus empty ToC column reservation', () => {
  it('reserves --valentus-toc-width in both site-visual.css copies', () => {
    for (const file of [layoutCss, moduleCss]) {
      const css = fs.readFileSync(file, 'utf8')
      assert.match(css, /\.body\.valentus-body\s*>\s*aside\.toc\.sidebar\.is-empty/)
      assert.match(css, /body\.-toc\s+\.body\.valentus-body\s*>\s*aside\.toc\.sidebar/)
      assert.match(css, /\.body\.valentus-body:not\(:has\(>\s*aside\.toc\.sidebar\)\)::after/)
      assert.match(css, /width:\s*var\(--valentus-toc-width\)/)
    }
  })

  it('keeps layout and ui-module site-page-toc.js identical', () => {
    assert.strictEqual(fs.readFileSync(layoutTocJs, 'utf8'), fs.readFileSync(moduleTocJs, 'utf8'))
  })

  it('marks aside.is-empty without headings and restores it when headings exist', () => {
    const src = fs.readFileSync(layoutTocJs, 'utf8')

    function makeEl (tag, attrs = {}) {
      const classes = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean))
      const el = {
        tagName: tag.toUpperCase(),
        nodeName: tag.toUpperCase(),
        children: [],
        parentNode: null,
        dataset: { ...(attrs.dataset || {}) },
        _attrs: { ...attrs },
        _text: '',
        _html: '',
        id: attrs.id || '',
        classList: {
          add: (...c) => c.forEach((x) => classes.add(x)),
          remove: (...c) => c.forEach((x) => classes.delete(x)),
          contains: (c) => classes.has(c),
        },
        setAttribute (k, v) { el._attrs[k] = String(v) },
        getAttribute (k) { return k in el._attrs ? el._attrs[k] : null },
        removeAttribute (k) { delete el._attrs[k] },
        appendChild (c) { c.parentNode = el; el.children.push(c); return c },
        querySelector (sel) {
          if (sel === '.toc-menu') return el.children.find((c) => c.classList.contains('toc-menu')) || null
          return null
        },
        querySelectorAll () { return [] },
        getBoundingClientRect () { return { top: 0 } },
        compareDocumentPosition () { return 0 },
      }
      Object.defineProperty(el, 'innerHTML', {
        get () { return el._html },
        set (v) { el._html = String(v); if (v === '') el.children = [] },
      })
      Object.defineProperty(el, 'textContent', {
        get () { return el._text },
        set (v) { el._text = String(v) },
      })
      return el
    }

    const menu = makeEl('div', { class: 'toc-menu' })
    const aside = makeEl('aside', { class: 'toc sidebar', dataset: { title: 'Contents', levels: '2' } })
    aside.appendChild(menu)
    const bodyShell = makeEl('div', { class: 'body valentus-body' })
    bodyShell.appendChild(aside)
    let headingsOnPage = []
    const article = {
      querySelector (sel) {
        if (sel === '[data-page-toc-root], [data-zone="body"]') return tocRoot
        return null
      },
      querySelectorAll () { return [] },
      getBoundingClientRect () { return { top: 100 } },
    }
    const tocRoot = {
      querySelectorAll (sel) {
        if (sel === '.sect1>h2[id]') return headingsOnPage
        return []
      },
    }

    const busHandlers = {}
    const ctx = {
      document: {
        readyState: 'complete',
        documentElement: { scrollHeight: 1000 },
        addEventListener () {},
        createElement: (t) => makeEl(t),
        querySelector (sel) {
          if (sel === 'body.-toc') return null
          if (sel === 'aside.toc.sidebar') return aside
          if (sel === '.body.valentus-body') return bodyShell
          if (sel === 'article.doc') return article
          return null
        },
      },
      Node: { DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_PRECEDING: 2 },
      pageYOffset: 0,
      innerHeight: 900,
      addEventListener () {},
      removeEventListener () {},
      getComputedStyle () { return { fontSize: '16px', paddingTop: '0px' } },
      UiBus: { events: { on (ev, fn) { busHandlers[ev] = fn } } },
    }
    ctx.window = ctx
    vm.createContext(ctx)
    vm.runInContext(src, ctx)

    // No headings -> aside stays mounted (still child of bodyShell), marked is-empty + aria-hidden
    assert.strictEqual(aside.parentNode, bodyShell)
    assert.ok(aside.classList.contains('is-empty'))
    assert.strictEqual(aside.getAttribute('aria-hidden'), 'true')
    assert.strictEqual(menu.innerHTML, '')
    assert.strictEqual(typeof busHandlers['nav:loaded'], 'function')

    // Soft nav / nav:loaded to a page WITH headings -> restores aside visibility cleanly
    const h2 = makeEl('h2', { id: '_sec' })
    h2.textContent = 'Section'
    headingsOnPage = [h2]
    busHandlers['nav:loaded']()
    assert.ok(!aside.classList.contains('is-empty'))
    assert.strictEqual(aside.getAttribute('aria-hidden'), null)
    assert.strictEqual(menu.children.length, 2)
  })
})
