'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const layoutCss = path.join(__dirname, '../packages/valentus-layout/supplemental-ui/css/site-doc-layout.css')
const moduleCss = path.join(__dirname, '../ui-modules/packages/doc-layout/ui/css/site-doc-layout.css')

describe('source line shares the desktop toolbar row', () => {
  it('keeps layout and ui-module site-doc-layout.css identical', () => {
    assert.equal(fs.readFileSync(layoutCss, 'utf8'), fs.readFileSync(moduleCss, 'utf8'))
  })

  it('pins the source line to the toolbar row on desktop only', () => {
    for (const file of [layoutCss, moduleCss]) {
      const css = fs.readFileSync(file, 'utf8')
      assert.match(css, /@media screen and \(min-width: 1024px\)[\s\S]*page-context-source-line/)
      assert.match(css, /position:\s*absolute/)
      assert.match(css, /right:\s*var\(--valentus-doc-pad-inline\)/)
      assert.match(css, /:has\(\.valentus-doc-toolbar\):has\(\.page-context-source-line\)/)
    }
  })
})
