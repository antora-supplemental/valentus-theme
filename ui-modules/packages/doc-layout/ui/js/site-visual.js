/**
 * Valentus visual polish: sticky header shadow + search UX helpers +
 * tree-nav horizontal scroll edge fades.
 * Root light↔dark transition lives in antora-dark-mode (View Transitions +
 * html.color-scheme-animating fallback). Reading width: site-read-width.js.
 */
(function () {
  const nav = document.querySelector('.valentus-site-navbar')
  const root = document.documentElement
  const CHROME_SCROLL_MIN = 8
  const CHROME_SCROLL_DELTA = 5
  let lastScrollY = window.scrollY
  let chromeTick = false

  /** Show navbar + mast when hidden by scroll-away (e.g. "/" search summon). */
  function revealSiteChrome () {
    root.classList.remove('valentus-chrome-scroll-away')
    lastScrollY = window.scrollY
  }

  if (typeof window !== 'undefined') {
    window.adtRevealSiteChrome = revealSiteChrome
  }

  function updateChromeOnScroll () {
    const y = window.scrollY
    if (nav) {
      nav.classList.toggle('is-scrolled', y > 4)
    }
    if (y <= CHROME_SCROLL_MIN) {
      root.classList.remove('valentus-chrome-scroll-away')
    } else if (y > lastScrollY + CHROME_SCROLL_DELTA) {
      root.classList.add('valentus-chrome-scroll-away')
    } else if (y < lastScrollY - CHROME_SCROLL_DELTA) {
      root.classList.remove('valentus-chrome-scroll-away')
    }
    lastScrollY = y
    chromeTick = false
  }

  updateChromeOnScroll()
  window.addEventListener(
    'scroll',
    () => {
      if (chromeTick) return
      chromeTick = true
      window.requestAnimationFrame(updateChromeOnScroll)
    },
    { passive: true }
  )

  // Antora UI default site.js (nav panel): mousedown with detail > 1 → preventDefault
  // so double-clicking nav labels does not select text. When #search-input lives inside
  // [data-panel=menu], that also blocks selecting the query. Stop multi-click mousedown
  // from bubbling out of the search field (tool-band search is already outside the panel;
  // search-chat adds its own stop when present).
  const searchField = document.getElementById('search-field')
  if (searchField && !document.querySelector('[data-valentus-search-chat]')) {
    searchField.addEventListener('mousedown', (e) => {
      if (e.detail > 1) e.stopPropagation()
    })
  }

  // Focus search with / (defer when search-chat owns / and ?)
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('[data-valentus-search-chat]')) return
    if (e.key !== '/') return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const t = e.target
    if (
      t instanceof HTMLElement &&
      (t.isContentEditable ||
        t.tagName === 'INPUT' ||
        t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT')
    ) {
      return
    }
    const input = document.getElementById('search-input')
    if (!input || input.disabled) return
    e.preventDefault()
    revealSiteChrome()
    input.focus()
    input.select()
  })

  /**
   * Tree-nav edge fades: right when more content to the right, left when scrolled
   * away from start. Classes drive mask-image in site-visual.css.
   */
  function updateNavScrollFades (menu) {
    if (!(menu instanceof HTMLElement)) return
    const epsilon = 1
    const maxScroll = menu.scrollWidth - menu.clientWidth
    const canScroll = maxScroll > epsilon
    const atStart = menu.scrollLeft <= epsilon
    const atEnd = menu.scrollLeft >= maxScroll - epsilon
    menu.classList.toggle('valentus-nav-overflow-start', canScroll && !atStart)
    menu.classList.toggle('valentus-nav-overflow-end', canScroll && !atEnd)
  }

  function bindNavScrollFades (menu) {
    if (!(menu instanceof HTMLElement) || menu.dataset.adtNavScrollBound === '1') return
    menu.dataset.adtNavScrollBound = '1'
    const refresh = () => updateNavScrollFades(menu)
    menu.addEventListener('scroll', refresh, { passive: true })
    window.addEventListener('resize', refresh)
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(refresh)
      ro.observe(menu)
    }
    if (typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(refresh)
      mo.observe(menu, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style'],
      })
    }
    refresh()
    // After fonts/icons settle (nav-typology nowrap labels)
    window.setTimeout(refresh, 0)
    window.setTimeout(refresh, 250)
  }

  function initNavScrollFades () {
    document
      .querySelectorAll('nav.nav-menu.nav-tree-only, nav.nav-menu.valentus-nav-tree-only')
      .forEach(bindNavScrollFades)
  }

  /**
   * Resizable vertical splitter between the left nav tree and {doc, ToC}.
   * Persists width to localStorage (`valentus-nav-width`) and supports drag,
   * keyboard arrows, and double-click reset.
   */
  const NAV_STORAGE_KEY = 'valentus-nav-width'
  const NAV_DEFAULT_PX = 256
  const NAV_MIN_PX = 180
  const NAV_MAX_PX = 520

  function navMaxWidthPx () {
    return Math.min(NAV_MAX_PX, Math.max(NAV_MIN_PX, Math.floor(window.innerWidth * 0.42)))
  }

  function clampNavWidth (px) {
    return Math.round(Math.max(NAV_MIN_PX, Math.min(navMaxWidthPx(), px)))
  }

  function readSavedNavWidth () {
    try {
      const raw = localStorage.getItem(NAV_STORAGE_KEY)
      const parsed = raw ? parseInt(raw, 10) : NaN
      if (isFinite(parsed) && parsed >= NAV_MIN_PX && parsed <= NAV_MAX_PX) {
        return clampNavWidth(parsed)
      }
    } catch (e) {}
    return null
  }

  function applyNavWidth (px, persist) {
    const clamped = clampNavWidth(px)
    root.style.setProperty('--valentus-nav-width', clamped + 'px')
    const splitter = document.querySelector('[data-valentus-nav-splitter]')
    if (splitter) {
      splitter.setAttribute('aria-valuenow', String(clamped))
      splitter.setAttribute('aria-valuemax', String(navMaxWidthPx()))
    }
    if (persist) {
      try {
        localStorage.setItem(NAV_STORAGE_KEY, String(clamped))
      } catch (e) {}
    }
    return clamped
  }

  function resetNavWidth () {
    root.style.removeProperty('--valentus-nav-width')
    const splitter = document.querySelector('[data-valentus-nav-splitter]')
    if (splitter) {
      splitter.setAttribute('aria-valuenow', String(NAV_DEFAULT_PX))
    }
    try {
      localStorage.removeItem(NAV_STORAGE_KEY)
    } catch (e) {}
  }

  function ensureNavSplitter () {
    const bodyEl = document.querySelector('.body.valentus-body')
    if (!bodyEl) return null
    let splitter = bodyEl.querySelector('[data-valentus-nav-splitter]')
    if (splitter) return splitter
    const navEl = bodyEl.querySelector('.nav-container')
    if (!navEl) return null
    splitter = document.createElement('div')
    splitter.className = 'valentus-nav-splitter'
    splitter.setAttribute('role', 'separator')
    splitter.setAttribute('aria-orientation', 'vertical')
    splitter.setAttribute('aria-label', 'Resize navigation sidebar')
    splitter.setAttribute('aria-valuemin', String(NAV_MIN_PX))
    splitter.setAttribute('aria-valuemax', String(navMaxWidthPx()))
    splitter.setAttribute('aria-valuenow', String(NAV_DEFAULT_PX))
    splitter.setAttribute('tabindex', '0')
    splitter.setAttribute('data-valentus-nav-splitter', '')
    navEl.insertAdjacentElement('afterend', splitter)
    return splitter
  }

  function bindNavSplitter () {
    const splitter = ensureNavSplitter()
    if (!splitter || splitter.dataset.valentusSplitterBound === '1') return
    splitter.dataset.valentusSplitterBound = '1'
    const navEl = document.querySelector('.body.valentus-body > .nav-container')
    const saved = readSavedNavWidth()
    if (saved !== null) {
      applyNavWidth(saved, false)
    } else if (navEl) {
      const current = Math.round(navEl.getBoundingClientRect().width) || NAV_DEFAULT_PX
      splitter.setAttribute('aria-valuenow', String(clampNavWidth(current)))
    }

    let dragging = false
    let startX = 0
    let startW = NAV_DEFAULT_PX
    let rafId = 0
    let pendingW = NAV_DEFAULT_PX

    function flush () {
      rafId = 0
      applyNavWidth(pendingW, false)
    }

    splitter.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      if (!navEl) return
      dragging = true
      startX = e.clientX
      startW = navEl.getBoundingClientRect().width || NAV_DEFAULT_PX
      root.classList.add('valentus-nav-resizing')
      if (typeof splitter.setPointerCapture === 'function') {
        try { splitter.setPointerCapture(e.pointerId) } catch (err) {}
      }
      e.preventDefault()
    })

    splitter.addEventListener('pointermove', (e) => {
      if (!dragging) return
      pendingW = startW + (e.clientX - startX)
      if (!rafId) rafId = window.requestAnimationFrame(flush)
    })

    function finishDrag (e) {
      if (!dragging) return
      dragging = false
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      root.classList.remove('valentus-nav-resizing')
      if (typeof splitter.releasePointerCapture === 'function') {
        try { splitter.releasePointerCapture(e.pointerId) } catch (err) {}
      }
      applyNavWidth(pendingW, true)
    }

    splitter.addEventListener('pointerup', finishDrag)
    splitter.addEventListener('pointercancel', finishDrag)

    splitter.addEventListener('dblclick', () => {
      resetNavWidth()
    })

    splitter.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 48 : 16
      const current = navEl ? (navEl.getBoundingClientRect().width || NAV_DEFAULT_PX) : NAV_DEFAULT_PX
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        applyNavWidth(current - step, true)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        applyNavWidth(current + step, true)
      } else if (e.key === 'Home') {
        e.preventDefault()
        resetNavWidth()
      }
    })
  }

  function initInteractive () {
    initNavScrollFades()
    bindNavSplitter()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInteractive)
  } else {
    initInteractive()
  }

  if (window.SoftNav && typeof window.SoftNav.on === 'function') {
    window.SoftNav.on('loaded', initInteractive)
  } else {
    document.addEventListener('soft-nav:loaded', initInteractive)
  }
})()
