/* 辰光 Agent 平台 · 登录、工作台、数据统计、个人中心 */
(function () {
  'use strict';

  window.PageInits = window.PageInits || {};

  /* ===================== 登录 ===================== */
  window.PageInits.login = function () {
    const form = document.getElementById('login-form');
    const userInput = document.getElementById('login-username');
    const pwInput = document.getElementById('login-password');
    const capInput = document.getElementById('login-captcha');
    const capBox = document.getElementById('captcha-box');
    const capRefresh = document.getElementById('captcha-refresh');
    const errorBox = document.getElementById('login-error');
    const errorText = document.getElementById('login-error-text');
    const submitBtn = document.getElementById('login-submit');
    const pwToggle = document.querySelector('[data-pw-toggle]');
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';

    function drawCaptcha() {
      code = '';
      for (let i = 0; i < 4; i++) code += charset[Math.floor(Math.random() * charset.length)];
      const xs = [17, 41, 65, 88];
      let svg = '<svg viewBox="0 0 112 42" role="img" aria-label="验证码图片，点击刷新">';
      svg += '<path class="cap-noise" d="M6 29 C 28 12, 46 36, 68 18 S 98 28, 108 15"></path>';
      svg += '<path class="cap-noise" d="M4 15 C 30 27, 50 6, 74 24 S 100 13, 110 27"></path>';
      code.split('').forEach(function (ch, i) {
        const rot = [-12, 9, -8, 11][i];
        const y = [29, 27, 30, 28][i];
        svg += '<text class="cap-char" x="' + xs[i] + '" y="' + y + '" transform="rotate(' + rot + ' ' + xs[i] + ' ' + y + ')" text-anchor="middle">' + ch + '</text>';
      });
      svg += '<circle class="cap-dot" cx="24" cy="9" r="1.4"></circle><circle class="cap-dot" cx="76" cy="33" r="1.2"></circle><circle class="cap-dot" cx="98" cy="8" r="1.1"></circle>';
      svg += '</svg>';
      capBox.innerHTML = svg;
      capBox.setAttribute('aria-label', '验证码图片，点击刷新');
    }
    if (capBox) {
      drawCaptcha();
      capBox.addEventListener('click', function () { drawCaptcha(); if (capInput) { capInput.value = ''; capInput.focus(); } });
    }
    if (capRefresh) capRefresh.addEventListener('click', function () { drawCaptcha(); if (capInput) { capInput.value = ''; capInput.focus(); } });

    function showError(msg) {
      if (errorText) errorText.textContent = msg;
      if (errorBox) errorBox.hidden = false;
    }
    function hideError() { if (errorBox) errorBox.hidden = true; }

    // 演示账号预填，方便直接体验
    if (userInput && !userInput.value) userInput.value = 'admin';
    if (pwInput && !pwInput.value) pwInput.value = '123456';

    if (pwToggle) {
      pwToggle.addEventListener('click', function () {
        const isPw = pwInput.type === 'password';
        pwInput.type = isPw ? 'text' : 'password';
        pwToggle.innerHTML = UI.icon(isPw ? 'eye' : 'lock');
        pwToggle.setAttribute('aria-label', isPw ? '隐藏密码' : '显示密码');
      });
    }

    document.querySelectorAll('[data-demo-username]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        userInput.value = btn.dataset.demoUsername;
        pwInput.value = btn.dataset.demoPassword || '123456';
        hideError();
        capInput.focus();
        document.querySelectorAll('.demo-btn').forEach(function (b) { b.classList.toggle('is-picked', b === btn); });
      });
    });

    [userInput, pwInput, capInput].forEach(function (el) {
      if (el) el.addEventListener('input', hideError);
    });

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        hideError();
        const username = userInput.value.trim();
        const password = pwInput.value;
        const cap = capInput.value.trim();
        if (!username) { showError('请输入用户名'); userInput.focus(); return; }
        if (!password) { showError('请输入密码'); pwInput.focus(); return; }
        if (password !== '123456') { showError('密码错误（演示账号密码为 123456）'); pwInput.focus(); return; }
        if (cap.length !== 4) { showError('请输入 4 位验证码（演示环境输入任意 4 位字符即可）'); capInput.focus(); return; }
        if (username !== 'admin' && username !== 'operator') {
          showError('用户名或密码错误（演示账号：admin 或 operator，密码 123456）');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.innerHTML = UI.icon('loader') + '<span>正在进入工作台…</span>';
        window.setTimeout(function () { window.location.href = 'dashboard.html'; }, 420);
      });
    }
  };

  /* ===================== 工作台 ===================== */
  function dawnWave(values) {
    const W = 380, H = 88, padX = 6, padY = 10;
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = max - min || 1;
    const step = (W - padX * 2) / (values.length - 1);
    const pts = values.map(function (v, i) {
      return [padX + i * step, H - padY - ((v - min) / span) * (H - padY * 2 - 4)];
    });
    // 平滑曲线
    let d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i];
      const cx = (p0[0] + p1[0]) / 2;
      d += ' C' + cx.toFixed(1) + ' ' + p0[1].toFixed(1) + ' ' + cx.toFixed(1) + ' ' + p1[1].toFixed(1) + ' ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1);
    }
    const last = pts[pts.length - 1];
    const peak = pts.reduce(function (a, b) { return b[1] < a[1] ? b : a; }, pts[0]);
    let grid = '';
    [22, 46, 70].forEach(function (y) {
      grid += '<line class="dw-grid" x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '"></line>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="24 小时调用量走势">' +
      grid +
      '<path class="dw-area" d="' + d + ' L' + last[0].toFixed(1) + ' ' + H + ' L' + pts[0][0].toFixed(1) + ' ' + H + ' Z"></path>' +
      '<path class="dw-line" d="' + d + '"></path>' +
      '<circle class="dw-dot" cx="' + peak[0].toFixed(1) + '" cy="' + peak[1].toFixed(1) + '" r="3.4"></circle>' +
      '<circle class="dw-dot" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.4"></circle>' +
      '</svg>';
  }

  window.PageInits.dashboard = function () {
    const D = DB.dashboard;
    const wave = document.getElementById('dawn-wave');
    if (wave) wave.innerHTML = dawnWave(D.hero.trend);

    const trendEl = document.getElementById('dash-trend');
    if (trendEl) {
      Charts.area(trendEl, {
        labels: D.trend.labels, values: D.trend.values, height: 186, name: '调用量', unit: '次',
        ariaLabel: '近 7 天调用量趋势，12 月 18 日达到 128,460 次',
        format: function (v) { return Charts.fmtNum(v); }
      });
    }

    const rankEl = document.getElementById('rank-list');
    if (rankEl) {
      rankEl.innerHTML = D.ranking.map(function (r, i) {
        return '<div class="rank-row">' +
          '<span class="rank-index">' + (i + 1) + '</span>' +
          '<div class="rank-main"><div class="rank-name"><strong>' + UI.esc(r.name) + '</strong><span>' + UI.esc(r.type) + '</span></div>' +
          '<progress class="meter meter--thin" value="' + r.rate + '" max="100" aria-label="成功率 ' + r.rate + '%"></progress></div>' +
          '<div class="rank-val"><strong>' + UI.num(r.calls) + '</strong><span>成功率 ' + r.rate.toFixed(1) + '%</span></div>' +
          '</div>';
      }).join('');
    }

    const modelEl = document.getElementById('model-usage');
    if (modelEl) {
      Charts.hbars(modelEl, {
        items: D.modelUsage.map(function (m) { return { label: m.name, value: m.calls, display: Charts.fmtK(m.calls) }; }),
        labelWidth: 166, valueWidth: 58, rowHeight: 31, color: 'blue', ariaLabel: '模型调用量排行'
      });
    }

    const alertsEl = document.getElementById('dash-alerts');
    if (alertsEl) {
      alertsEl.innerHTML = D.recentAlerts.map(function (a) {
        const dot = a.status === 'firing' ? '' : (a.status === 'watching' ? ' alert-dot--info' : ' alert-dot--ok');
        return '<a class="alert-item alert-item--link" href="system-alerts.html">' +
          '<span class="alert-dot' + dot + '"></span>' +
          '<div class="alert-main"><div class="alert-title">' + UI.esc(a.title) + '</div><div class="alert-meta">' + UI.esc(a.meta) + '</div></div>' +
          '<span class="alert-time">' + UI.esc(a.time) + '</span></a>';
      }).join('');
    }

    const feedEl = document.getElementById('dash-feed');
    if (feedEl) {
      feedEl.innerHTML = D.recentPublishes.map(function (f) {
        return '<div class="feed-item"><span class="feed-icon">' + UI.icon('rocket') + '</span>' +
          '<div class="feed-main"><strong>' + UI.esc(f.name) + ' <span class="mono">' + UI.esc(f.version) + '</span></strong><span>' + UI.esc(f.by) + ' · 已发布</span></div>' +
          '<span class="feed-time">' + UI.esc(f.time) + '</span></div>';
      }).join('');
    }
  };

  /* ===================== 数据统计 ===================== */
  window.PageInits.analytics = function () {
    const A = DB.analytics;
    const trend = document.getElementById('analytics-trend');
    if (trend) {
      Charts.area(trend, {
        labels: A.trend.labels, values: A.trend.calls, height: 196, name: '调用量', unit: '次',
        ariaLabel: '近 7 天每日调用量趋势，12 月 18 日为 128,460 次',
        format: function (v) { return Charts.fmtNum(v); }
      });
    }
    const mix = document.getElementById('model-mix');
    if (mix) {
      Charts.hbars(mix, {
        items: A.modelMix.map(function (m) { return { label: m.name, value: m.calls, display: Charts.fmtK(m.calls) }; }),
        labelWidth: 160, valueWidth: 56, rowHeight: 32, color: 'blue', ariaLabel: '各模型调用量分布'
      });
    }
    const evalEl = document.getElementById('eval-table');
    if (evalEl) {
      UI.table(evalEl, {
        columns: [
          { label: 'Agent', render: function (r) { return '<div class="cell-entity"><span class="entity-icon">' + UI.icon('bot') + '</span><div class="entity-text"><div class="entity-name">' + UI.esc(r.name) + '</div><div class="entity-sub">' + UI.esc(r.type) + '</div></div></div>'; } },
          { label: '调用量', className: 'td-right', render: function (r) { return '<span class="num">' + UI.num(r.calls) + '</span>'; } },
          { label: '成功率', className: 'td-right', render: function (r) { return '<span class="num">' + r.success.toFixed(1) + '%</span>'; } },
          { label: '满意度', className: 'td-right', render: function (r) { return '<span class="num">' + r.satisfaction.toFixed(1) + '%</span>'; } },
          { label: '平均耗时', className: 'td-right', render: function (r) { return '<span class="num">' + UI.esc(r.latency) + '</span>'; } },
          { label: '趋势', className: 'th-right', render: function (r) {
            const iconName = r.trend === 'up' ? 'arrow-up-right' : (r.trend === 'down' ? 'arrow-down-right' : 'minus');
            const cls = r.trend === 'up' ? 'delta--up' : (r.trend === 'down' ? 'delta--down' : 'delta--flat');
            const text = r.trend === 'up' ? '上升' : (r.trend === 'down' ? '回落' : '持平');
            return '<span class="delta ' + cls + '">' + UI.icon(iconName) + text + '</span>';
          } }
        ],
        rows: A.evaluation,
        compact: true
      });
    }
    const heat = document.getElementById('heatmap');
    if (heat) Charts.heatmap(heat, { rows: A.heatmap.rows, cols: A.heatmap.cols, values: A.heatmap.values, ariaLabel: '近 7 天各时段调用热度' });

    document.querySelectorAll('[data-period]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-period]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        UI.toast('已切换统计周期为「' + btn.textContent.trim() + '」（原型演示数据保持不变）', 'info');
      });
    });
  };

  /* ===================== 个人中心 ===================== */
  window.PageInits.profile = function () {
    const grid = document.getElementById('profile-perm-grid');
    const RO_PERMS = ['agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list'];
    const PROFILES = {
      admin: {
        name: '管理员', email: 'admin@chenguang.ai', handle: '@admin', initial: '管', avatar: 'avatar avatar--xl avatar--a',
        badge: '超级管理员', badgeCls: 'badge badge--dark', tags: ['admin 角色', '通配权限 *'],
        roleTag: '管理员（admin）', extra: '<span class="code-chip">*</span><span class="muted small">通配权限 · 覆盖全部 46 项</span>',
        perms: function () { return DB.permissions.map(function (p) { return p.code; }); },
        note: '权限集合在登录成功与页面刷新时通过 GET /api/v1/users/me 获取；超管（is_superuser）不受权限码限制，通配 * 覆盖全部 46 项。'
      },
      operator: {
        name: '运营人员', email: 'operator@chenguang.ai', handle: '@operator', initial: '运', avatar: 'avatar avatar--xl avatar--b',
        badge: '运营人员', badgeCls: 'badge badge--info', tags: ['operator 角色', '19 项业务权限'],
        roleTag: '运营人员（operator）', extra: '<span class="muted small">19 项有效权限 · 不含删除类与系统管理权限</span>',
        perms: function () { return DB.operatorPermissions.slice(); },
        note: '运营人员拥有 19 项业务权限：可创建、编辑、发布与启停业务资产，但不可删除，也不能访问用户、角色与权限管理页面。'
      },
      ro: {
        name: '只读访客', email: 'viewer@chenguang.ai', handle: '@viewer', initial: '访', avatar: 'avatar avatar--xl avatar--c',
        badge: '只读访客', badgeCls: 'badge badge--info', tags: ['viewer 角色', '6 项只读权限'],
        roleTag: '只读访客（viewer）', extra: '<span class="muted small">6 项有效权限 · 仅业务模块列表查看</span>',
        perms: function () { return RO_PERMS.slice(); },
        note: '只读访客仅拥有 6 项业务模块的 list 权限，所有新建、编辑、发布、删除与测试操作均被隐藏，后端接口同样会返回 403。'
      }
    };

    function renderProfile() {
      const view = UI.getView();
      const v = PROFILES[view] || PROFILES.admin;
      const avatar = document.getElementById('profile-avatar');
      if (avatar) { avatar.className = v.avatar; avatar.textContent = v.initial; }
      const nameEl = document.getElementById('profile-name');
      if (nameEl) nameEl.textContent = v.name;
      const contactEl = document.getElementById('profile-contact');
      if (contactEl) contactEl.textContent = v.email + ' · ' + v.handle;
      const metaEl = document.getElementById('profile-meta');
      if (metaEl) {
        metaEl.innerHTML = '<span class="' + v.badgeCls + '"><i class="badge-dot"></i>' + UI.esc(v.badge) + '</span>' +
          v.tags.map(function (t) { return '<span class="tag">' + UI.esc(t) + '</span>'; }).join('') +
          '<span class="badge badge--success"><i class="badge-dot"></i>账号已启用</span>';
      }
      const roleTag = document.getElementById('profile-role-tag');
      if (roleTag) roleTag.textContent = v.roleTag;
      const extra = document.getElementById('profile-role-extra');
      if (extra) extra.innerHTML = v.extra;
      const perms = v.perms();
      const titleEl = document.getElementById('profile-perm-title');
      if (titleEl) titleEl.textContent = '权限码清单（系统共 ' + DB.permissions.length + ' 项 · 当前有效 ' + perms.length + ' 项）';
      if (grid) grid.innerHTML = perms.map(function (code) { return '<span class="perm-chip">' + UI.esc(code) + '</span>'; }).join('');
      const callout = grid && grid.parentNode ? grid.parentNode.querySelector('.callout') : null;
      if (callout) callout.innerHTML = UI.icon('info') + '<span>' + UI.esc(v.note) + '</span>';
    }

    renderProfile();
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-view-set]')) window.setTimeout(renderProfile, 0);
    });
  };
})();
