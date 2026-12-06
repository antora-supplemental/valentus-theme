'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const jump = require('../packages/valentus-layout/supplemental-ui/js/valentus-fragment-jump')

const ui = path.join(__dirname, '../packages/valentus-layout/supplemental-ui')
const PAGE = 'http://hub.test/docs/home/news/'

function docWith (header, mast) {
  return {
    querySelector (sel) {
      if (sel === '.header' || sel === '.valentus-header') return header
      if (sel === '.valentus-doc-mast') return mast
      if (sel === '.toolbar') return null
      return null
    },
    getElementById (id) {
      return id === '_latest' || id === '_the_primitive_layer' ? { id: id } : null
    },
  }
}

function anchor (href, zone) {
  return {
    href: href,
    target: '',
    getAttribute: (k) => (k === 'href' ? href : null),
    hasAttribute: () => false,
    closest: (sel) => (zone && sel.indexOf(zone) >= 0 ? {} : null),
  }
}

function click (target, extra) {
  return Object.assign({ target: target }, extra)
}

describe('fragment jump clearance', () => {
  it('uses header offsetHeight when the transformed bottom is 0', () => {
    const doc = docWith(
      {
        offsetHeight: 113,
        getBoundingClientRect () { throw new Error('transformed bottom must not be read') },
      },
      { offsetHeight: 40, getBoundingClientRect () { return { bottom: 0 } } }
    )
    assert.equal(jump.headerClearance(doc), 113 + 12)
  })

  it('uses the mast layout height when the header is absent and its bottom is 0', () => {
    const doc = docWith(null, {
      offsetHeight: 113,
      getBoundingClientRect () { return { bottom: 0 } },
    })
    assert.equal(jump.headerClearance(doc), 125)
  })

  it('scrolls the target below the chrome and clamps at 0', () => {
    assert.equal(jump.fragmentScrollTop(500, 0, 125), 375)
    assert.equal(jump.fragmentScrollTop(0, 10, 125), 0)
  })
})

describe('fragment jump delegation', () => {
  const doc = docWith({ offsetHeight: 113 }, null)

  it('accepts an in-article hash click', () => {
    const a = anchor('#_latest', 'article.doc')
    const ev = click({ closest: (sel) => (sel === 'a' ? a : null) })
    assert.equal(jump.acceptHashClick(ev, PAGE, doc), '_latest')
  })

  it('accepts a TOC hash click', () => {
    const a = anchor('#_the_primitive_layer', 'aside.toc')
    const ev = click({ closest: (sel) => (sel === 'a' ? a : null) })
    assert.equal(jump.acceptHashClick(ev, PAGE, doc), '_the_primitive_layer')
  })

  it('leaves a different page to SoftNav', () => {
    const a = anchor('/docs/home/other/#_latest', 'article.doc')
    const ev = click({ closest: (sel) => (sel === 'a' ? a : null) })
    assert.equal(jump.acceptHashClick(ev, PAGE, doc), '')
  })

  it('leaves modified clicks and missing targets alone', () => {
    const a = anchor('#_latest', 'article.doc')
    const ev = click({ closest: (sel) => (sel === 'a' ? a : null) }, { ctrlKey: true })
    assert.equal(jump.acceptHashClick(ev, PAGE, doc), '')
    const missing = {
      getElementById: () => null,
      querySelector: () => null,
    }
    const plain = click({ closest: (sel) => (sel === 'a' ? a : null) })
    assert.equal(jump.acceptHashClick(plain, PAGE, missing), '')
  })

  it('scrolls after soft-nav only when the hash matches an element', () => {
    assert.equal(jump.loadedFragmentId('#_latest', doc), '_latest')
    assert.equal(jump.loadedFragmentId('', doc), '')
    assert.equal(jump.loadedFragmentId('#_missing', doc), '')
  })

  it('scrolls to the element using header clearance, not 0', () => {
    const scrolled = []
    const live = {
      querySelector: (sel) => (sel === '.header' ? { offsetHeight: 113 } : null),
      getElementById: (id) => (id === '_latest' ? { getBoundingClientRect: () => ({ top: 500 }) } : null),
      scrollingElement: { scrollTop: 0 },
    }
    assert.equal(jump.scrollFragment(live, { scrollTo (...args) { scrolled.push(args) }, pageYOffset: 0 }, '_latest'), true)
    assert.deepEqual(scrolled, [[0, 500 - 113 - 12]])
    assert.equal(jump.scrollFragment(live, { scrollTo () {} }, '_missing'), false)
  })
})

describe('fragment jump wiring', () => {
  it('loads the script from footer-scripts after site.js', () => {
    const hbs = fs.readFileSync(path.join(ui, 'partials/footer-scripts.hbs'), 'utf8')
    const siteAt = hbs.indexOf('js/site.js')
    const jumpAt = hbs.indexOf('js/valentus-fragment-jump.js')
    assert.ok(siteAt >= 0)
    assert.ok(jumpAt > siteAt)
  })

  it('gives article headings a scroll-margin under the sticky header', () => {
    const css = fs.readFileSync(path.join(ui, 'css/site-doc-layout.css'), 'utf8')
    assert.match(css, /article\.doc :is\(h1, h2, h3, h4, h5, h6\)\[id\]/)
    assert.match(css, /scroll-margin-top:\s*calc\(var\(--valentus-header-height, 114px\) \+ 12px\)/)
  })
})
