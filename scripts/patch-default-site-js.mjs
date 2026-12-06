#!/usr/bin/env node
// Default UI's fragment jumper reads .toolbar.getBoundingClientRect().bottom.
// Valentus has no .toolbar. The sticky header (it contains the doc mast) is
// translated off-screen by scroll-away, so a live bottom can be 0 while
// offsetHeight is still the chrome's layout height. Measure on each read and
// use max(bottom, offsetHeight, 0) + 12 when a chrome element is found. The
// 12px matches the footer jumper and scroll-margin-top. No chrome element
// stays 0. The jumper also re-reads article.doc on every jump (the node
// captured at startup is detached after SoftNav) and drops its load listener
// after soft-nav:loaded. Release workflow runs this after unzipping
// Default UI and copying supplemental-ui (that copy does not overlay js/site.js).
// Only the fragment jumper is rewritten. The breadcrumb truncation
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

// Default UI minify (Antora UI 3.1.x). Re-running the patch recognizes NEW.
const FRAGMENT_VAR_OLD = 'var o,i,c=document.querySelector("article.doc");'
const FRAGMENT_VAR_NEW = 'var o,i,c=document.querySelector("article.doc"),l,f,s;'

const FRAGMENT_JUMP_OLD =
  'function r(e){if(e){if(e.altKey||e.ctrlKey)return;window.location.hash="#"+this.id,e.preventDefault()}var t=function n(e,t){return c.contains(e)?n(e.offsetParent,e.offsetTop+t):t}(this,0)-o.getBoundingClientRect().bottom;!1===e&&i?window.scrollTo({left:0,top:t,behavior:"instant"}):window.scrollTo(0,t)}'

// Re-query the live article. A heading outside that connected node does not scroll.
// Target is viewport top + scrollY - clearance (the toolbar stand-in includes +12).
const FRAGMENT_JUMP_NEW =
  'function r(e){if(e){if(e.altKey||e.ctrlKey)return;window.location.hash="#"+this.id,e.preventDefault()}var a=document.querySelector("article.doc");if(!a||a.isConnected===!1||!a.contains(this))return;var y=window.scrollY;typeof y=="number"||(y=window.pageYOffset||0);var t=this.getBoundingClientRect().top+y-o.getBoundingClientRect().bottom;!1===e&&i?window.scrollTo({left:0,top:t,behavior:"instant"}):window.scrollTo(0,t)}'

const FRAGMENT_LOAD_OLD =
  'window.addEventListener("load",function l(e){var t;(t=n(window.location.hash))&&(t=document.getElementById(t))&&(r.call(t,!1),setTimeout(r.bind(t,!1),250)),window.removeEventListener("load",l)})'

// Direct #hash loads still run l. soft-nav:loaded removes l and the 250ms retry.
const FRAGMENT_LOAD_NEW =
  'window.addEventListener("load",l=function(){var t;s||((t=n(window.location.hash))&&(t=document.getElementById(t))&&(r.call(t,!1),f=setTimeout(r.bind(t,!1),250))),window.removeEventListener("load",l)}),window.addEventListener("soft-nav:loaded",function(){s=1,window.removeEventListener("load",l),f&&clearTimeout(f),f=0})'

function replaceOnce (source, oldStr, newStr, label) {
  if (source.includes(newStr)) return source
  let hits = 0
  let from = 0
  while (from <= source.length) {
    const at = source.indexOf(oldStr, from)
    if (at < 0) break
    hits++
    from = at + oldStr.length
  }
  if (hits > 1) throw new Error(`${label} matched ${hits} times in js/site.js`)
  if (hits === 0) {
    throw new Error(`${label} not found in js/site.js (Default UI minify may have changed)`)
  }
  return source.replace(oldStr, () => newStr)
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
  patched = replaceOnce(patched, FRAGMENT_VAR_OLD, FRAGMENT_VAR_NEW, 'fragment-jumper binding')
  patched = replaceOnce(patched, FRAGMENT_JUMP_OLD, FRAGMENT_JUMP_NEW, 'fragment-jumper function')
  patched = replaceOnce(patched, FRAGMENT_LOAD_OLD, FRAGMENT_LOAD_NEW, 'fragment-jumper load listener')
  if (count(breadcrumbLookupRe(), patched) !== breadcrumbBefore) {
    throw new Error('patch would change the breadcrumb .toolbar lookup; refusing to write js/site.js')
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
