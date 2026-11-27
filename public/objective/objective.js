/*!
 * objective —— 客观题增强脚本（样式在同目录 objective.css）
 *
 * 由插件覆盖的 partials/problem_description.html 引入，只在客观题页面加载。
 * 页面里的选项与交卷按钮是 ui-default 的 problem_detail.page.tsx 动态生成的，
 * 所以这里用 MutationObserver 盯着 .problem-content，建好之后再补逻辑。
 *
 * 干三件事：
 *   1. 给选中的选项补 is-checked 类（:has 不可用时的兜底，也用于再点一次的样式）
 *   2. 交卷前检查有没有漏题，漏了就弹确认框
 *   3. 开始作答后倒计时，时间到自动交卷
 *
 * 倒计时的几个约定（都写在这里，方便以后改）：
 *   - 只有「非比赛/作业」的客观题才计时（比赛/作业有自己的时间），
 *     所以要计时的页面必须带 window.__OBJECTIVE__.inContest = false；
 *   - 计时起点存在 localStorage：objective.timer.<uid>.<domain>.<docId>，
 *     所以刷新页面不会重新计，重新打开还在接着走；
 *   - 一题都没作答时到点不交空白卷，只清掉计时、等下次作答重新计；
 *   - 到点自动交卷只做一次（点了之后就清计时）。
 */
