/*! Valentus fragment jumps: clearance under the sticky header, including after SoftNav. */
;(function () {
  'use strict'

  var HEADER_PAD = 12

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

  function scrollFragment (doc, win, id) {
    if (!doc || !win || !id || typeof doc.getElementById !== 'function') return false
    var el = doc.getElementById(id)
    if (!el || typeof el.getBoundingClientRect !== 'function') return false
    var y = 0
    if (doc.scrollingElement && typeof doc.scrollingElement.scrollTop === 'number') y = doc.scrollingElement.scrollTop
    else if (typeof win.pageYOffset === 'number') y = win.pageYOffset
    win.scrollTo(0, fragmentScrollTop(el.getBoundingClientRect().top, y, headerClearance(doc)))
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

  function onSoftLoaded () {
    var id = loadedFragmentId(window.location.hash, document)
    if (!id) return
    scrollFragment(document, window, id)
  }

  if (window.SoftNav && typeof window.SoftNav.on === 'function') window.SoftNav.on('loaded', onSoftLoaded)
  document.addEventListener('soft-nav:loaded', onSoftLoaded)
})()
