/**
 * Client half of dsh-user-message-marker.
 *
 * - Recolors user message bubbles through a theme token override layer (`--dsw-specific-bubble`),
 *   so light and dark themes both get their own value and unloading restores the default.
 * - Shows a button in the same color in one row at the top of the composer, right-aligned with the
 *   Chat column, so it sits directly below the host's back-to-bottom control: up and down are one
 *   reach apart.
 * - Clicking the button lands on the previous message the user sent above the current reading
 *   position; repeated clicks keep walking back.
 */
window.__ModuleLoader__.load({
  id: 'dsh-user-message-marker',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PACKAGE_ID = 'dsh-user-message-marker'
    const NS = 'user-message-marker'

    /** Gap the host's own turn navigation leaves between a landed row and the scrollport top. */
    const ALIGN_OFFSET = 24
    const NOTICE_MS = 4000
    const PREVIEW_CHARS = 60

    /**
     * Row kinds the user typed: messages, admitted steering, and command inputs such as `/goal`,
     * whose bubbles share the recolored token. Relies on the host's `data-chat-flow-kind` row marker.
     */
    const USER_KINDS = ['user', 'steering', 'command-input']
    /** Mounted user rows of the Chat flow, in document order. */
    const USER_ROWS = USER_KINDS
      .map(kind => `[data-chat-flow-kind="${kind}"]:not([hidden]):not([hidden] *):not(:empty)`)
      .join(', ')

    const DICTIONARIES = {
      zh: {
        label: '我的上一条',
        hint: '跳到上一条你发送的消息',
        target: '跳到：{preview}',
        earliest: '已是你最早的一条消息',
        older: '已到已加载的最早处，点顶部「加载更早」后再点一次',
      },
      en: {
        label: 'My previous message',
        hint: 'Jump to the previous message you sent',
        target: 'Jump to: {preview}',
        earliest: 'This is your earliest message',
        older: 'Earliest loaded point; load earlier messages at the top, then click again',
      },
    }

    /** A stronger tint of the DeepSeek palette than the defaults (`deepseek-50` light, `neutral-bluish-850` dark). */
    const BUBBLE_TOKENS = {
      '--dsw-specific-bubble': {
        light: 'var(--dsw-static-deepseek-200)',
        dark: 'var(--dsw-static-deepseek-800)',
      },
    }

    const CSS = `
/* The first row of the composer stack. Its width mirrors the host's dock cards (side clearance
   and dock inset; re-check after a DSH upgrade), which puts its right edge on the Chat column's
   right edge: the edge the back-to-bottom control uses, 16px above this row. */
.umm-row {
  display: flex;
  flex: none;
  justify-content: flex-end;
  box-sizing: border-box;
  width: calc(100% - 2 * var(--dsh-composer-side-clearance, 16px) - 4 * var(--dsh-composer-dock-inset, 8px));
  max-width: calc(var(--dsh-composer-card-max-width, 952px) - 4 * var(--dsh-composer-dock-inset, 8px));
  margin: 0 auto;
  pointer-events: none;
}
/* Only the Chat view lists message rows; other Conversation views hide the control. */
[data-conversation-scroll]:not(:has([data-chat-flow]:not([hidden]):not([hidden] *))) .umm-row {
  display: none;
}
.umm-pair {
  position: relative;
  display: flex;
}
.umm-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px 0 11px;
  border: 0;
  border-radius: 100px;
  corner-shape: round;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-specific-bubble);
  box-shadow: var(--dsw-elevation-panel),
    inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-business-primary) 30%, transparent);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
}
@media (hover: hover) {
  .umm-button:hover {
    background: color-mix(in srgb, var(--dsw-specific-bubble) 86%, var(--dsw-alias-state-business-primary));
  }
}
.umm-button:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.umm-icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--dsw-alias-state-business-primary);
}
/* Notices open to the left of the button, clear of the back-to-bottom control above it, and
   out of flow so they never change the composer height. */
.umm-notice:not(:empty) {
  position: absolute;
  top: 50%;
  right: calc(100% + 8px);
  transform: translateY(-50%);
  width: max-content;
  max-width: 320px;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm, 6px);
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-panel);
  font-size: 12px;
  line-height: 18px;
}
`

    const isUserKind = kind => USER_KINDS.includes(kind)

    /** The conversation scrollport that holds both this composer and its Chat rows. */
    function scrollerOf(element) {
      return element === null ? null : element.closest('[data-conversation-scroll]')
    }

    /**
     * User rows that start above the landing line, in document order. A row that an earlier
     * jump landed on sits on that line, so the next click moves past it.
     * @param scroller - conversation scrollport.
     * @returns the rows above the line.
     */
    function userRowsAbove(scroller) {
      const line = scroller.getBoundingClientRect().top + ALIGN_OFFSET - 2
      const rows = []
      for (const row of scroller.querySelectorAll(USER_ROWS)) {
        const rect = row.getBoundingClientRect()
        if (rect.height === 0) continue
        if (rect.top >= line) break
        rows.push(row)
      }
      return rows
    }

    /** Scroll position that lands a row on the line, clamped to the scroll range. */
    function landingTop(scroller, row) {
      const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - ALIGN_OFFSET
      const floor = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      return Math.max(0, Math.min(floor, scroller.scrollTop + offset))
    }

    /**
     * The row the next click lands on: the nearest row above the line that landing can still
     * move. Rows already as high as the scroll range allows (the opening rows of a scrollport
     * at its top) are skipped, so a click there reports the earliest message instead.
     * @param scroller - conversation scrollport.
     * @returns the target row, or null when no row above can be brought into place.
     */
    function nextTarget(scroller) {
      const rows = userRowsAbove(scroller)
      for (let index = rows.length - 1; index >= 0; index--) {
        if (Math.abs(landingTop(scroller, rows[index]) - scroller.scrollTop) >= 1) return rows[index]
      }
      return null
    }

    /** First mounted user row, ringed when there is nothing earlier to reach. */
    function firstUserRow(scroller) {
      for (const row of scroller.querySelectorAll(USER_ROWS)) {
        if (row.getBoundingClientRect().height > 0) return row
      }
      return null
    }

    /** One-line text of a row's bubble for the button tooltip. */
    function previewOf(row) {
      const bubble = row.querySelector('[data-message-bubble]') ?? row
      const text = (bubble.textContent ?? '').replace(/\s+/g, ' ').trim()
      return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text
    }

    /**
     * Write the scroll position immediately, as the host's turn navigation does.
     * @param scroller - conversation scrollport.
     * @param top - target position, already within the scroll range.
     */
    function writeScrollTop(scroller, top) {
      if (Math.abs(top - scroller.scrollTop) < 1) return
      scroller.scrollTop = top
      // Chat decides whether the reader left the tail from scroll events. Reporting the move at once
      // keeps a content update that arrives before the browser's own event from following the tail again.
      scroller.dispatchEvent(new Event('scroll'))
    }

    /** Briefly ring the landed message so the eye finds it after an instant jump. */
    function flash(row) {
      if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const target = row.querySelector('[data-message-bubble]') ?? row.querySelector('[data-message-attachments]') ?? row
      if (typeof target.animate !== 'function') return
      const ring = getComputedStyle(target).getPropertyValue('--dsw-alias-state-business-primary').trim() || 'currentColor'
      target.animate([
        { boxShadow: `0 0 0 0 ${ring}` },
        { boxShadow: `0 0 0 3px ${ring}`, offset: 0.25 },
        { boxShadow: '0 0 0 3px transparent' },
      ], { duration: 1200, easing: 'ease-out' })
    }

    function ArrowUpIcon() {
      return h('svg', { className: 'umm-icon', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M8 13V3.5M3.75 7.75 8 3.5l4.25 4.25',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }))
    }

    /** `conversation.input.dock` entry: the floating jump control of one Session. */
    function PreviousMessageButton({ useChat, useSession, t }) {
      // Both hooks are standard props of this Session slot; a profile without Chat has nothing to mark.
      if (typeof useChat !== 'function' || typeof useSession !== 'function') return null
      return h(PreviousMessageControl, { useChat, useSession, t })
    }

    function PreviousMessageControl({ useChat, useSession, t }) {
      const order = useChat(snapshot => snapshot.order)
      const nodes = useChat(snapshot => snapshot.nodes)
      const hasMore = useSession(snapshot => snapshot.hasMore)
      const hasUserMessage = useMemo(
        () => order.some(key => isUserKind(nodes.get(key)?.kind)),
        [order, nodes],
      )
      const buttonRef = useRef(null)
      const [notice, setNotice] = useState(null)
      const [preview, setPreview] = useState('')

      // Each click mints a new notice so a repeated message restarts its timer and is announced again.
      const show = useCallback((key) => { setNotice(current => ({ key, seq: (current?.seq ?? 0) + 1 })) }, [])
      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => { setNotice(null) }, NOTICE_MS)
        return () => { clearTimeout(timer) }
      }, [notice])

      const readPreview = useCallback(() => {
        const scroller = scrollerOf(buttonRef.current)
        const row = scroller === null ? null : nextTarget(scroller)
        setPreview(row === null ? '' : previewOf(row))
      }, [])

      const jump = useCallback(() => {
        const scroller = scrollerOf(buttonRef.current)
        if (scroller === null) return
        const row = nextTarget(scroller)
        if (row !== null) {
          setNotice(null)
          writeScrollTop(scroller, landingTop(scroller, row))
          flash(row)
          readPreview()
          return
        }
        if (hasMore) {
          // Reaching the top lets Chat page in earlier history; the next click continues from there.
          writeScrollTop(scroller, 0)
          show('older')
          return
        }
        const first = firstUserRow(scroller)
        if (first !== null) flash(first)
        show('earliest')
      }, [hasMore, readPreview, show])

      // With earlier history unloaded, the user's message may sit outside the loaded page.
      if (!hasUserMessage && !hasMore) return null
      return h('div', { className: 'umm-row' },
        h('div', { className: 'umm-pair' },
          h('span', { className: 'umm-notice', role: 'status' }, notice === null ? '' : h('span', { key: notice.seq }, t(notice.key))),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'umm-button',
            title: preview === '' ? t('hint') : t('target', { preview }),
            onClick: jump,
            onPointerEnter: readPreview,
            onFocus: readPreview,
          }, h(ArrowUpIcon), h('span', null, t('label'))),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'theme'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'user-message-marker: dictionaries')
        ctx.effect(() => ctx.theme.overrideTokens(PACKAGE_ID, BUBBLE_TOKENS), 'user-message-marker: bubble color')
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = PACKAGE_ID
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => { tag.remove() }
        }, 'user-message-marker: styles')
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'user-message-marker',
          // Before the todo, goal and queue cards (orders 0–20), so the row stays right under the
          // back-to-bottom control whatever cards the composer shows.
          order: -1000,
          locale: NS,
        }, PreviousMessageButton))
      },
    }
  },
})
