'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')

const script = path.join(__dirname, '../scripts/patch-default-site-js.mjs')
const fixturePath = path.join(__dirname, 'fixtures/default-ui-fragment-jumper.snippet')
const fixture = fs.readFileSync(fixturePath, 'utf8')

function exportedLookup () {
  const src = fs.readFileSync(script, 'utf8')
  const m = src.match(/export const SAFE_TOOLBAR_LOOKUP =\n  '([^']*)'/)
  if (!m) throw new Error('SAFE_TOOLBAR_LOOKUP export not found')
  return m[1]
}

const SAFE_TOOLBAR_LOOKUP = exportedLookup()
const BREADCRUMB = '!(r=document.querySelector(".toolbar"))'
const HEADING_TOP = 500

function runPatch (bundleDir) {
  return spawnSync(process.execPath, [script, bundleDir], { encoding: 'utf8' })
}

function writeBundle (source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'valentus-site-js-'))
  fs.mkdirSync(path.join(dir, 'js'))
  const siteJs = path.join(dir, 'js', 'site.js')
  fs.writeFileSync(siteJs, source)
  return { dir, siteJs }
}

function jumperSource (source) {
  const end = source.indexOf('}();')
  assert.ok(end > 0, 'fragment-jumper IIFE not found')
  return source.slice(0, end + 4)
}

function chromeBox (bottom, offset) {
  if (bottom == null && offset == null) return null
  const b = bottom == null ? 0 : bottom
  return {
    offsetHeight: offset == null ? b : offset,
    getBoundingClientRect () { return { top: 0, bottom: b, height: b } },
  }
}

function fakeDocument ({ mastBottom, mastOffset, headerBottom, headerOffset, headingTop = HEADING_TOP } = {}) {
  const heading = {
    id: '_latest',
    offsetTop: 1,
    offsetParent: null,
    getBoundingClientRect () { return { top: headingTop, bottom: headingTop + 24, height: 24 } },
  }
  let current = heading
  let article = {
    isConnected: true,
    contains (node) { return node === current },
  }
  const mast = chromeBox(mastBottom, mastOffset)
  const header = chromeBox(headerBottom, headerOffset)
  const anchor = {
    hash: '#_latest',
    addEventListener (type, fn) {
      if (type === 'click') this.onclick = fn
    },
  }
  const scrollCalls = []
  const windowListeners = {}
  const document = {
    documentElement: { scrollTo () {} },
    querySelector (sel) {
      if (sel === 'article.doc') return article
      if (sel === '.toolbar') return null
      if (sel === '.valentus-doc-mast') return mast
      if (sel === '.header' || sel === '.valentus-header') return header
      return null
    },
    querySelectorAll (sel) {
      if (sel === 'a[href^="#"]') return [anchor]
      return []
    },
    getElementById (id) { return id === '_latest' ? current : null },
    addEventListener () {},
    removeEventListener () {},
  }
  const window = {
    location: { hash: '' },
    addEventListener (type, fn) { windowListeners[type] = fn },
    removeEventListener () {},
    scrollTo (...args) { scrollCalls.push(args) },
  }
  return {
    document,
    window,
    anchor,
    scrollCalls,
    windowListeners,
    replaceArticle (nextArticle, nextHeading) {
      article = nextArticle
      if (nextHeading) current = nextHeading
    },
  }
}

function runJumper (source, dom) {
  const timers = []
  timers.cleared = new Set()
  vm.runInNewContext(jumperSource(source), {
    document: dom.document,
    window: dom.window,
    setTimeout (fn) { timers.push(fn); return timers.length },
    clearTimeout (id) { timers.cleared.add(id) },
  }, { filename: 'site.js' })
  return timers
}

function runPending (timers) {
  for (let i = 0; i < timers.length; i++) {
    if (!timers.cleared.has(i + 1)) timers[i]()
  }
}

