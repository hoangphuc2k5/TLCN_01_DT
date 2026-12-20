import { useEffect } from 'react';

// Ant puts some ARIA attributes on wrappers. Keep them on the elements
// that provide the corresponding interaction and make scroll areas reachable.
export function useAccessibleAntRegions() {
  useEffect(() => {
    const scrollSelector = '.ant-table-content, .ant-table-body, .timetable-grid-wrap, .dashboard-table-wrap';
    const selector = '.ant-tabs-nav, .ant-select[aria-required], .ant-menu-item[aria-describedby], ' + scrollSelector;
    const observed = new Set();
    const originalAttributes = new WeakMap();
    const pending = new Set();
    let frame = 0;
    let active = true;

    function updateScrollRegion(element) {
      if (!element.isConnected) return;
      const style = getComputedStyle(element);
      const horizontal = /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
      const vertical = /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
      element.toggleAttribute('data-horizontal-scroll', horizontal);
      if ((horizontal || vertical) && !element.hasAttribute('tabindex')) {
        originalAttributes.set(element, ['tabindex', 'role', 'aria-label'].map(name => [name, element.getAttribute(name)]));
        const cardTitle = element.closest('.ant-card')?.querySelector(':scope > .ant-card-head .ant-card-head-title')?.textContent?.trim();
        const name = element.matches('.timetable-grid-wrap') ? 'Bảng thời khóa biểu'
          : element.matches('.dashboard-table-wrap') ? 'Bảng tổng quan'
            : cardTitle ? 'Bảng ' + cardTitle : 'Bảng dữ liệu';
        element.setAttribute('tabindex', '0');
        element.setAttribute('data-keyboard-scroll', '');
        if (!element.hasAttribute('role')) element.setAttribute('role', 'region');
        if (!element.hasAttribute('aria-label') && !element.hasAttribute('aria-labelledby')) {
          element.setAttribute('aria-label', name + ', có thể cuộn');
        }
      } else if (!horizontal && !vertical && element.hasAttribute('data-keyboard-scroll')) {
        for (const [name, value] of originalAttributes.get(element) || []) {
          if (value === null) element.removeAttribute(name);
          else element.setAttribute(name, value);
        }
        originalAttributes.delete(element);
        element.removeAttribute('data-keyboard-scroll');
      }
    }

    const resize = new ResizeObserver(entries => {
      for (const entry of entries) updateScrollRegion(entry.target);
    });

    function repair(element) {
      if (!element.isConnected) return;
      if (element.matches('.ant-tabs-nav')) {
        const list = element.querySelector(':scope > .ant-tabs-nav-wrap > .ant-tabs-nav-list');
        if (list) {
          const orientation = element.getAttribute('aria-orientation') || list.getAttribute('aria-orientation') || 'horizontal';
          element.removeAttribute('role');
          element.removeAttribute('aria-orientation');
          if (list.getAttribute('role') !== 'tablist') list.setAttribute('role', 'tablist');
          if (list.getAttribute('aria-orientation') !== orientation) list.setAttribute('aria-orientation', orientation);
          const more = element.querySelector('.ant-tabs-nav-more');
          if (more && !more.hasAttribute('aria-label')) more.setAttribute('aria-label', 'Xem thêm thẻ');
        }
      } else if (element.matches('.ant-menu-item[aria-describedby]')) {
        const ids = element.getAttribute('aria-describedby').split(/\s+/).filter(id => document.getElementById(id));
        if (ids.length && element.getAttribute('aria-describedby') !== ids.join(' ')) element.setAttribute('aria-describedby', ids.join(' '));
        else if (!ids.length) element.removeAttribute('aria-describedby');
      } else if (element.matches('.ant-select[aria-required]')) {
        if (element.querySelector('[role="combobox"][aria-required]')) element.removeAttribute('aria-required');
      } else if (element.matches(scrollSelector)) {
        if (!observed.has(element)) {
          observed.add(element);
          resize.observe(element);
        }
        updateScrollRegion(element);
      }
    }

    function enqueue(root) {
      if (!(root instanceof Element)) return;
      if (root.matches(selector)) pending.add(root);
      for (const element of root.querySelectorAll(selector)) pending.add(element);
    }
    function flush() {
      frame = 0;
      for (const element of pending) repair(element);
      pending.clear();
      for (const element of observed) {
        if (!element.isConnected) {
          resize.unobserve(element);
          observed.delete(element);
        }
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(flush);
    }
    const mutations = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.target.matches(selector)) pending.add(record.target);
          else if (record.target.matches('.ant-tabs-nav-list')) {
            const nav = record.target.closest('.ant-tabs-nav');
            if (nav) pending.add(nav);
          }
        } else {
          for (const node of record.addedNodes) enqueue(node);
          const parent = record.target instanceof Element && record.target.closest(scrollSelector);
          if (parent) pending.add(parent);
        }
      }
      if (pending.size || records.some(record => record.removedNodes.length)) schedule();
    });
    enqueue(document.body);
    flush();
    document.fonts?.ready.then(() => {
      if (!active) return;
      for (const element of observed) pending.add(element);
      schedule();
    });
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-orientation', 'aria-required', 'aria-describedby'] });
    return () => {
      active = false;
      mutations.disconnect();
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}
