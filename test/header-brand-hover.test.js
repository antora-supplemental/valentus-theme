'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')

const layoutFiles = [
  'packages/valentus-layout/supplemental-ui/css/site-doc-layout.css',
  'ui-modules/packages/doc-layout/ui/css/site-doc-layout.css',
]
const paintFile = 'paint/css/valentus-paint.css'
const read = (rel) => readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function rulesFor (css, selectorPattern) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => selectorPattern.test(sel)).map(([, sel, body]) => ({ sel: sel.trim(), body }))
}

for (const file of layoutFiles) {
  test(`logo link has no hover fill and keeps a keyboard ring (${file})`, () => {
    const css = read(file)
    const hover = rulesFor(css, /\.valentus-header-logo-item:hover/)
    assert.ok(hover.length, 'logo hover rule exists')
    for (const r of hover) assert.doesNotMatch(r.body, /background:\s*var\(--valentus-header-bar-hover\)/, r.sel)
    for (const r of rulesFor(css, /\.valentus-header-logo-item:focus(?!-visible)/)) assert.doesNotMatch(r.body, /background:\s*var\(--valentus-header-bar-hover\)/, r.sel)
    assert.ok(rulesFor(css, /\.valentus-header-logo-item:focus-visible/).some((r) => /outline:\s*2px solid/.test(r.body)), 'focus-visible ring')
  })
  test(`site title pins a transparent hover background (${file})`, () => {
    const css = read(file)
    assert.ok(rulesFor(css, /a\.valentus-header-title:hover/).some((r) => /background:\s*transparent\s*!important/.test(r.body)))
  })
}

test('paint does not fill the brand title on navbar-item hover', () => {
  const css = read(paintFile)
  const rules = rulesFor(css, /html\.dark-theme \.navbar \.navbar-item[^,]*:hover/)
  assert.ok(rules.length, 'dark navbar-item hover rule exists')
  for (const r of rules) assert.match(r.sel, /:not\(\.valentus-header-title\)/, r.sel)
})