(function () {
  'use strict';

  var CONF = window.__OBJECTIVE__;
  if (!CONF) return;

  var TIME_LIMIT = Math.max(0, Number(CONF.timeLimit) || 0);   // 分钟，0 = 关闭
  var LABELS = { idle: '答题限时', run: '剩余时间', urgent: '剩余时间', done: '时间到' };

  var autoSubmitting = false;
  var tick = null;
  var timerBox = null;
  var observer = null;
  var scheduleHandle = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function toast(msg, ms) {
    var el = document.createElement('div');
    el.className = 'objective-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, ms || 3200);
  }

  // ---------------------------------------------------------------- 题目与作答

  /** 页面上出现过的所有题号，按 1,2,3-1,3-2 的顺序排好 */
  function questionIds() {
    var ids = {};
    $$('.problem-content [class*="objective_"]').forEach(function (el) {
      var m = /(?:^|\s)objective_([0-9]+(?:-[0-9]+)?)(?:\s|$)/.exec(el.className || '');
      if (m) ids[m[1]] = 1;
    });
    return Object.keys(ids).sort(function (a, b) {
      var pa = a.split('-').map(Number);
      var pb = b.split('-').map(Number);
      return (pa[0] - pb[0]) || ((pa[1] || 0) - (pb[1] || 0));
    });
  }

  function inputsOf(id) {
    return $$('.problem-content .objective-input[name="' + id + '"]');
  }

  /** 这一题作答了没有（单选/多选看有没有勾选，填空/下拉看内容非空） */
  function isAnswered(id) {
    var nodes = inputsOf(id);
    if (!nodes.length) return false;
    var type = nodes[0].type;
    if (type === 'radio' || type === 'checkbox') {
      for (var i = 0; i < nodes.length; i++) if (nodes[i].checked) return true;
      return false;
    }
    return String(nodes[0].value || '').trim() !== '';
  }

  function missingIds() {
    return questionIds().filter(function (id) { return !isAnswered(id); });
  }

  /** 选中的选项补 is-checked（CSS 里还有一份 :has 写法，这里是为了兼容旧浏览器） */
  function mark() {
    $$('.problem-content label.radiobox').forEach(function (lab) {
      var inp = lab.querySelector('input');
      if (inp && inp.checked) lab.classList.add('is-checked');
      else lab.classList.remove('is-checked');
    });
  }

  // ------------------------------------------------------------------ 倒计时

  function timerKey() {
    return 'objective.timer.' + CONF.uid + '.' + CONF.domainId + '.' + CONF.docId;
  }
  function readTimer() {
    try {
      var v = JSON.parse(localStorage.getItem(timerKey()) || 'null');
      return (v && Number(v.t)) ? Number(v.t) : 0;
    } catch (e) { return 0; }
  }
  function writeTimer(t) {
    try { localStorage.setItem(timerKey(), JSON.stringify({ t: t })); } catch (e) { /* ignore */ }
  }
  function clearTimer() {
    try { localStorage.removeItem(timerKey()); } catch (e) { /* ignore */ }
  }

  function ensureBox() {
    if (timerBox && document.body.contains(timerBox)) return timerBox;
    timerBox = document.createElement('div');
    timerBox.className = 'objective-timer';
    timerBox.innerHTML = '<span class="objective-timer__label"></span>'
      + '<b class="objective-timer__val">--:--</b>'
      + '<span class="objective-timer__hint"></span>';
    document.body.appendChild(timerBox);
    return timerBox;
  }

  function setBox(state, valText, hint) {
    var box = ensureBox();
    box.classList.add('is-on');
    box.classList.toggle('is-idle', state === 'idle');
    box.classList.toggle('is-urgent', state === 'urgent');
    box.classList.toggle('is-done', state === 'done');
    box.querySelector('.objective-timer__label').textContent = LABELS[state] || '答题限时';
    box.querySelector('.objective-timer__val').textContent = valText;
    var h = box.querySelector('.objective-timer__hint');
    h.textContent = hint || '';
    h.style.display = hint ? '' : 'none';
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }

  function stopTick() {
    if (tick) { clearInterval(tick); tick = null; }
  }
  function startTick() {
    if (tick) return;
    tick = setInterval(step, 500);
  }

  /** 学生一动笔就开始计时（刷新后如果已有记录，setup 里会直接接着跑） */
  function begin() {
    if (!TIME_LIMIT || CONF.inContest) return;
    if (!readTimer()) writeTimer(Date.now());
    startTick();
    step();
  }

  function step() {
    var startedAt = readTimer();
    if (!startedAt) { stopTick(); return; }
    var remain = startedAt + TIME_LIMIT * 60000 - Date.now();
    if (remain > 0) {
      var urgent = remain <= 60000;
      setBox(urgent ? 'urgent' : 'run', fmt(remain), urgent ? '时间快到了，到点会自动交卷' : '');
      return;
    }
    stopTick();
    setBox('done', '00:00', '时间到，正在自动交卷…');
    expire();
  }

  function expire() {
    var ids = questionIds();
    var missing = missingIds();
    // 一题都没作答：不交空白卷，清掉计时，等他真的开始作答再重新计
    if (ids.length && missing.length === ids.length) {
      clearTimer();
      setBox('idle', fmt(TIME_LIMIT * 60000), '开始作答后自动计时，时间到会自动交卷');
      toast('答题时间已到，但你还没有作答，已重新开始计时');
      return;
    }
    autoSubmit();
  }

  function autoSubmit() {
    var btn = $('.problem-content input[type="submit"]');
    if (!btn || btn.disabled) {
      toast('答题时间到，但当前无法自动交卷，请手动提交');
      return;
    }
    autoSubmitting = true;
    clearTimer();
    try {
      btn.click();
    } catch (e) {
      autoSubmitting = false;
      toast('自动交卷失败，请手动提交');
    }
  }

  // -------------------------------------------------------------- 交卷前检查

  document.addEventListener('click', function (e) {
    if (autoSubmitting) return;
    var target = e.target;
    if (!target || !target.closest) return;
    if (!target.closest('.problem-content input[type="submit"]')) return;
    var missing = missingIds();
    if (!missing.length) return;
    var total = questionIds().length;
    var msg = '还有 ' + missing.length + ' / ' + total + ' 题没有作答：\n'
      + missing.join('、') + '\n\n确定要交卷吗？';
    if (window.confirm(msg)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toast('已取消交卷，请把没答的题补上');
  }, true);

  // ------------------------------------------------------------------ 装配

  function setup() {
    var btn = $('.problem-content input[type="submit"]');
    document.body.classList.toggle('is-objective', !!btn);
    mark();
    if (!btn) { stopTick(); return; }
    if (!TIME_LIMIT || CONF.inContest) return;
    if (readTimer()) {
      startTick();
      step();
    } else {
      setBox('idle', fmt(TIME_LIMIT * 60000), '开始作答后自动计时，时间到会自动交卷');
    }
  }

  function schedule() {
    if (scheduleHandle) return;
    scheduleHandle = setTimeout(function () {
      scheduleHandle = null;
      setup();
    }, 80);
  }

  function watch() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(schedule);
    observer.observe($('.problem-content') || document.body, { childList: true, subtree: true });
  }

  function onInteract(e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('objective-input')) return;
    mark();
    begin();
  }
  document.addEventListener('input', onInteract, true);
  document.addEventListener('change', onInteract, true);

  function boot() {
    setup();
    watch();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  document.addEventListener('vjContentNew', boot);

  /* 给控制台留几个只读小工具（排查用；也方便自动化测试核对「哪些题还没答」） */
  window.__objective = {
    ids: questionIds,
    missing: missingIds,
    answered: isAnswered,
    remainMs: function () {
      var startedAt = readTimer();
      return startedAt ? startedAt + TIME_LIMIT * 60000 - Date.now() : null;
    },
  };
}());
