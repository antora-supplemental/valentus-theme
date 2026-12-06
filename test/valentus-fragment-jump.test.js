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
    assert.equal(scrolled.length, 1)
    assert.equal(scrolled[0][0].left, 0)
    assert.equal(scrolled[0][0].top, 500 - 113 - 12)
    assert.equal(scrolled[0][0].behavior, 'instant')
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

  it('reanchors only after a soft navigation, not on a same-page click', () => {
    const src = fs.readFileSync(path.join(ui, 'js/valentus-fragment-jump.js'), 'utf8')
    const loaded = src.slice(src.indexOf('function onSoftLoaded'))
    assert.match(loaded, /startFragmentReanchor\(document, window, id\)/)
    const click = src.slice(src.indexOf("document.addEventListener('click'"), src.indexOf('function onSoftLoaded'))
    assert.doesNotMatch(click, /startFragmentReanchor/)
  })
})

describe('fragment reanchor after soft navigation', () => {
  function mediaNode () {
    const listeners = {}
    return {
      listeners,
      addEventListener (type, fn) { (listeners[type] = listeners[type] || []).push(fn) },
      removeEventListener (type, fn) {
        listeners[type] = (listeners[type] || []).filter((item) => item !== fn)
      },
    }
  }

  function harness (documentY, opts) {
    const lag = !!(opts && opts.lag)
    let docY = documentY
    const scrolled = []
    const behaviors = []
    const styleDuring = []
    const rootStyle = { scrollBehavior: 'smooth' }
    const img = mediaNode()
    const svg = mediaNode()
    let ro = null
    const article = {
      querySelectorAll (sel) {
        assert.equal(sel, 'img, themed-svg')
        return [img, svg]
      },
    }
    const win = {
      pageYOffset: 0,
      listeners: {},
      scrollTo (a, b) {
        let top = b
        let behavior
        if (a && typeof a === 'object') {
          top = a.top
          behavior = a.behavior
        }
        scrolled.push(top)
        behaviors.push(behavior)
        styleDuring.push(rootStyle.scrollBehavior)
        if (!lag) this.pageYOffset = top
      },
      setTimeout (fn, ms) {
        this.timer = { fn, ms }
        return this.timer
      },
      clearTimeout () { this.timer = null },
      addEventListener (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn) },
      removeEventListener (type, fn) {
        this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== fn)
      },
      ResizeObserver: class {
        constructor (cb) { this.cb = cb; ro = this }
        observe () {}
        disconnect () { this.dead = true }
      },
    }
    const doc = {
      scrollingElement: null,
      documentElement: { style: rootStyle },
      listeners: {},
      querySelector (sel) {
        if (sel === '.header') return { offsetHeight: 113 }
        if (sel === 'article.doc') return article
        return null
      },
      getElementById (id) {
        if (id !== '_latest') return null
        return { getBoundingClientRect: () => ({ top: docY - win.pageYOffset }) }
      },
      addEventListener (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn) },
      removeEventListener () {},
    }
    return {
      scrolled,
      behaviors,
      styleDuring,
      rootStyle,
      img,
      svg,
      win,
      doc,
      setLayout (y) { docY = y },
      fireResize () { ro.cb() },
      observer () { return ro },
    }
  }

  function arm (h) {
    jump.scrollFragment(h.doc, h.win, '_latest')
    const stop = jump.startFragmentReanchor(h.doc, h.win, '_latest')
    return stop
  }

  it('re-scrolls when an image or themed-svg changes the target', () => {
    assert.equal(jump.FRAGMENT_REANCHOR_MS, 2000)
    const h = harness(500)
    const stop = arm(h)
    assert.deepEqual(h.scrolled, [500 - 125])
    h.setLayout(580)
    h.img.listeners.load[0]()
    assert.deepEqual(h.scrolled, [375, 580 - 125])
    h.setLayout(640)
    h.svg.listeners.error[0]()
    assert.equal(h.scrolled.at(-1), 640 - 125)
    h.fireResize()
    assert.equal(h.scrolled.length, 3)
    h.setLayout(700)
    h.fireResize()
    assert.equal(h.scrolled.at(-1), 700 - 125)
    stop()
    assert.equal(h.observer().dead, true)
  })

  it('does not treat its own scrollTo as a user cancel', () => {
    const h = harness(500)
    const stop = arm(h)
    h.win.listeners.scroll[0]()
    h.setLayout(580)
    const load = h.img.listeners.load[0]
    load()
    assert.equal(h.scrolled.length, 2)
    h.win.listeners.scroll[0]()
    h.win.pageYOffset = 0
    h.win.listeners.scroll[0]()
    h.setLayout(700)
    load()
    assert.equal(h.scrolled.length, 2)
    stop()
  })

  it('cancels on wheel, touch, and scroll keys, not on space in a field', () => {
    const h = harness(500)
    arm(h)
    h.win.listeners.keydown[0]({ key: ' ', target: { tagName: 'INPUT' } })
    h.setLayout(560)
    h.img.listeners.load[0]()
    assert.equal(h.scrolled.length, 2)
    const load = h.img.listeners.load[0]
    h.win.listeners.keydown[0]({ key: 'ArrowDown', target: { tagName: 'BODY' } })
    h.setLayout(600)
    load()
    h.fireResize()
    assert.equal(h.scrolled.length, 2)
    const again = harness(500)
    arm(again)
    const svgLoad = again.svg.listeners.load[0]
    again.win.listeners.wheel[0]()
    again.setLayout(600)
    svgLoad()
    assert.equal(again.scrolled.length, 1)
    const touch = harness(500)
    arm(touch)
    const imgError = touch.img.listeners.error[0]
    touch.win.listeners.touchmove[0]()
    touch.setLayout(600)
    imgError()
    assert.equal(touch.scrolled.length, 1)
    const page = harness(500)
    arm(page)
    const pageLoad = page.img.listeners.load[0]
    page.win.listeners.keydown[0]({ key: 'PageDown', target: { tagName: 'BODY' } })
    page.setLayout(600)
    pageLoad()
    assert.equal(page.scrolled.length, 1)
  })

  it('keeps the watch when its own scroll is still off target, then a spacer realigns', () => {
    const h = harness(500, { lag: true })
    arm(h)
    assert.equal(h.behaviors[0], 'instant')
    assert.equal(h.styleDuring[0], 'auto')
    assert.equal(h.rootStyle.scrollBehavior, 'smooth')
    assert.equal(h.win.pageYOffset, 0)
    h.win.listeners.scroll[0]()
    h.setLayout(500 + 480)
    h.fireResize()
    assert.equal(h.scrolled.at(-1), 980 - 125)
    h.win.listeners.scroll[0]()
    h.win.pageYOffset = 0
    h.win.listeners.scroll[0]()
    const frozen = h.scrolled.length
    h.setLayout(2000)
    h.fireResize()
    assert.equal(h.scrolled.length, frozen)
  })

  it('stops when the bounded window ends', () => {
    const h = harness(500)
    arm(h)
    assert.equal(h.win.timer.ms, jump.FRAGMENT_REANCHOR_MS)
    const load = h.img.listeners.load[0]
    const resize = h.observer().cb
    h.win.timer.fn()
    h.setLayout(640)
    load()
    resize()
    assert.deepEqual(h.scrolled, [375])
  })
})
