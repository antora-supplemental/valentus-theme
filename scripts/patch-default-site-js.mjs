#!/usr/bin/env node
// Default UI's fragment jumper reads .toolbar.getBoundingClientRect().bottom.
// Valentus has no .toolbar. The sticky header (it contains the doc mast) is
// translated off-screen by scroll-away, so a live bottom can be 0 while
// offsetHeight is still the chrome's layout height. Measure on each read and
// use max(bottom, offsetHeight, 0) + 12 when a chrome element is found. The
// 12px matches the footer jumper and scroll-margin-top. No chrome element
// stays 0. Release workflow runs this after unzipping
// Default UI and copying supplemental-ui (that copy does not overlay js/site.js).
// Only the fragment-jumper assignment is rewritten. The breadcrumb truncation
// lookup is already null-safe.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const SAFE_TOOLBAR_LOOKUP =
  '(function(){return{getBoundingClientRect:function(){var sels=[".header",".valentus-header",".valentus-doc-mast",".toolbar"],i,el,n;for(i=0;i<sels.length;i++){el=document.querySelector(sels[i]);if(!el)continue;n=Math.max(el.getBoundingClientRect().bottom,el.offsetHeight||0,0)+12;return{top:0,bottom:n,height:n}}return{top:0,bottom:0,height:0}}}})()'

// Assigned in the same comma expression as the scrollTo feature detect:
//   o=document.querySelector(".toolbar"),i="scrollTo"in document.documentElement
// The breadcrumb IIFE is `!(r=document.querySelector(".toolbar"))` and does not match.
function fragmentAssignmentRe () {
  return /document\.querySelector\((["'])\.toolbar\1\)(?=\s*,\s*[A-Za-z_$][\w$]*\s*=\s*(["'])scrollTo\2\s*in\s+document\.documentElement\b)/g
}

function breadcrumbLookupRe () {
  return /!\(\s*[A-Za-z_$][\w$]*\s*=\s*document\.querySelector\((["'])\.toolbar\1\)\s*\)/g
}

function count (re, source) {
  return [...source.matchAll(re)].length
}

export function patchSiteJsSource (source) {
  const breadcrumbBefore = count(breadcrumbLookupRe(), source)
  const hits = count(fragmentAssignmentRe(), source)
  if (hits > 1) {
    throw new Error(`fragment-jumper toolbar assignment matched ${hits} times in js/site.js`)
  }
  let patched = source
  if (hits === 1) {
    patched = source.replace(fragmentAssignmentRe(), () => SAFE_TOOLBAR_LOOKUP)
  } else if (!source.includes(SAFE_TOOLBAR_LOOKUP)) {
    throw new Error('fragment-jumper toolbar assignment not found in js/site.js (Default UI minify may have changed)')
  }
  if (count(breadcrumbLookupRe(), patched) !== breadcrumbBefore) {
    throw new Error('patch would change the breadcrumb .toolbar lookup; refusing to write js/site.js')
  }
  if (!patched.includes(SAFE_TOOLBAR_LOOKUP)) {
    throw new Error('fragment-jumper toolbar assignment not found in js/site.js (Default UI minify may have changed)')
  }
  return patched
}

export function patchDefaultSiteJs (bundleDir) {
  const siteJs = resolve(bundleDir, 'js', 'site.js')
  let source
  try {
    source = readFileSync(siteJs, 'utf8')
  } catch (err) {
    throw new Error(`cannot read ${siteJs}: ${err.message}`)
  }
  const patched = patchSiteJsSource(source)
  if (patched !== source) writeFileSync(siteJs, patched)
  return { siteJs, changed: patched !== source }
}

function isDirectRun () {
  const entry = process.argv[1]
  if (!entry) return false
  return pathToFileURL(resolve(entry)).href.toLowerCase() === pathToFileURL(fileURLToPath(import.meta.url)).href.toLowerCase()
}

if (isDirectRun()) {
  const bundleDir = process.argv[2]
  if (!bundleDir) {
    console.error('usage: node scripts/patch-default-site-js.mjs <bundle-dir>')
    process.exit(1)
  }
  try {
    const { siteJs, changed } = patchDefaultSiteJs(bundleDir)
    console.log(changed ? `patched fragment jumper in ${siteJs}` : `fragment jumper already patched: ${siteJs}`)
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
