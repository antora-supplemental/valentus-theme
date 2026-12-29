'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const layoutCss = path.join(__dirname, '../packages/valentus-layout/supplemental-ui/css/site-doc-layout.css')
const moduleCss = path.join(__dirname, '../ui-modules/packages/doc-layout/ui/css/site-doc-layout.css')
const layoutBody = path.join(__dirname, '../packages/valentus-layout/supplemental-ui/partials/body.hbs')
const moduleBody = path.join(__dirname, '../ui-modules/packages/doc-layout/ui/partials/body.hbs')
const layoutToolbar = path.join(__dirname, '../packages/valentus-layout/supplemental-ui/partials/valentus-doc-toolbar.hbs')
const moduleToolbar = path.join(__dirname, '../ui-modules/packages/doc-layout/ui/partials/valentus-doc-toolbar.hbs')

describe('source line alignment and resizable nav splitter', () => {
  it('keeps layout and ui-module site-doc-layout.css identical', () => {
    assert.equal(fs.readFileSync(layoutCss, 'utf8'), fs.readFileSync(moduleCss, 'utf8'))
  })

  it('removes double top padding on toolbar and aligns the source line cleanly on desktop', () => {
    for (const file of [layoutCss, moduleCss]) {
      const css = fs.readFileSync(file, 'utf8')
      assert.match(css, /\.valentus-doc-toolbar\s*\{[^}]*padding-top:\s*0;/)
      assert.match(css, /\.valentus-doc-toolbar:not\(:has\(>\s*:not\(\.valentus-font-size\)\)\)\s*\{\s*display:\s*none;\s*\}/)
      assert.match(css, /@media screen and \(min-width: 1024px\)[\s\S]*page-context-source-line/)
      assert.match(css, /top:\s*var\(--valentus-col-rail-top,\s*var\(--valentus-global-rail-top\)\)/)
      assert.match(css, /height:\s*var\(--valentus-tool-band,\s*2\.15rem\)/)
      assert.match(css, /right:\s*var\(--valentus-doc-pad-inline\)/)
    }
  })

  it('ships the draggable nav splitter and omits read-width from the toolbar', () => {
    for (const file of [layoutBody, moduleBody]) {
      const hbs = fs.readFileSync(file, 'utf8')
      assert.match(hbs, /data-valentus-nav-splitter/)
    }
    for (const file of [layoutToolbar, moduleToolbar]) {
      const hbs = fs.readFileSync(file, 'utf8')
      assert.doesNotMatch(hbs, /valentus-read-width/)
    }
  })
})
