// ==UserScript==
// @name         百度去广告（搜索 + 移动端）
// @namespace    https://github.com/ywarmy/me
// @version      1.0.0
// @description  移除百度搜索结果推广位、右侧广告、移动端广告卡片；保留自然结果与原生布局
// @author       ywarmy
// @match        *://www.baidu.com/*
// @match        *://m.baidu.com/*
// @match        *://baidu.com/*
// @exclude      *://baijiahao.baidu.com/*
// @exclude      *://pan.baidu.com/*
// @grant        none
// @run-at       document-start
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  /* ================= 可调开关 ================= */
  const CFG = {
    hideRightColumn: false, // true = 连右侧整栏（含推荐/热榜）一起隐藏
    removeBaijiahao: false, // true = 一并移除百家号结果（默认只去广告）
    unwrapRedirect: true,   // true = 用结果里的真实网址替换 baidu.com/link 跳转
    debug: false            // true = 控制台打印清理计数
  };

  /* ================= 规则 ================= */
  // 明确带广告语义的容器（百度内部标记，最可靠的一类）
  const AD_SELECTOR = [
    '.ec-tuiguang',
    '.ec_tuiguang_ppouter',
    '.ec_tuiguang_container',
    '[class*="tuiguang"]',
    '.ec_wise_ad',
    '.ec_youxuan_card',
    '.ec_ad_results',
    '.page-banner',
    '[data-tuiguang]',
    '#content_right .ad-block'
  ].join(',');

  // 广告标记文字（需整段完全相等才判定，避免误伤正文里的“广告”二字）
  const AD_LABELS = new Set(['广告', '商业推广', '品牌广告', '赞助商', 'Ad']);

  const AD_CSS =
    AD_SELECTOR + '{display:none !important;}' +
    (CFG.hideRightColumn
      ? '#content_right,[tpl="recommend_list"],#rs_new{display:none !important;}' +
        '#container.sam_newgrid{width:calc(100% - 150px);}' +
        '#container.sam_newgrid #content_left{column-width:590px;width:100%;}'
      : '');

  let removedCount = 0;
  const done = new WeakSet();

  /* ================= 工具 ================= */
  function injectCss() {
    const put = () => {
      if (document.getElementById('bd-ad-clean-style')) return;
      const s = document.createElement('style');
      s.id = 'bd-ad-clean-style';
      s.textContent = AD_CSS;
      (document.head || document.documentElement).appendChild(s);
    };
    if (document.documentElement) put();
    else document.addEventListener('DOMContentLoaded', put, { once: true });
  }

  function removeUnit(el, why) {
    if (!el || el.nodeType !== 1 || done.has(el)) return;
    done.add(el);
    el.remove();
    removedCount++;
    if (CFG.debug) console.log('[baidu-ad-clean] removed:', why, el.id || el.className || el.tagName);
  }

  // 从标记元素往上找它所属的结果块：只认列表的直属子块或最外层 .c-result
  function unitFor(marker) {
    let el = marker;
    for (let i = 0; el && el !== document.body && i < 14; i++, el = el.parentElement) {
      const p = el.parentElement;
      if (p && /^(content_left|content_right|results)$/.test(p.id)) return el;
      if (el.classList && el.classList.contains('c-result')) {
        if (!p || !p.closest('.c-result')) return el;
      }
    }
    return null;
  }

  function isBaijiahao(mu) {
    return /^https?:\/\/baijiahao\.baidu\.com(\/|$|\?)/.test(mu || '');
  }

  // 单条结果：标记检查 + 百家号（可选）+ 还原真实链接
  function checkItem(item) {
    if (!item || item.nodeType !== 1 || done.has(item)) return;

    const style = item.getAttribute('style') || '';
    if (/display\s*:\s*(table|block)\s*!important/i.test(style)) {
      removeUnit(item, 'inline display restore');
      return;
    }

    let mu = item.getAttribute('mu');
    if (!mu && item.dataset && item.dataset.log) {
      try { mu = JSON.parse(item.dataset.log).mu; } catch (e) { mu = null; }
    }
    if (!mu || mu === 'null') return;

    if (CFG.removeBaijiahao && isBaijiahao(mu)) {
      removeUnit(item, 'baijiahao');
      return;
    }

    if (CFG.unwrapRedirect && /^https?:\/\//.test(mu) && mu.indexOf('nourl') === -1) {
      const a = item.querySelector('a[href*="/link?url="]') || item.querySelector('h3 a[href]');
      if (a && a.href.indexOf('baidu.com/link') !== -1) a.setAttribute('href', mu);
    }
  }

  // 扫“广告”文字标记
  function sweepLabels(scope) {
    if (!scope) return;
    for (const el of scope.querySelectorAll('span, a, em')) {
      if (el.childElementCount) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 6 || !AD_LABELS.has(txt)) continue;
      // 标题里的“广告”二字（如搜“广告”）不是标记；摘要里整段句子中的用法也不算
      if (el.closest('h3')) continue;
      const abs = el.closest('.c-abstract');
      if (abs && (abs.textContent || '').trim().length > 10) continue;
      const unit = unitFor(el);
      if (unit) removeUnit(unit, 'label:' + txt);
    }
  }

  function sweep() {
    if (!document.body) return;

    for (const el of document.querySelectorAll(AD_SELECTOR)) {
      removeUnit(unitFor(el) || el, 'marker');
    }

    const scopes = ['#content_left', '#content_right', '#results', '#page'];
    let found = false;
    for (const sel of scopes) {
      const scope = document.querySelector(sel);
      if (!scope) continue;
      found = true;
      sweepLabels(scope);
    }
    if (!found) sweepLabels(document.body); // 结构变化时的兜底

    for (const item of document.querySelectorAll(
      '#content_left > div, #content_left > table, #content_right > table, #content_right > div, .c-result'
    )) {
      checkItem(item);
    }

    if (CFG.debug) console.log('[baidu-ad-clean] total removed:', removedCount);
  }

  /* ================= 启动 ================= */
  let timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try { sweep(); } catch (e) { if (CFG.debug) console.error(e); }
    }, 120);
  }

  injectCss();
  sweep();

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', sweep, { once: true });
  window.addEventListener('load', sweep, { once: true });

  // 百度偶尔用脚本二次补回“广告”标记/样式，前 12 秒每秒兜底一次后停止
  let ticks = 0;
  const fallback = setInterval(() => {
    try { sweep(); } catch (e) {}
    if (++ticks >= 12) clearInterval(fallback);
  }, 1000);
})();
