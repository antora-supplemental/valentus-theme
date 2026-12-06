/*! Valentus fragment jumps: clearance under the sticky header, including after SoftNav.
 * A soft-nav fragment is re-aligned for a short window while images and themed-svg load. */
;(function () {
  'use strict'

  var HEADER_PAD = 12
  var FRAGMENT_REANCHOR_MS = 2000
  // html { scroll-behavior: smooth } animates a bare scrollTo. Ignore that write
  // and one leftover scroll event so the re-anchor watch stays armed.
  var ownScrollDepth = 0
  var ownScrollLeftover = 0

  function writeFragmentScroll (doc, win, top) {
    if (!win || typeof win.scrollTo !== 'function') return
    ownScrollDepth++
    var root = doc && doc.documentElement
    var styled = root && root.style
    var prev
    if (styled) {
      prev = styled.scrollBehavior
      styled.scrollBehavior = 'auto'
    }
    try {
      try {
        win.scrollTo({ left: 0, top: top, behavior: 'instant' })
      } catch (e) {
        win.scrollTo(0, top)
      }
    } finally {
      if (styled) styled.scrollBehavior = prev || ''
      ownScrollDepth--
      ownScrollLeftover = 1
    }
  }

  /**
   * Layout height of the sticky chrome. Scroll-away translates the header, so
   * getBoundingClientRect().bottom can be 0 while offsetHeight is still ~113.
   */
  function headerClearance (doc) {
    var el = null
    if (doc && typeof doc.querySelector === 'function') {
      el =
        doc.querySelector('.header') ||
        doc.querySelector('.valentus-header') ||
        doc.querySelector('.valentus-doc-mast') ||
        doc.querySelector('.toolbar')
    }
    var h = el && typeof el.offsetHeight === 'number' && el.offsetHeight > 0 ? el.offsetHeight : 0
    return h + HEADER_PAD
  }

  function fragmentScrollTop (rectTop, scrollY, clearance) {
    var top = (rectTop || 0) + (scrollY || 0) - (clearance || 0)
    return top < 0 ? 0 : top
  }

  function fragmentIdFromHref (href, pageHref) {
    if (!href) return ''
    if (href.charAt(0) === '#') {
      if (href.length < 2) return ''
      try { return decodeURIComponent(href.slice(1)) } catch (e) { return href.slice(1) }
    }
    try {
      var page = new URL(pageHref)
      var dest = new URL(href, pageHref)
      if (dest.origin !== page.origin) return ''
      if (dest.pathname !== page.pathname || dest.search !== page.search) return ''
      if (!dest.hash || dest.hash.length < 2) return ''
      try { return decodeURIComponent(dest.hash.slice(1)) } catch (e2) { return dest.hash.slice(1) }
    } catch (e) {
      return ''
    }
  }

  function planHashClick (anchor, pageHref) {
    if (!anchor || typeof anchor.closest !== 'function') return ''
    if (!anchor.closest('article.doc, aside.toc, .toc')) return ''
    if (anchor.target === '_blank') return ''
    if (anchor.hasAttribute && anchor.hasAttribute('download')) return ''
    var href = anchor.getAttribute ? (anchor.getAttribute('href') || '') : ''
    return fragmentIdFromHref(href, pageHref || '')
  }

  /** Id to scroll for a delegated click, or '' when SoftNav / the browser should handle it. */
  function acceptHashClick (ev, pageHref, doc) {
    if (!ev) return ''
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || (ev.button && ev.button !== 0)) return ''
    var node = ev.target
    if (node && node.nodeType === 3) node = node.parentNode
    if (!node || typeof node.closest !== 'function') return ''
    var anchor = node.closest('a')
    if (!anchor) return ''
    var id = planHashClick(anchor, pageHref)
    if (!id) return ''
    if (doc && typeof doc.getElementById === 'function' && !doc.getElementById(id)) return ''
    return id
  }

  /** Id to scroll after a soft navigation, or '' when the new page has no matching fragment. */
  function loadedFragmentId (hash, doc) {
    if (!hash || hash.length < 2 || hash.charAt(0) !== '#') return ''
    var id = hash.slice(1)
    try { id = decodeURIComponent(id) } catch (e) { /* keep raw */ }
    if (!id || !doc || typeof doc.getElementById !== 'function' || !doc.getElementById(id)) return ''
    return id
  }

  function isUserScrollKey (ev) {
    if (!ev) return false
    var k = ev.key
    if (k !== ' ' && k !== 'Spacebar' && k !== 'PageUp' && k !== 'PageDown' &&
        k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'ArrowLeft' && k !== 'ArrowRight') return false
    var t = ev.target
    var tag = t && t.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return false
    return true
  }

  /**
   * After a soft-navigation fragment scroll, keep the target aligned while
   * images and themed-svg change the article height. Stops at FRAGMENT_REANCHOR_MS
   * or on a user scroll. Our own instant scrollTo is not a user scroll.
   */
  function startFragmentReanchor (doc, win, id) {
    if (!doc || !win || !id) return function () {}
    var cancelled = false
    var alignedTo = null
    var cleaners = []
    var observer = null
    var timer = null
    var deadline = Date.now() + FRAGMENT_REANCHOR_MS

    function listen (target, type, fn) {
      if (!target || typeof target.addEventListener !== 'function') return
      target.addEventListener(type, fn)
      cleaners.push(function () {
        if (typeof target.removeEventListener === 'function') target.removeEventListener(type, fn)
      })
    }

    function stop () {
      if (cancelled) return
      cancelled = true
      if (observer && typeof observer.disconnect === 'function') observer.disconnect()
      observer = null
      if (timer != null && typeof win.clearTimeout === 'function') win.clearTimeout(timer)
      timer = null
      for (var i = 0; i < cleaners.length; i++) cleaners[i]()
      cleaners = []
    }

    function currentY () {
      if (doc.scrollingElement && typeof doc.scrollingElement.scrollTop === 'number') return doc.scrollingElement.scrollTop
      if (typeof win.pageYOffset === 'number') return win.pageYOffset
      return 0
    }

    function measure () {
      if (typeof doc.getElementById !== 'function') return null
      var el = doc.getElementById(id)
      if (!el || typeof el.getBoundingClientRect !== 'function') return null
      try {
        var top = el.getBoundingClientRect().top + currentY() - headerClearance(doc)
        return top < 0 ? 0 : top
      } catch (e) {
        return null
      }
    }

    function realign () {
      if (cancelled) return
      if (Date.now() > deadline) { stop(); return }
      var top = measure()
      if (top == null || top === alignedTo) return
      alignedTo = top
      writeFragmentScroll(doc, win, top)
    }

    function onScroll () {
      if (cancelled) return
      if (ownScrollDepth) return
      if (ownScrollLeftover) { ownScrollLeftover = 0; return }
      if (alignedTo != null && Math.abs(currentY() - alignedTo) <= 1) return
      stop()
    }

    alignedTo = measure()
    listen(win, 'wheel', stop)
    listen(doc, 'wheel', stop)
    listen(win, 'touchmove', stop)
    listen(doc, 'touchmove', stop)
    listen(win, 'keydown', function (ev) { if (isUserScrollKey(ev)) stop() })
    listen(doc, 'keydown', function (ev) { if (isUserScrollKey(ev)) stop() })
    listen(win, 'scroll', onScroll)

    var root = typeof doc.querySelector === 'function'
      ? (doc.querySelector('article.doc') || doc.querySelector('article'))
      : null
    if (root && typeof win.ResizeObserver === 'function') {
      try {
        observer = new win.ResizeObserver(function () { realign() })
        observer.observe(root)
      } catch (e) {
        observer = null
      }
    }
    if (root && typeof root.querySelectorAll === 'function') {
      var nodes = root.querySelectorAll('img, themed-svg')
      var n
      for (n = 0; nodes && n < nodes.length; n++) {
        listen(nodes[n], 'load', realign)
        listen(nodes[n], 'error', realign)
      }
    }
    if (typeof win.setTimeout === 'function') {
      timer = win.setTimeout(stop, FRAGMENT_REANCHOR_MS)
      if (timer && typeof timer.unref === 'function') timer.unref()
    }
    return stop
  }

  function scrollFragment (doc, win, id) {
    if (!doc || !win || !id || typeof doc.getElementById !== 'function') return false
    var el = doc.getElementById(id)
    if (!el || typeof el.getBoundingClientRect !== 'function') return false
    var y = 0
    if (doc.scrollingElement && typeof doc.scrollingElement.scrollTop === 'number') y = doc.scrollingElement.scrollTop
    else if (typeof win.pageYOffset === 'number') y = win.pageYOffset
    writeFragmentScroll(doc, win, fragmentScrollTop(el.getBoundingClientRect().top, y, headerClearance(doc)))
    return true
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {
      headerClearance: headerClearance,
      fragmentScrollTop: fragmentScrollTop,
      fragmentIdFromHref: fragmentIdFromHref,
      planHashClick: planHashClick,
      acceptHashClick: acceptHashClick,
      loadedFragmentId: loadedFragmentId,
      scrollFragment: scrollFragment,
      FRAGMENT_REANCHOR_MS: FRAGMENT_REANCHOR_MS,
      startFragmentReanchor: startFragmentReanchor,
    }
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return

  document.addEventListener('click', function (ev) {
    var id = acceptHashClick(ev, window.location.href, document)
    if (!id) return
    ev.preventDefault()
    var hash = '#' + id
    if (window.location.hash !== hash && window.history && typeof window.history.pushState === 'function') {
      window.history.pushState(window.history.state, '', hash)
    }
    scrollFragment(document, window, id)
  })

  var pageReanchor = null

  function onSoftLoaded () {
    if (pageReanchor) {
      pageReanchor()
      pageReanchor = null
    }
    var id = loadedFragmentId(window.location.hash, document)
    if (!id) return
    scrollFragment(document, window, id)
    pageReanchor = startFragmentReanchor(document, window, id)
  }

  if (window.SoftNav && typeof window.SoftNav.on === 'function') window.SoftNav.on('loaded', onSoftLoaded)
  document.addEventListener('soft-nav:loaded', onSoftLoaded)
})()