describe('patch-default-site-js', () => {
  it('exits non-zero without a bundle directory', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /usage:/)
  })

  it('makes the fragment-jumper lookup null-safe and leaves the breadcrumb query', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const beforeCrumb = fs.readFileSync(siteJs, 'utf8').split('\n')[1]
    const result = runPatch(dir)
    assert.equal(result.status, 0, result.stderr)
    const patched = fs.readFileSync(siteJs, 'utf8')
    assert.equal(patched.split(SAFE_TOOLBAR_LOOKUP).length - 1, 1)
    assert.equal(patched.includes('querySelector(".toolbar"),i="scrollTo"'), false)
    assert.equal(patched.split('\n')[1], beforeCrumb)
    assert.equal(patched.includes(BREADCRUMB), true)
    assert.equal((patched.match(/!\(r=document\.querySelector\("\.toolbar"\)\)/g) || []).length, 1)
  })

  it('uses the mast layout height when its transformed bottom is 0', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const patched = fs.readFileSync(siteJs, 'utf8')
    const dom = fakeDocument({ mastBottom: 0, mastOffset: 113 })
    const timers = runJumper(patched, dom)
    dom.anchor.onclick({ altKey: false, ctrlKey: false, preventDefault () {} })
    assert.deepEqual(dom.scrollCalls.at(-1), [0, HEADING_TOP - 125])
    dom.scrollCalls.length = 0
    dom.window.location.hash = '#_latest'
    assert.equal(typeof dom.windowListeners.load, 'function')
    dom.windowListeners.load()
    assert.equal(dom.scrollCalls[0][0].top, HEADING_TOP - 125)
    assert.equal(timers.length, 1)
    timers[0]()
    assert.equal(dom.scrollCalls[1][0].top, HEADING_TOP - 125)
  })

  it('prefers the header layout height when scroll-away reports a bottom of 0', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const dom = fakeDocument({ headerBottom: 0, headerOffset: 113, mastBottom: 0, mastOffset: 40 })
    runJumper(fs.readFileSync(siteJs, 'utf8'), dom)
    dom.anchor.onclick({ altKey: false, ctrlKey: false, preventDefault () {} })
    assert.deepEqual(dom.scrollCalls, [[0, HEADING_TOP - 125]])
  })

  it('adds 12px when chrome offsetHeight is 113 and stays 0 when chrome is absent', (t) => {
    const { dir } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const found = vm.runInNewContext(SAFE_TOOLBAR_LOOKUP, {
      document: fakeDocument({ headerBottom: 0, headerOffset: 113 }).document,
    })
    const box = found.getBoundingClientRect()
    assert.equal(box.bottom, 125)
    assert.equal(box.height, 125)
    const absent = vm.runInNewContext(SAFE_TOOLBAR_LOOKUP, {
      document: fakeDocument({}).document,
    })
    const empty = absent.getBoundingClientRect()
    assert.equal(empty.bottom, 0)
    assert.equal(empty.height, 0)
  })

  it('uses a zero offset when toolbar, mast, and header are all absent', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const dom = fakeDocument({})
    runJumper(fs.readFileSync(siteJs, 'utf8'), dom)
    dom.anchor.onclick({ altKey: false, ctrlKey: false, preventDefault () {} })
    assert.deepEqual(dom.scrollCalls, [[0, HEADING_TOP]])
  })

  it('uses the header bottom when the doc mast is absent', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const dom = fakeDocument({ headerBottom: 40 })
    runJumper(fs.readFileSync(siteJs, 'utf8'), dom)
    dom.anchor.onclick({ altKey: false, ctrlKey: false, preventDefault () {} })
    assert.deepEqual(dom.scrollCalls, [[0, HEADING_TOP - 52]])
  })

  it('succeeds again when the bundle is already patched', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const once = fs.readFileSync(siteJs, 'utf8')
    assert.equal((once.match(/soft-nav:loaded/g) || []).length, 1)
    assert.equal(once.includes('c.contains'), false)
    assert.equal(once.includes('getBoundingClientRect().top'), true)
    const again = runPatch(dir)
    assert.equal(again.status, 0, again.stderr)
    assert.equal(fs.readFileSync(siteJs, 'utf8'), once)
    assert.equal((fs.readFileSync(siteJs, 'utf8').match(/soft-nav:loaded/g) || []).length, 1)
  })

  it('does not scroll to 0 after the article node is replaced', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const patched = fs.readFileSync(siteJs, 'utf8')
    const dom = fakeDocument({ headerBottom: 0, headerOffset: 113 })
    const timers = runJumper(patched, dom)
    const detachedHeading = {
      id: '_latest',
      getBoundingClientRect () { return { top: 0 } },
    }
    dom.replaceArticle({
      isConnected: true,
      contains () { return false },
    }, detachedHeading)
    dom.window.location.hash = '#_latest'
    dom.windowListeners.load()
    runPending(timers)
    assert.equal(dom.scrollCalls.length, 0)

    const deep = {
      id: '_latest',
      getBoundingClientRect () { return { top: 5000 } },
    }
    const live = fakeDocument({ headerBottom: 0, headerOffset: 113 })
    const liveTimers = runJumper(patched, live)
    live.replaceArticle({
      isConnected: true,
      contains (node) { return node === deep },
    }, deep)
    live.window.location.hash = '#_latest'
    live.windowListeners.load()
    runPending(liveTimers)
    assert.ok(live.scrollCalls.length >= 1)
    for (const call of live.scrollCalls) {
      const top = call[0] && typeof call[0] === 'object' ? call[0].top : call[1]
      assert.equal(top, 5000 - 125)
      assert.ok(top > 0)
    }
  })

  it('drops the load retry after soft-nav:loaded', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const dom = fakeDocument({ headerBottom: 0, headerOffset: 113, headingTop: 5000 })
    const timers = runJumper(fs.readFileSync(siteJs, 'utf8'), dom)
    dom.window.location.hash = '#_latest'
    assert.equal(typeof dom.windowListeners['soft-nav:loaded'], 'function')
    dom.windowListeners['soft-nav:loaded']()
    dom.windowListeners.load()
    runPending(timers)
    assert.equal(dom.scrollCalls.length, 0)

    const scheduled = fakeDocument({ headerBottom: 0, headerOffset: 113 })
    const scheduledTimers = runJumper(fs.readFileSync(siteJs, 'utf8'), scheduled)
    scheduled.window.location.hash = '#_latest'
    scheduled.windowListeners.load()
    assert.equal(scheduled.scrollCalls.length, 1)
    scheduled.windowListeners['soft-nav:loaded']()
    assert.equal(scheduledTimers.cleared.size, 1)
    const beforeRetry = scheduled.scrollCalls.length
    runPending(scheduledTimers)
    assert.equal(scheduled.scrollCalls.length, beforeRetry)
  })

  it('jumps a connected heading with the 12px pad', (t) => {
    const { dir, siteJs } = writeBundle(fixture)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    assert.equal(runPatch(dir).status, 0)
    const dom = fakeDocument({ headerBottom: 0, headerOffset: 113 })
    const timers = runJumper(fs.readFileSync(siteJs, 'utf8'), dom)
    dom.window.scrollY = 40
    dom.anchor.onclick({ altKey: false, ctrlKey: false, preventDefault () {} })
    assert.deepEqual(dom.scrollCalls, [[0, HEADING_TOP + 40 - 125]])
    dom.scrollCalls.length = 0
    dom.window.location.hash = '#_latest'
    dom.windowListeners.load()
    assert.equal(dom.scrollCalls[0][0].behavior, 'instant')
    assert.equal(dom.scrollCalls[0][0].top, HEADING_TOP + 40 - 125)
    timers[0]()
    assert.equal(dom.scrollCalls[1][0].top, HEADING_TOP + 40 - 125)
  })

  it('exits non-zero when the fragment-jumper assignment is missing', (t) => {
    const drifted = fixture.replace('in document.documentElement', 'in document.documentElementX')
    const { dir, siteJs } = writeBundle(drifted)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const result = runPatch(dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /fragment-jumper toolbar assignment not found/)
    assert.equal(fs.readFileSync(siteJs, 'utf8'), drifted)
  })

  it('exits non-zero for a breadcrumb-only toolbar lookup and leaves it unchanged', (t) => {
    const onlyCrumb = `${BREADCRUMB}||0\n`
    const { dir, siteJs } = writeBundle(onlyCrumb)
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const result = runPatch(dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /fragment-jumper toolbar assignment not found/)
    assert.equal(fs.readFileSync(siteJs, 'utf8'), onlyCrumb)
  })
})

describe('footer themed-svg soft navigation', () => {
  it('re-upgrades images from the bundled runtime after SoftNav loads', () => {
    const hbs = fs.readFileSync(path.join(__dirname, '../packages/valentus-layout/supplemental-ui/partials/footer-scripts.hbs'), 'utf8')
    assert.match(hbs, /import \{ upgradeThemedSvgImages \} from '\{\{\{uiRootPath\}\}\}\/js\/themed-svg-element\.js'/)
    assert.match(hbs, /SoftNav\.on\('loaded', upgradeThemedSvgBlocks\)/)
    assert.match(hbs, /addEventListener\('soft-nav:loaded', upgradeThemedSvgBlocks\)/)
    assert.doesNotMatch(hbs, /jsdelivr/i)
  })
})
