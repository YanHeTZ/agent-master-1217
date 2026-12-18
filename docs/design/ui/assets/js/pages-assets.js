/* 辰光 Agent 平台 · 业务资产页面：Agent / 模型 / 供应商 / Prompt / 知识库 / 工具 */
(function () {
  'use strict';

  window.PageInits = window.PageInits || {};

  function esc(v) { return UI.esc(v); }
  function icon(n, c) { return UI.icon(n, c); }
  function refreshPerms() { UI.applyView(UI.getView(), true); }

  function jsonHighlight(value) {
    const raw = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return raw.replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?/g, function (m, str, colon, bool) {
      if (str) {
        if (colon) return '<span class="json-key">' + esc(str) + '</span>' + esc(colon);
        return '<span class="json-str">' + esc(str) + '</span>';
      }
      if (bool) return '<span class="json-bool">' + bool + '</span>';
      return '<span class="json-num">' + m + '</span>';
    });
  }

  function agentIcon(type) {
    return { conversation: 'message-square', analysis: 'bar-chart-3', creative: 'sparkles', workflow: 'workflow', tool: 'wrench' }[type] || 'bot';
  }
  function agentIconTone(type) {
    return { conversation: '', analysis: ' entity-icon--teal', creative: ' entity-icon--amber', workflow: '', tool: ' entity-icon--slate' }[type] || '';
  }

  /* ===================== Agent 列表 ===================== */
  window.PageInits.agents = function () {
    let rows = DB.agents.slice();
    let page = 1;
    const pageSize = 8;
    const els = {
      search: document.getElementById('agent-search'),
      type: document.getElementById('agent-type'),
      status: document.getElementById('agent-status'),
      table: document.getElementById('agent-table'),
      pager: document.getElementById('agent-pagination'),
      count: document.getElementById('agent-count')
    };
    if (!els.table) return;

    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const type = els.type ? els.type.value : '';
      const status = els.status ? els.status.value : '';
      return rows.filter(function (a) {
        if (type && a.type !== type) return false;
        if (status && a.status !== status) return false;
        if (q && (a.name + ' ' + a.desc + ' ' + a.modelName + ' ' + a.tags.join(' ')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 个 Agent';
      UI.table(els.table, {
        columns: [
          { label: 'Agent', render: function (a) {
            return '<div class="cell-entity"><span class="entity-icon' + agentIconTone(a.type) + '">' + icon(agentIcon(a.type)) + '</span>' +
              '<div class="entity-text"><div class="entity-name"><a href="agent-detail.html?id=' + a.id + '">' + esc(a.name) + '</a></div><div class="entity-sub">' + esc(a.desc) + '</div></div></div>';
          } },
          { label: '类型', render: function (a) { return '<span class="tag">' + esc(a.typeLabel) + '</span>'; } },
          { label: '绑定模型', render: function (a) { return '<span class="nowrap">' + esc(a.modelName) + '</span>'; } },
          { label: '状态', render: function (a) { return UI.badge(a.statusLabel, UI.statusTone(a.status)); } },
          { label: '近 7 日调用', className: 'td-right', render: function (a) { return '<span class="num">' + UI.num(a.calls7d) + '</span>'; } },
          { label: '成功率', render: function (a) {
            const rate = a.successRate || 0;
            return '<div class="row-progress"><progress class="meter meter--thin' + (rate < 90 ? ' meter--amber' : '') + '" value="' + rate + '" max="100"></progress><span>' + rate.toFixed(1) + '%</span></div>';
          } },
          { label: '版本', render: function (a) { return '<span class="code-chip">' + esc(a.version) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (a) {
            const isLive = a.status === 'active';
            let html = '<div class="actions">';
            html += '<a class="act" href="agent-detail.html?id=' + a.id + '" title="查看详情">' + icon('eye') + '<span>查看</span></a>';
            if (a.status === 'draft') {
              html += '<button type="button" class="act act--primary" data-agent-action="publish" data-id="' + a.id + '" data-permission="agent:publish" title="发布 Agent">' + icon('rocket') + '<span>发布</span></button>';
            } else {
              html += '<button type="button" class="act ' + (isLive ? 'act--warn' : 'act--primary') + '" data-agent-action="toggle" data-id="' + a.id + '" data-permission="agent:control" title="' + (isLive ? '停止运行' : '启动运行') + '">' + icon(isLive ? 'pause' : 'play') + '<span>' + (isLive ? '停止' : '启动') + '</span></button>';
            }
            html += '<a class="act" href="agent-create.html?id=' + a.id + '" data-permission="agent:update" title="编辑 Agent">' + icon('pencil') + '<span>编辑</span></a>';
            html += '<button type="button" class="act act--icon act--danger" data-agent-action="delete" data-id="' + a.id + '" data-permission="agent:delete" title="删除 Agent" aria-label="删除 ' + esc(a.name) + '">' + icon('trash') + '</button>';
            html += '</div>';
            return html;
          } }
        ],
        rows: slice,
        emptyTitle: '没有找到匹配的 Agent',
        emptyDesc: '尝试调整关键词、类型或状态筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    function bind() {
      if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
      if (els.type) els.type.addEventListener('change', function () { page = 1; render(); });
      if (els.status) els.status.addEventListener('change', function () { page = 1; render(); });
      els.table.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-agent-action]');
        if (!btn) return;
        const id = Number(btn.dataset.id);
        const agent = rows.find(function (a) { return a.id === id; });
        if (!agent) return;
        const act = btn.dataset.agentAction;
        if (act === 'toggle') {
          const live = agent.status === 'active';
          UI.confirm({
            title: live ? '停止 Agent「' + agent.name + '」？' : '启动 Agent「' + agent.name + '」？',
            message: live ? '停止后，新的对话请求将无法路由到该 Agent，已有会话不受影响。' : '启动后，该 Agent 将立即对外提供对话服务。',
            confirmText: live ? '停止运行' : '启动运行',
            icon: live ? 'pause' : 'play',
            confirmClass: live ? 'btn--confirm' : 'btn--primary',
            onConfirm: function () {
              agent.status = live ? 'inactive' : 'active';
              agent.statusLabel = live ? '已停用' : '运行中';
              UI.toast(live ? '已停止「' + agent.name + '」' : '已启动「' + agent.name + '」', live ? 'info' : 'success');
              render();
            }
          });
        } else if (act === 'publish') {
          agent.status = 'active';
          agent.statusLabel = '运行中';
          agent.version = 'v1.0';
          UI.toast('已发布「' + agent.name + '」v1.0', 'success');
          render();
        } else if (act === 'delete') {
          UI.confirm({
            title: '删除 Agent「' + agent.name + '」？',
            message: '删除后，该 Agent 的配置、版本记录与调用统计将一并移除，且无法恢复。',
            detail: '当前版本 ' + agent.version + ' · 近 7 日调用 ' + UI.num(agent.calls7d) + ' 次',
            confirmText: '确认删除',
            onConfirm: function () {
              rows = rows.filter(function (a) { return a.id !== id; });
              DB.agents = DB.agents.filter(function (a) { return a.id !== id; });
              UI.toast('已删除「' + agent.name + '」', 'success');
              render();
            }
          });
        }
      });
    }

    bind();
    render();
  };

  /* ===================== Agent 详情 ===================== */
  window.PageInits['agent-detail'] = function () {
    const id = Number(UI.param('id', '1'));
    const agent = DB.agents.find(function (a) { return a.id === id; }) || DB.agents[0];
    if (!agent) return;
    document.title = '辰光 Agent · ' + agent.name;
    const crumbEl = document.querySelector('.crumbs .crumb-current');
    if (crumbEl) crumbEl.textContent = agent.name;
    const editLink = document.getElementById('agent-edit-link');
    if (editLink) editLink.setAttribute('href', 'agent-create.html?id=' + agent.id);

    const hero = document.getElementById('agent-hero');
    if (hero) {
      hero.innerHTML = '<div class="agent-hero-main">' +
          '<span class="avatar avatar--xl avatar--a">' + icon(agentIcon(agent.type)) + '</span>' +
          '<div><div class="agent-hero-title"><h1>' + esc(agent.name) + '</h1>' + UI.badge(agent.statusLabel, UI.statusTone(agent.status)) + '<span class="code-chip">' + esc(agent.version) + '</span>' +
            agent.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
            '<p class="agent-hero-desc">' + esc(agent.desc) + '</p>' +
            '<div class="agent-hero-meta"><span>' + icon('user') + ' ' + esc(agent.owner) + '</span><span>' + icon('clock') + ' 更新于 ' + esc(agent.updatedAt) + '</span><span>' + icon('cpu') + ' ' + esc(agent.modelName) + '</span><span>' + icon('git-branch') + ' ' + agent.versions.length + ' 个版本</span></div></div>' +
        '</div>' +
        '<div class="agent-hero-actions">' +
          (agent.status === 'active'
            ? '<button type="button" class="btn btn--outline" data-detail-toggle data-permission="agent:control">' + icon('pause') + '<span>停止</span></button>'
            : '<button type="button" class="btn btn--outline" data-detail-toggle data-permission="agent:control">' + icon('play') + '<span>启动</span></button>') +
          '<button type="button" class="btn btn--outline" data-detail-test>' + icon('message-square') + '<span>测试对话</span></button>' +
          '<a class="btn btn--outline" href="agent-create.html?id=' + agent.id + '" data-permission="agent:update">' + icon('pencil') + '<span>编辑配置</span></a>' +
          '<button type="button" class="btn btn--primary" data-detail-publish data-permission="agent:publish">' + icon('rocket') + '<span>发布新版本</span></button>' +
        '</div>';
    }

    const config = document.getElementById('agent-config');
    if (config) {
      config.innerHTML = '<div class="config-list">' +
        '<div class="config-row"><span class="config-label">' + icon('cpu') + '推理模型</span><span class="config-value">' + esc(agent.modelName) + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('book-open') + 'Prompt 模板</span><span class="config-value">' + esc(agent.promptName || '未绑定') + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('sliders') + 'Temperature</span><span class="config-value">' + agent.temperature + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('sliders') + 'Top P</span><span class="config-value">' + agent.topP + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('layers') + '最大输出 Token</span><span class="config-value">' + UI.num(agent.maxTokens) + '</span></div>' +
      '</div>';
    }

    const attach = document.getElementById('agent-attachments');
    if (attach) {
      let html = '<div class="config-label config-label--gap">' + icon('database') + '知识库（' + agent.knowledge.length + '）</div>';
      html += '<div class="attach-list">' + (agent.knowledge.length ? agent.knowledge.map(function (k) {
        return '<div class="attach-item"><span class="attach-icon">' + icon('database') + '</span><div class="attach-main"><strong>' + esc(k) + '</strong><span>混合检索 · Top K 5 · 阈值 0.72</span></div><span class="attach-tag">RAG</span></div>';
      }).join('') : '<span class="hint">未绑定知识库</span>') + '</div>';
      html += '<div class="config-label config-label--gap-lg">' + icon('wrench') + '工具（' + agent.tools.length + '）</div>';
      html += '<div class="attach-list">' + (agent.tools.length ? agent.tools.map(function (t) {
        return '<div class="attach-item"><span class="attach-icon">' + icon('wrench') + '</span><div class="attach-main"><strong>' + esc(t) + '</strong><span>Agent 可在对话中按需调用</span></div><span class="attach-tag">已启用</span></div>';
      }).join('') : '<span class="hint">未绑定工具</span>') + '</div>';
      attach.innerHTML = html;
    }

    const promptEl = document.getElementById('agent-prompt');
    if (promptEl) promptEl.textContent = agent.systemPrompt;

    const versionsEl = document.getElementById('agent-versions');
    function renderVersions() {
      if (!versionsEl) return;
      versionsEl.innerHTML = agent.versions.map(function (v) {
        return '<div class="version-item' + (v.current ? ' is-current' : '') + '"><span class="version-dot"></span><div class="version-main">' +
          '<div class="version-head"><strong>' + esc(v.version) + '</strong>' + (v.current ? UI.badge('当前版本', 'info') : '') + '<span class="version-meta version-meta--end">' + esc(v.publishedBy) + ' · ' + esc(v.publishedAt) + '</span></div>' +
          '<div class="version-note">' + esc(v.changelog) + '</div>' +
          (v.current ? '' : '<button type="button" class="act act--primary act--flush" data-rollback="' + esc(v.version) + '" data-permission="agent:publish">' + icon('rotate') + '回滚到此版本</button>') +
          '</div></div>';
      }).join('');
      refreshPerms();
    }
    renderVersions();

    const metrics = document.getElementById('agent-metrics');
    if (metrics) {
      metrics.innerHTML = '<div class="metric-grid">' +
        '<div class="metric"><div class="metric-label">' + icon('activity') + '近 7 日调用</div><div class="metric-value">' + UI.num(agent.calls7d) + '</div><div class="metric-note">较上周 +12.4%</div></div>' +
        '<div class="metric"><div class="metric-label">' + icon('check-circle') + '成功率</div><div class="metric-value">' + agent.successRate.toFixed(1) + '<small>%</small></div><div class="metric-note">目标 ≥ 95%</div></div>' +
        '<div class="metric"><div class="metric-label">' + icon('clock') + '平均延迟</div><div class="metric-value">' + agent.avgLatency + '<small>s</small></div><div class="metric-note">P95 为 ' + (agent.avgLatency * 2.1).toFixed(1) + 's</div></div>' +
        '<div class="metric"><div class="metric-label">' + icon('wallet') + '近 7 日费用</div><div class="metric-value"><small>¥</small>' + agent.cost7d.toFixed(1) + '</div><div class="metric-note">单次约 ¥' + (agent.calls7d ? (agent.cost7d / agent.calls7d).toFixed(3) : '0.000') + '</div></div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="meta-row"><span>' + icon('trending-up') + '近 7 日调用趋势</span><span class="spacer"></span></div>' +
      '<div class="spark-wide">' + Charts.sparklineHTML([62, 74, 68, 82, 79, 90, 96], { width: 248, height: 40 }) + '</div>';
    }

    const preview = document.getElementById('agent-preview');
    if (preview) {
      preview.innerHTML = '<div class="chat-preview">' +
        '<div class="bubble bubble--bot">' + esc(agent.welcome) + '</div>' +
        '<div class="bubble bubble--user">' + esc(agent.suggestions[0] || '你好，介绍一下你能做什么') + '</div>' +
        '<div class="bubble bubble--bot">' + esc(agent.systemPrompt.slice(0, 86)) + '…</div>' +
        '<div class="suggest-row">' + agent.suggestions.slice(0, 3).map(function (s) { return '<span class="suggest">' + esc(s) + '</span>'; }).join('') + '</div>' +
      '</div>';
    }

    function openTestModal() {
      const m = UI.openModal({
        title: '测试对话 · ' + agent.name,
        subtitle: '原型演示：当前绑定 ' + agent.modelName + ' · 版本 ' + agent.version,
        size: 'lg',
        body: '<div class="chat-preview" data-test-thread>' +
            '<div class="bubble bubble--bot">' + esc(agent.welcome) + '</div>' +
            '<div class="bubble bubble--user">' + esc(agent.suggestions[0] || '你好') + '</div>' +
            '<div class="bubble bubble--bot">收到。我会优先依据已绑定的知识库内容回答，并在需要时调用工具补充实时信息。你可以继续追问，或粘贴订单号让我帮你查询。</div>' +
          '</div>' +
          '<div class="input-group mt-12"><label class="sr-only" for="agent-test-msg">输入测试消息</label><textarea class="textarea" id="agent-test-msg" rows="2" placeholder="输入测试消息，例如：帮我查询订单 CG202612180042"></textarea></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>关闭</button><button type="button" class="btn btn--primary" data-test-send>' + icon('send') + '<span>发送测试消息</span></button>'
      });
      const btn = m.el.querySelector('[data-test-send]');
      const input = m.el.querySelector('#agent-test-msg');
      const thread = m.el.querySelector('[data-test-thread]');
      btn.addEventListener('click', function () {
        const text = (input.value || '帮我查询订单 CG202612180042').trim();
        thread.insertAdjacentHTML('beforeend', '<div class="bubble bubble--user">' + esc(text) + '</div><div class="bubble bubble--bot">已收到测试消息。演示环境未连接真实模型，正式环境将返回模型推理结果与工具调用链路。</div>');
        input.value = '';
        thread.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }

    document.querySelectorAll('[data-detail-test]').forEach(function (btn) {
      if (btn.closest('#agent-hero') || btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', openTestModal);
    });

    if (hero && !hero.dataset.bound) {
      hero.dataset.bound = '1';
      hero.addEventListener('click', function (e) {
        if (e.target.closest('[data-detail-test]')) { openTestModal(); return; }
        if (e.target.closest('[data-detail-toggle]')) {
          UI.confirm({
            title: agent.status === 'active' ? '停止「' + agent.name + '」？' : '启动「' + agent.name + '」？',
            message: agent.status === 'active' ? '停止后新会话将无法路由到该 Agent。' : '启动后立即对外提供对话服务。',
            confirmText: agent.status === 'active' ? '停止运行' : '启动运行',
            confirmClass: agent.status === 'active' ? 'btn--confirm' : 'btn--primary',
            onConfirm: function () {
              agent.status = agent.status === 'active' ? 'inactive' : 'active';
              agent.statusLabel = agent.status === 'active' ? '运行中' : '已停用';
              UI.toast(agent.status === 'active' ? '已启动「' + agent.name + '」' : '已停止「' + agent.name + '」');
              window.PageInits['agent-detail']();
            }
          });
          return;
        }
        if (e.target.closest('[data-detail-publish]')) {
          const m = UI.openModal({
            title: '发布新版本', subtitle: '当前版本 ' + agent.version + ' · 发布后新会话立即生效',
            size: 'md',
            body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="publish-version">新版本号</label><input class="input" id="publish-version" value="v2.5" readonly></div>' +
              '<div class="form-row--full"><label class="label" for="publish-changelog">变更说明 <span class="req">*</span></label><textarea class="textarea" id="publish-changelog" rows="4" placeholder="描述本次变更内容，例如：优化退换货话术并调整召回阈值">优化退换货话术，接入售后服务 FAQ 知识库</textarea><div class="hint">发布后将生成版本快照，可随时回滚到历史版本。</div></div></div>',
            footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-publish-ok>' + icon('rocket') + '<span>确认发布</span></button>'
          });
          m.el.querySelector('[data-publish-ok]').addEventListener('click', function () {
            const note = m.el.querySelector('#publish-changelog').value.trim() || '优化 Agent 配置';
            const ver = m.el.querySelector('#publish-version').value;
            agent.versions.forEach(function (v) { v.current = false; });
            agent.versions.unshift({ version: ver, changelog: note, publishedBy: '管理员', publishedAt: '2026-12-18 10:05', current: true });
            agent.version = ver;
            agent.updatedAt = '2026-12-18 10:05';
            UI.closeModal();
            UI.toast('已发布「' + agent.name + '」' + ver, 'success');
            window.PageInits['agent-detail']();
          });
        }
      });
    }

    if (versionsEl && !versionsEl.dataset.bound) {
      versionsEl.dataset.bound = '1';
      versionsEl.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-rollback]');
        if (!btn) return;
        UI.confirm({
          title: '回滚到 ' + btn.dataset.rollback + '？',
          message: '回滚后，新会话将使用该历史版本的配置；当前版本会保留在版本记录中。',
          confirmText: '确认回滚', icon: 'rotate', confirmClass: 'btn--primary',
          onConfirm: function () {
            const target = agent.versions.find(function (v) { return v.version === btn.dataset.rollback; });
            if (target) {
              agent.versions.forEach(function (v) { v.current = v === target; });
              agent.version = target.version;
              UI.toast('已回滚「' + agent.name + '」到 ' + target.version, 'success');
              window.PageInits['agent-detail']();
            }
          }
        });
      });
    }
    refreshPerms();
  };

  /* ===================== 创建 Agent ===================== */
  window.PageInits['agent-create'] = function () {
    const form = document.getElementById('agent-create-form');
    if (!form) return;
    const editId = UI.param('id', '');
    const editing = editId ? (DB.agents.find(function (a) { return String(a.id) === String(editId); }) || null) : null;

    const model = document.getElementById('new-agent-model');
    const promptSel = document.getElementById('new-agent-prompt');
    const kbGroup = document.getElementById('new-agent-kb-chips');
    const toolGroup = document.getElementById('new-agent-tool-chips');

    // 下拉与挂载项统一从 DB 资产生成，保证任意 Agent 编辑时都能完整回填
    if (model) {
      model.innerHTML = DB.models.map(function (m) {
        const suffix = m.status === 'available' ? '' : '（' + m.statusLabel + '）';
        return '<option value="' + esc(m.name) + '">' + esc(m.name + suffix) + '</option>';
      }).join('');
      const defModel = editing ? null : DB.models.find(function (m) { return m.isDefault; });
      if (defModel) model.value = defModel.name;
    }
    if (promptSel) {
      const promptList = DB.prompts.filter(function (p) {
        return p.status === 'published' || (editing && p.name === editing.promptName);
      });
      promptSel.innerHTML = '<option value="">不绑定模板，直接编辑下方提示词</option>' + promptList.map(function (p) {
        return '<option value="' + esc(p.name) + '">' + esc(p.name + '（' + p.version + '）') + '</option>';
      }).join('');
    }
    function renderChipGroup(group, names, defaults) {
      if (!group) return;
      const on = defaults || [];
      group.innerHTML = names.map(function (name) {
        const active = on.indexOf(name) !== -1;
        return '<button type="button" class="chip' + (active ? ' is-active' : '') + '">' + icon(active ? 'check' : 'plus') + esc(name) + '</button>';
      }).join('');
    }
    renderChipGroup(kbGroup, DB.knowledgeBases.map(function (k) { return k.name; }), ['产品帮助中心', '售后服务 FAQ 库']);
    renderChipGroup(toolGroup, DB.tools.map(function (t) { return t.name; }), ['订单查询', '工单创建']);

    if (editing) {
      document.body.dataset.pagePermission = 'agent:update';
      document.title = '辰光 Agent · 编辑 ' + editing.name;
      const titleEl = document.getElementById('agent-create-title');
      if (titleEl) titleEl.textContent = '编辑 Agent';
      const subEl = document.getElementById('agent-create-sub');
      if (subEl) subEl.textContent = '修改「' + editing.name + '」的基础信息、模型与提示词、知识库与工具配置，完成后保存草稿或发布新版本。';
      const crumbEl = document.querySelector('.crumbs .crumb-current');
      if (crumbEl) crumbEl.textContent = '编辑 ' + editing.name;
      refreshPerms();
    }

    const temp = document.getElementById('new-agent-temp');
    const tempVal = document.getElementById('new-agent-temp-val');
    if (temp && tempVal) {
      temp.addEventListener('input', function () { tempVal.textContent = Number(temp.value).toFixed(1); });
    }
    const name = document.getElementById('new-agent-name');
    const desc = document.getElementById('new-agent-desc');
    const type = document.getElementById('new-agent-type');
    const welcome = document.getElementById('new-agent-welcome');
    const versionInput = document.getElementById('new-agent-version');

    function selectChips(groupId, values) {
      const group = document.getElementById(groupId);
      if (!group) return;
      group.querySelectorAll('.chip').forEach(function (chip) {
        const label = chip.textContent.trim();
        const on = values.indexOf(label) !== -1;
        chip.classList.toggle('is-active', on);
        chip.innerHTML = icon(on ? 'check' : 'plus') + esc(label);
      });
    }

    if (editing) {
      name.value = editing.name;
      desc.value = editing.desc;
      type.value = editing.type;
      if (model) model.value = editing.modelName;
      if (promptSel) {
        const hasPrompt = editing.promptName && Array.prototype.some.call(promptSel.options, function (o) { return o.value === editing.promptName; });
        promptSel.value = hasPrompt ? editing.promptName : '';
      }
      if (temp && tempVal) { temp.value = editing.temperature; tempVal.textContent = Number(editing.temperature).toFixed(1); }
      const maxEl = document.getElementById('new-agent-max');
      if (maxEl) maxEl.value = editing.maxTokens;
      const sysEl = document.getElementById('new-agent-system');
      if (sysEl) sysEl.value = editing.systemPrompt;
      if (welcome) welcome.value = editing.welcome;
      if (versionInput) versionInput.value = editing.version;
      selectChips('new-agent-tag-chips', editing.tags || []);
      selectChips('new-agent-kb-chips', editing.knowledge || []);
      selectChips('new-agent-tool-chips', editing.tools || []);
    }

    function syncChecks() {
      const kbCount = document.querySelectorAll('#new-agent-kb-chips .chip.is-active').length;
      const toolCount = document.querySelectorAll('#new-agent-tool-chips .chip.is-active').length;
      const kbEl = document.getElementById('preview-check-kb');
      const toolEl = document.getElementById('preview-check-tools');
      const verEl = document.getElementById('preview-check-version');
      if (kbEl) kbEl.textContent = kbCount + ' 个已挂载';
      if (toolEl) toolEl.textContent = toolCount + ' 个已挂载';
      if (verEl && versionInput) verEl.textContent = versionInput.value;
    }

    function syncPreview() {
      const n = document.getElementById('preview-agent-name');
      const d = document.getElementById('preview-agent-desc');
      const m = document.getElementById('preview-agent-model');
      const t = document.getElementById('preview-agent-type');
      const w = document.getElementById('preview-welcome');
      if (n) n.textContent = name.value.trim() || '未命名 Agent';
      if (d) d.textContent = desc.value.trim() || '填写描述，说明这个 Agent 的职责与适用场景。';
      if (m) m.textContent = model.value;
      if (t) t.textContent = type.options[type.selectedIndex].textContent.split(' · ')[0].trim();
      if (w) w.textContent = (welcome && welcome.value.trim()) || '你好，我是' + (name.value.trim() || '智能助手') + '，请问有什么可以帮你？';
      syncChecks();
    }
    [name, desc, type, model, welcome].forEach(function (el) { if (el) { el.addEventListener('input', syncPreview); el.addEventListener('change', syncPreview); } });
    syncPreview();

    document.querySelectorAll('[data-step-target]').forEach(function (el) {
      el.addEventListener('click', function () {
        const target = document.getElementById(el.dataset.stepTarget);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        document.querySelectorAll('.step').forEach(function (s) { s.classList.toggle('is-active', s === el.closest('.step')); });
      });
    });

    document.querySelectorAll('.chip-select .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        chip.classList.toggle('is-active');
        const on = chip.classList.contains('is-active');
        chip.innerHTML = icon(on ? 'check' : 'plus') + esc(chip.textContent.trim());
        syncChecks();
      });
    });

    function submit(mode) {
      if (!name.value.trim()) {
        UI.toast('请先填写 Agent 名称', 'warn');
        name.focus();
        return;
      }
      if (mode === 'publish') {
        if (editing) {
          UI.toast('正在发布「' + name.value.trim() + '」' + (versionInput ? versionInput.value : '') + '…', 'info');
          window.setTimeout(function () { window.location.href = 'agent-detail.html?id=' + editing.id; }, 650);
        } else {
          UI.toast('正在创建并发布 Agent「' + name.value.trim() + '」…', 'info');
          window.setTimeout(function () { window.location.href = 'agents.html'; }, 650);
        }
      } else {
        UI.toast(editing ? '已保存「' + name.value.trim() + '」的草稿（原型演示，不会写入真实数据）' : '草稿已保存（原型演示，不会写入真实数据）', 'success');
      }
    }
    const draft = document.getElementById('save-draft');
    const publish = document.getElementById('save-publish');
    if (draft) draft.addEventListener('click', function () { submit('draft'); });
    if (publish) publish.addEventListener('click', function () { submit('publish'); });
    refreshPerms();
  };

  /* ===================== 模型管理 ===================== */
  window.PageInits.models = function () {
    let rows = DB.models.slice();
    let page = 1;
    const pageSize = 8;
    const els = {
      search: document.getElementById('model-search'),
      provider: document.getElementById('model-provider'),
      status: document.getElementById('model-status'),
      table: document.getElementById('model-table'),
      pager: document.getElementById('model-pagination'),
      count: document.getElementById('model-count')
    };
    if (!els.table) return;

    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const provider = els.provider ? els.provider.value : '';
      const status = els.status ? els.status.value : '';
      return rows.filter(function (m) {
        if (provider && m.providerName !== provider) return false;
        if (status && m.status !== status) return false;
        if (q && (m.name + ' ' + m.modelId + ' ' + m.providerName + ' ' + m.capabilities.join(' ')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function priceText(m) {
      const symbol = m.currency === 'CNY' ? '¥' : '$';
      return '<span class="num">' + symbol + m.inputPrice.toFixed(2) + ' / ' + symbol + m.outputPrice.toFixed(2) + '</span>';
    }

    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 个模型';
      UI.table(els.table, {
        columns: [
          { label: '模型', render: function (m) {
            return '<div class="cell-entity"><span class="entity-icon">' + icon('cpu') + '</span><div class="entity-text"><div class="entity-name">' + esc(m.name) + (m.isDefault ? ' ' + UI.badge('默认', 'info') : '') + '</div><div class="entity-sub mono">' + esc(m.modelId) + '</div></div></div>';
          } },
          { label: '供应商', render: function (m) { return '<span class="nowrap">' + esc(m.providerName) + '</span>'; } },
          { label: '能力', render: function (m) { return '<div class="tags">' + m.capabilities.map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join('') + '</div>'; } },
          { label: '上下文', className: 'td-right', render: function (m) { return '<span class="num">' + esc(m.contextLength) + '</span>'; } },
          { label: '价格 / 千 Token', className: 'td-right', render: priceText },
          { label: '状态', render: function (m) { return UI.badge(m.statusLabel, UI.statusTone(m.status)); } },
          { label: '近 7 日调用', className: 'td-right', render: function (m) { return '<span class="num">' + UI.num(m.calls7d) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (m) {
            return '<div class="actions">' +
              '<button type="button" class="act" data-model-action="test" data-id="' + m.id + '">' + icon('zap') + '<span>测试</span></button>' +
              '<button type="button" class="act" data-model-action="edit" data-id="' + m.id + '" data-permission="model:update">' + icon('pencil') + '<span>编辑</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-model-action="delete" data-id="' + m.id + '" data-permission="model:delete" title="删除模型" aria-label="删除 ' + esc(m.name) + '">' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: slice,
        emptyTitle: '没有找到匹配的模型',
        emptyDesc: '调整关键词、供应商或状态筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    function testModel(m) {
      const m2 = UI.openModal({
        title: '连接测试 · ' + m.name,
        subtitle: '向 ' + m.providerName + ' 发送一次最小推理请求',
        size: 'md',
        body: '<div class="result-meta" data-test-meta><span class="console-ok">' + icon('check-circle') + '连接成功</span><span>HTTP 200</span><span>延迟 ' + m.latency + ' ms</span><span>2026-12-18 10:12:08</span></div>' +
          '<pre class="code-block" data-test-out>' + jsonHighlight({ id: 'chatcmpl-demo-8f2a', model: m.modelId, choices: [{ index: 0, message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 2, total_tokens: 14 } }) + '</pre>',
        footer: '<button type="button" class="btn btn--primary" data-modal-close>完成</button>'
      });
      const meta = m2.el.querySelector('[data-test-meta]');
      const out = m2.el.querySelector('[data-test-out]');
      meta.innerHTML = '<span class="console-ok">' + icon('loader') + '正在连接 ' + esc(m.providerName) + '…</span>';
      out.textContent = '正在发送测试请求…';
      window.setTimeout(function () {
        meta.innerHTML = '<span class="console-ok">' + icon('check-circle') + '连接成功</span><span>HTTP 200</span><span>延迟 ' + m.latency + ' ms</span><span>2026-12-18 10:12:08</span>';
        out.innerHTML = jsonHighlight({ id: 'chatcmpl-demo-8f2a', model: m.modelId, choices: [{ index: 0, message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 2, total_tokens: 14 } });
      }, 480);
    }

    els.table.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-model-action]');
      if (!btn) return;
      const m = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!m) return;
      const act = btn.dataset.modelAction;
      if (act === 'test') testModel(m);
      else if (act === 'edit') {
        const md = UI.openModal({
          title: '编辑模型 · ' + m.name,
          size: 'md',
          body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="edit-model-name">显示名称</label><input class="input" id="edit-model-name" value="' + esc(m.name) + '"></div>' +
            '<div><label class="label" for="edit-model-in">输入价格（每千 Token）</label><input class="input" id="edit-model-in" type="number" step="0.01" value="' + m.inputPrice + '"></div>' +
            '<div><label class="label" for="edit-model-out">输出价格（每千 Token）</label><input class="input" id="edit-model-out" type="number" step="0.01" value="' + m.outputPrice + '"></div>' +
            '<div class="form-row--full"><label class="checkbox"><input type="checkbox" ' + (m.isDefault ? 'checked' : '') + '><span>设为平台默认模型</span></label></div></div>',
          footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-model>保存修改</button>'
        });
        md.el.querySelector('[data-save-model]').addEventListener('click', function () {
          m.name = md.el.querySelector('#edit-model-name').value.trim() || m.name;
          m.inputPrice = Number(md.el.querySelector('#edit-model-in').value) || m.inputPrice;
          m.outputPrice = Number(md.el.querySelector('#edit-model-out').value) || m.outputPrice;
          UI.closeModal();
          UI.toast('已保存模型「' + m.name + '」的修改', 'success');
          render();
        });
      } else if (act === 'delete') {
        UI.confirm({
          title: '删除模型「' + m.name + '」？',
          message: '删除后，绑定该模型的 Agent 将无法继续调用，需要重新选择模型。',
          detail: '供应商：' + m.providerName + ' · 模型标识：' + m.modelId,
          confirmText: '确认删除',
          onConfirm: function () {
            rows = rows.filter(function (x) { return x.id !== m.id; });
            UI.toast('已删除模型「' + m.name + '」', 'success');
            render();
          }
        });
      }
    });

    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (els.provider) els.provider.addEventListener('change', function () { page = 1; render(); });
    if (els.status) els.status.addEventListener('change', function () { page = 1; render(); });

    const addBtn = document.getElementById('add-model-btn');
    if (addBtn) addBtn.addEventListener('click', function () {
      const md = UI.openModal({
        title: '添加模型', subtitle: '接入一个可用的大语言模型，供 Agent 绑定使用',
        size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="add-model-name">显示名称</label><input class="input" id="add-model-name" placeholder="例如：Qwen2.5-Max"></div>' +
          '<div><label class="label" for="add-model-id">模型标识符</label><input class="input" id="add-model-id" placeholder="例如：qwen2.5-max"></div>' +
          '<div><label class="label" for="add-model-provider">所属供应商</label><div class="select-wrap select-wrap--block"><select class="select" id="add-model-provider">' + DB.providers.map(function (p) { return '<option>' + esc(p.name) + '</option>'; }).join('') + '</select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="add-model-ctx">上下文长度</label><input class="input" id="add-model-ctx" placeholder="例如：128K"></div>' +
          '<div class="form-row--full"><label class="label" for="add-model-desc">说明</label><textarea class="textarea" id="add-model-desc" rows="2" placeholder="简要描述模型特点与适用场景"></textarea></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-add-model-ok>添加模型</button>'
      });
      md.el.querySelector('[data-add-model-ok]').addEventListener('click', function () {
        const nm = md.el.querySelector('#add-model-name').value.trim();
        if (!nm) { UI.toast('请填写模型显示名称', 'warn'); return; }
        UI.closeModal();
        UI.toast('已添加模型「' + nm + '」（原型演示，未写入数据库）', 'success');
      });
    });

    render();
  };

  /* ===================== 模型供应商 ===================== */
  window.PageInits.providers = function () {
    let rows = DB.providers.slice();
    const grid = document.getElementById('provider-grid');
    const search = document.getElementById('provider-search');
    const statusSel = document.getElementById('provider-status');
    const count = document.getElementById('provider-count');
    if (!grid) return;

    function modelCount(providerId) {
      return DB.models.filter(function (m) { return m.providerId === providerId; }).length;
    }

    function render() {
      const q = (search && search.value || '').trim().toLowerCase();
      const st = statusSel ? statusSel.value : '';
      const list = rows.filter(function (p) {
        if (st && p.status !== st) return false;
        if (q && (p.name + ' ' + p.desc + ' ' + p.endpoint + ' ' + p.typeLabel).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      if (count) count.textContent = '共 ' + list.length + ' 个供应商';
      grid.innerHTML = list.map(function (p) {
        const cnt = modelCount(p.id);
        return '<article class="panel provider-card" data-provider-id="' + p.id + '">' +
          '<div class="provider-head"><span class="provider-mark">' + esc(p.name.slice(0, 1)) + '</span>' +
            '<div class="provider-title"><strong>' + esc(p.name) + '</strong><span>' + esc(p.typeLabel) + '</span></div>' +
            UI.badge(p.statusLabel, UI.statusTone(p.status)) + '</div>' +
          '<p class="provider-desc">' + esc(p.desc) + '</p>' +
          '<div class="provider-endpoint">' + icon('link') + '<span>' + esc(p.endpoint) + '</span></div>' +
          '<div class="provider-foot"><div class="provider-metric"><b>' + cnt + '</b> 个模型 · ' + (p.latency ? '<b>' + p.latency + '</b> ms' : '等待连通性验证') + '</div>' +
            '<div class="provider-actions">' +
              '<button type="button" class="act" data-provider-action="test" data-id="' + p.id + '" data-permission="provider:test" title="测试连接">' + icon('zap') + '<span>测试</span></button>' +
              '<button type="button" class="act act--icon" data-provider-action="edit" data-id="' + p.id + '" data-permission="provider:update" title="编辑供应商" aria-label="编辑 ' + esc(p.name) + '">' + icon('pencil') + '</button>' +
              '<button type="button" class="act act--icon act--danger" data-provider-action="delete" data-id="' + p.id + '" data-permission="provider:delete" title="删除供应商" aria-label="删除 ' + esc(p.name) + '">' + icon('trash') + '</button>' +
            '</div></div></article>';
      }).join('') || '<div class="panel span-all"><div class="empty"><span class="empty-icon">' + icon('server') + '</span><strong>没有找到匹配的供应商</strong><span>调整关键词或状态筛选后重试</span></div></div>';
      refreshPerms();
    }

    function testProvider(p) {
      const ok = p.status !== 'pending';
      const m = UI.openModal({
        title: '连接测试 · ' + p.name,
        subtitle: p.endpoint,
        size: 'md',
        body: ok
          ? '<div class="result-meta"><span class="console-ok">' + icon('check-circle') + '连接成功</span><span>HTTP 200</span><span>延迟 ' + p.latency + ' ms</span></div><pre class="code-block">' + jsonHighlight({ ok: true, provider: p.name, endpoint: p.endpoint, latency_ms: p.latency, checked_at: '2026-12-18 10:16:20' }) + '</pre>'
          : '<div class="callout callout--warn">' + icon('alert-triangle') + '<div><strong>连接超时</strong><br>无法访问 ' + esc(p.endpoint) + '。请确认内网 Ollama 服务已启动，或检查端点地址与防火墙策略。</div></div>',
        footer: '<button type="button" class="btn btn--primary" data-modal-close>完成</button>'
      });
      if (ok) {
        p.status = 'connected'; p.statusLabel = '已连接'; p.lastCheck = '2026-12-18 10:16';
        UI.toast('「' + p.name + '」连接测试通过', 'success');
        render();
      } else {
        UI.toast('「' + p.name + '」连接超时，请检查服务状态', 'warn');
      }
    }

    grid.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-provider-action]');
      if (!btn) return;
      const p = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!p) return;
      const act = btn.dataset.providerAction;
      if (act === 'test') testProvider(p);
      else if (act === 'edit') {
        const md = UI.openModal({
          title: '编辑供应商 · ' + p.name, size: 'md',
          body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="edit-prov-name">供应商名称</label><input class="input" id="edit-prov-name" value="' + esc(p.name) + '"></div>' +
            '<div class="form-row--full"><label class="label" for="edit-prov-endpoint">API 端点</label><input class="input mono" id="edit-prov-endpoint" value="' + esc(p.endpoint) + '"></div>' +
            '<div class="form-row--full"><label class="label" for="edit-prov-desc">描述</label><textarea class="textarea" id="edit-prov-desc" rows="2">' + esc(p.desc) + '</textarea></div></div>',
          footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-provider>保存修改</button>'
        });
        md.el.querySelector('[data-save-provider]').addEventListener('click', function () {
          p.name = md.el.querySelector('#edit-prov-name').value.trim() || p.name;
          p.endpoint = md.el.querySelector('#edit-prov-endpoint').value.trim() || p.endpoint;
          p.desc = md.el.querySelector('#edit-prov-desc').value.trim() || p.desc;
          UI.closeModal(); UI.toast('已保存供应商「' + p.name + '」', 'success'); render();
        });
      } else if (act === 'delete') {
        UI.confirm({
          title: '删除供应商「' + p.name + '」？',
          message: '删除后，该供应商下的模型将一并移除（级联删除），请先确认没有 Agent 正在使用。',
          detail: '当前关联 ' + modelCount(p.id) + ' 个模型',
          confirmText: '确认删除',
          onConfirm: function () {
            rows = rows.filter(function (x) { return x.id !== p.id; });
            UI.toast('已删除供应商「' + p.name + '」', 'success'); render();
          }
        });
      }
    });

    if (search) search.addEventListener('input', UI.debounce(render, 180));
    if (statusSel) statusSel.addEventListener('change', render);

    const addBtn = document.getElementById('add-provider-btn');
    if (addBtn) addBtn.addEventListener('click', function () {
      const md = UI.openModal({
        title: '新增供应商', subtitle: '接入 OpenAI 兼容、Anthropic、阿里云百炼或自定义端点',
        size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="add-prov-name">供应商名称</label><input class="input" id="add-prov-name" placeholder="例如：火山方舟"></div>' +
          '<div><label class="label" for="add-prov-type">接口类型</label><div class="select-wrap select-wrap--block"><select class="select" id="add-prov-type"><option>OpenAI 兼容</option><option>Anthropic</option><option>阿里云百炼</option><option>自定义端点</option><option>本地部署</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div class="form-row--full"><label class="label" for="add-prov-endpoint">API 端点</label><input class="input mono" id="add-prov-endpoint" placeholder="https://api.example.com/v1"></div>' +
          '<div class="form-row--full"><label class="label" for="add-prov-key">API 密钥</label><input class="input" id="add-prov-key" type="password" placeholder="仅用于服务端调用，保存后脱敏展示"></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-add-provider-ok>保存并测试</button>'
      });
      md.el.querySelector('[data-add-provider-ok]').addEventListener('click', function () {
        const nm = md.el.querySelector('#add-prov-name').value.trim();
        if (!nm) { UI.toast('请填写供应商名称', 'warn'); return; }
        UI.closeModal(); UI.toast('已新增供应商「' + nm + '」并加入连接验证队列', 'success');
      });
    });

    render();
  };

  /* ===================== Prompt 管理 ===================== */
  window.PageInits.prompts = function () {
    let rows = DB.prompts.slice();
    let page = 1;
    const pageSize = 6;
    let category = '全部';
    const grid = document.getElementById('prompt-grid');
    const pager = document.getElementById('prompt-pagination');
    const search = document.getElementById('prompt-search');
    const statusSel = document.getElementById('prompt-status');
    const catTabs = document.getElementById('prompt-category-tabs');
    const count = document.getElementById('prompt-count');
    if (!grid) return;

    const cats = ['全部', '客服', '研发', '营销', '分析', '法务', '运营', '人力', '内部', '运维', '产品'];
    function renderCats() {
      if (!catTabs) return;
      catTabs.innerHTML = cats.map(function (c) {
        const n = c === '全部' ? rows.length : rows.filter(function (p) { return p.category === c; }).length;
        return '<button type="button" class="chip' + (category === c ? ' is-active' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '<span class="chip-count">' + n + '</span></button>';
      }).join('');
    }

    function filtered() {
      const q = (search && search.value || '').trim().toLowerCase();
      const st = statusSel ? statusSel.value : '';
      return rows.filter(function (p) {
        if (category !== '全部' && p.category !== category) return false;
        if (st && p.status !== st) return false;
        if (q && (p.name + ' ' + p.desc + ' ' + p.tags.join(' ') + ' ' + p.content).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function render() {
      renderCats();
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      if (count) count.textContent = '共 ' + list.length + ' 个 Prompt';
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      grid.innerHTML = slice.map(function (p) {
        const snippet = p.content.replace(/\n+/g, ' ').slice(0, 92) + '…';
        return '<article class="panel prompt-card">' +
          '<div class="prompt-card-head"><div class="prompt-card-title">' + icon('book-open') + '<a href="prompt-editor.html?id=' + p.id + '">' + esc(p.name) + '</a></div>' + UI.badge(p.statusLabel, p.status === 'published' ? 'success' : 'neutral') + '</div>' +
          '<p class="prompt-desc">' + esc(p.desc) + '</p>' +
          '<div class="prompt-snippet">' + esc(snippet) + '</div>' +
          '<div class="meta-row"><span class="code-chip">' + esc(p.version) + '</span><span class="tag">' + esc(p.category) + '</span>' + p.variables.slice(0, 3).map(function (v) { return '<span class="code-chip">' + esc(v.name) + '</span>'; }).join('') + '</div>' +
          '<div class="prompt-foot"><span class="prompt-usage">' + icon('activity') + '近 7 日使用 ' + UI.num(p.usage) + ' 次 · ' + esc(p.updatedBy) + '</span>' +
            '<div class="actions">' +
              '<a class="act" href="prompt-editor.html?id=' + p.id + '" data-permission="prompt:update">' + icon('pencil') + '<span>编辑</span></a>' +
              '<button type="button" class="act act--icon" data-prompt-action="versions" data-id="' + p.id + '" title="版本记录" aria-label="版本记录">' + icon('history') + '</button>' +
              '<button type="button" class="act act--icon' + (p.status === 'draft' ? ' act--primary' : '') + '" data-prompt-action="publish" data-id="' + p.id + '" data-permission="prompt:publish" title="' + (p.status === 'draft' ? '发布 Prompt' : '发布新版本') + '" aria-label="发布">' + icon('rocket') + '</button>' +
              '<button type="button" class="act act--icon act--danger" data-prompt-action="delete" data-id="' + p.id + '" data-permission="prompt:delete" title="删除 Prompt" aria-label="删除 ' + esc(p.name) + '">' + icon('trash') + '</button>' +
            '</div></div></article>';
      }).join('') || '<div class="panel span-all"><div class="empty"><span class="empty-icon">' + icon('book-open') + '</span><strong>没有找到匹配的 Prompt</strong><span>尝试切换分类或清除关键词</span></div></div>';
      UI.pagination(pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    function openVersions(p) {
      const vers = [
        { v: p.version, note: p.status === 'published' ? '当前线上版本：优化指令结构与边界说明' : '草稿版本：调整变量与约束条件', by: p.updatedBy, at: p.updatedAt, current: true },
        { v: 'v' + (parseFloat(p.version.replace('v', '')) - 0.1).toFixed(1), note: '补充输出格式要求，减少冗余解释', by: '林知夏', at: '2026-12-08 15:20', current: false },
        { v: 'v' + Math.max(0.1, parseFloat(p.version.replace('v', '')) - 0.2).toFixed(1), note: '首次发布，建立基础模板', by: '陈砚', at: '2026-11-28 10:12', current: false }
      ];
      UI.openModal({
        title: '版本记录 · ' + p.name, subtitle: '共 ' + vers.length + ' 个版本，回滚后新调用立即生效', size: 'md',
        body: '<div class="version-list">' + vers.map(function (v) {
          return '<div class="version-item' + (v.current ? ' is-current' : '') + '"><span class="version-dot"></span><div class="version-main"><div class="version-head"><strong>' + esc(v.v) + '</strong>' + (v.current ? UI.badge('当前版本', 'info') : '') + '<span class="version-meta version-meta--end">' + esc(v.by) + ' · ' + esc(v.at) + '</span></div><div class="version-note">' + esc(v.note) + '</div>' +
            (v.current ? '' : '<button type="button" class="act act--primary act--flush" data-rollback-prompt="' + esc(v.v) + '" data-permission="prompt:publish">' + icon('rotate') + '回滚到此版本</button>') + '</div></div>';
        }).join('') + '</div>',
        footer: '<button type="button" class="btn btn--primary" data-modal-close>关闭</button>'
      });
      refreshPerms();
      document.querySelectorAll('[data-rollback-prompt]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!UI.can('prompt:publish')) return;
          if (btn.dataset.rollbackPrompt === p.version) return;
          UI.confirm({ title: '回滚到 ' + btn.dataset.rollbackPrompt + '？', message: '回滚后，新调用将使用该版本内容，当前版本保留在历史记录中。', confirmText: '确认回滚', confirmClass: 'btn--primary', icon: 'rotate', onConfirm: function () { UI.toast('已回滚「' + p.name + '」到 ' + btn.dataset.rollbackPrompt, 'success'); } });
        });
      });
    }

    grid.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-prompt-action]');
      if (!btn) return;
      const p = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!p) return;
      const act = btn.dataset.promptAction;
      if (act === 'versions') openVersions(p);
      else if (act === 'publish') {
        if (p.status === 'draft') {
          p.status = 'published'; p.statusLabel = '已发布'; p.version = 'v0.5'; p.updatedAt = '2026-12-18 10:20'; p.updatedBy = '管理员';
          UI.toast('已发布「' + p.name + '」' + p.version, 'success'); render();
        } else {
          UI.confirm({ title: '发布「' + p.name + '」新版本？', message: '将基于当前内容生成一个新版本快照，发布后新调用立即生效。', confirmText: '确认发布', confirmClass: 'btn--primary', icon: 'rocket', onConfirm: function () { UI.toast('已发布「' + p.name + '」新版本', 'success'); } });
        }
      } else if (act === 'delete') {
        UI.confirm({ title: '删除 Prompt「' + p.name + '」？', message: '删除后，绑定该 Prompt 的 Agent 需要重新选择模板，历史版本将一并移除。', detail: '当前版本 ' + p.version + ' · 近 7 日使用 ' + UI.num(p.usage) + ' 次', confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== p.id; }); DB.prompts = DB.prompts.filter(function (x) { return x.id !== p.id; }); UI.toast('已删除「' + p.name + '」', 'success'); render(); } });
      }
    });
    if (catTabs) catTabs.addEventListener('click', function (e) {
      const chip = e.target.closest('[data-cat]');
      if (!chip) return;
      category = chip.dataset.cat; page = 1; render();
    });
    if (search) search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (statusSel) statusSel.addEventListener('change', function () { page = 1; render(); });

    const createBtn = document.getElementById('create-prompt-btn');
    if (createBtn) createBtn.setAttribute('href', 'prompt-editor.html');
    render();
  };

  /* ===================== Prompt 编辑 / 新建 ===================== */
  window.PageInits['prompt-editor'] = function () {
    const idParam = UI.param('id', '');
    const isNew = !idParam;
    const p = isNew ? {
      id: 0, name: '', desc: '', category: '客服', tags: [], version: 'v0.1', status: 'draft', statusLabel: '草稿', usage: 0, updatedBy: '管理员', updatedAt: '2026-12-18 10:24',
      content: '你是一位专业、耐心的智能客服助手。\n\n请遵循以下原则：\n1. 优先依据知识库回答，不编造事实；\n2. 回答简洁、礼貌，先给结论再补充说明；\n3. 无法确认时建议转人工客服。\n\n知识库上下文：\n{{knowledge_context}}\n\n用户问题：{{user_question}}',
      variables: [{ name: 'knowledge_context', type: 'text', desc: '检索到的知识库片段', required: true }, { name: 'user_question', type: 'string', desc: '用户提出的问题', required: true }]
    } : (DB.prompts.find(function (x) { return x.id === Number(idParam); }) || DB.prompts[0]);
    if (!p) return;
    if (isNew) { p.name = ''; p.desc = ''; }

    // 新建与编辑对应不同路由权限（PRD 7.10.2：/prompts/create 需 prompt:create，/prompts/:id/edit 需 prompt:update）
    document.body.dataset.pagePermission = isNew ? 'prompt:create' : 'prompt:update';
    document.title = '辰光 Agent · ' + (isNew ? '新建 Prompt' : '编辑 Prompt');
    refreshPerms();

    const els = {
      name: document.getElementById('prompt-name'),
      desc: document.getElementById('prompt-desc'),
      category: document.getElementById('prompt-category'),
      tags: document.getElementById('prompt-tags'),
      content: document.getElementById('prompt-content'),
      metaBar: document.getElementById('prompt-meta-bar'),
      variables: document.getElementById('prompt-variables'),
      preview: document.getElementById('prompt-preview'),
      versions: document.getElementById('prompt-versions'),
      statusBadge: document.getElementById('prompt-status-badge')
    };
    if (!els.content) return;
    els.name.value = p.name;
    els.desc.value = p.desc;
    els.category.value = p.category;
    els.tags.value = (p.tags || []).join(', ');
    els.content.value = p.content;
    if (document.getElementById('editor-title')) document.getElementById('editor-title').textContent = isNew ? '新建 Prompt' : '编辑 Prompt';
    if (document.getElementById('editor-crumb')) document.getElementById('editor-crumb').textContent = isNew ? '新建 Prompt' : p.name;

    function metaBar() {
      if (!els.metaBar) return;
      els.metaBar.innerHTML = '<span>' + icon('book-open') + ' ' + (isNew ? '草稿' : UI.esc(p.name)) + '</span><span class="sep"></span><span class="code-chip">' + esc(p.version) + '</span>' +
        (isNew ? UI.badge('草稿', 'neutral') : UI.badge(p.statusLabel, p.status === 'published' ? 'success' : 'neutral')) +
        '<span class="sep"></span><span>' + esc(p.updatedBy) + ' · 最近保存 ' + esc(p.updatedAt) + '</span>' +
        '<span class="spacer"></span><span>' + icon('clock') + ' 约 ' + Math.max(1, Math.ceil(els.content.value.length / 2.2)) + ' tokens</span>';
    }

    const sampleValues = {
      knowledge_context: '[3 条知识库片段 · 产品帮助中心]', order_context: '[订单 CG202612180042 · 运输中]', user_question: '企业版套餐如何申请退换货？',
      language: 'Python', code: 'async def get_user(...): ...', text: '这款产品能帮团队把 AI 应用快速落地。', max_length: '120',
      period: '2026-12-12 至 2026-12-18', data_summary: '[7 日调用量 718,580 · 成功率 97.4%]', ticket_content: '客户反馈订单物流三天未更新',
      contract_text: '第三条 付款周期为验收后 90 日……', transcript: '[会议转写 42 分钟 · 12 条发言]', schema: 'agents(id, name, status, calls_7d)', question: '近 7 天调用量最高的 Agent 是哪个？',
      jd: '高级前端工程师', resume: '5 年 React 经验……', campaign_info: '企业版年终活动', work_items: '完成 RBAC 授权；上线新客服助手',
      alert_context: '[告警：模型调用失败率 6.8% · DeepSeek Coder 限流]', metrics: '失败率 6.8% · P95 延迟 9.2s · 近 1 小时调用 4,261 次', requirement: '支持批量导入用户并自动分配角色'
    };

    function renderVariables() {
      const vars = parseVars(els.content.value);
      els.variables.innerHTML = vars.length ? vars.map(function (v) {
        const meta = p.variables.find(function (x) { return x.name === v; }) || { type: 'string', desc: '在模板中自动识别' };
        return '<div class="variable-row"><span class="var-name">{{' + esc(v) + '}}</span><span class="tag">' + esc(meta.type) + '</span><span class="var-desc">' + esc(meta.desc) + '</span></div>';
      }).join('') : '<span class="hint">当前模板未使用 {{变量}}，在正文中输入双花括号即可自动识别。</span>';
    }
    function parseVars(text) {
      const out = [];
      text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, function (_, name) { if (out.indexOf(name) === -1) out.push(name); return _; });
      return out;
    }

    function renderPreview() {
      let html = esc(els.content.value || '在左侧输入 Prompt 内容，此处显示即时预览。');
      parseVars(els.content.value).forEach(function (v) {
        const val = sampleValues[v] || '{{' + v + '}}';
        const token = '\\{\\{\\s*' + v + '\\s*\\}\\}';
        html = html.replace(new RegExp(token, 'g'), '<span class="preview-var preview-var--filled" title="' + esc(v + ' 示例值') + '">' + esc(val) + '</span>');
      });
      els.preview.innerHTML = '<div class="preview-prompt">' + html + '</div>';
    }

    function renderVersions() {
      if (!els.versions) return;
      const base = parseFloat(String(p.version).replace('v', '')) || 0.1;
      const list = isNew ? [{ v: 'v0.1', note: '尚未保存，保存后生成首个版本', by: '管理员', at: '刚刚', current: true }] : [
        { v: p.version, note: '当前版本：优化指令结构与边界约束', by: p.updatedBy, at: p.updatedAt, current: true },
        { v: 'v' + Math.max(0.1, base - 0.1).toFixed(1), note: '补充输出格式与变量说明', by: '林知夏', at: '2026-12-09 14:20', current: false },
        { v: 'v' + Math.max(0.1, base - 0.2).toFixed(1), note: '首次发布，建立基础模板', by: '陈砚', at: '2026-11-28 10:12', current: false }
      ];
      els.versions.innerHTML = list.map(function (v) {
        return '<div class="version-item' + (v.current ? ' is-current' : '') + '"><span class="version-dot"></span><div class="version-main"><div class="version-head"><strong>' + esc(v.v) + '</strong>' + (v.current ? UI.badge('当前', 'info') : '') + '<span class="version-meta version-meta--end">' + esc(v.at) + '</span></div><div class="version-note">' + esc(v.note) + '</div><div class="version-meta">' + esc(v.by) + '</div></div></div>';
      }).join('');
      refreshPerms();
    }

    function refresh() { metaBar(); renderVariables(); renderPreview(); }
    [els.name, els.desc, els.category, els.tags].forEach(function (el) { if (el) el.addEventListener('input', metaBar); });
    if (els.content) els.content.addEventListener('input', refresh);
    refresh();
    renderVersions();

    function save(mode) {
      if (!els.name.value.trim()) { UI.toast('请填写 Prompt 名称', 'warn'); els.name.focus(); return; }
      if (!els.content.value.trim()) { UI.toast('请填写 Prompt 正文', 'warn'); els.content.focus(); return; }
      if (mode === 'draft') {
        UI.toast('已保存 Prompt 草稿（原型演示）', 'success');
      } else {
        UI.toast('已发布「' + els.name.value.trim() + '」新版本（原型演示）', 'success');
      }
    }
    const saveDraft = document.getElementById('prompt-save-draft');
    const publish = document.getElementById('prompt-publish');
    if (saveDraft) saveDraft.addEventListener('click', function () { save('draft'); });
    if (publish) publish.addEventListener('click', function () { save('publish'); });
  };

  /* ===================== 知识库列表 ===================== */
  window.PageInits.knowledge = function () {
    let rows = DB.knowledgeBases.slice();
    const grid = document.getElementById('kb-grid');
    const search = document.getElementById('kb-search');
    const statusSel = document.getElementById('kb-status');
    const count = document.getElementById('kb-count');
    if (!grid) return;

    function health(kb) {
      if (kb.status === 'ready') return 100;
      if (kb.status === 'indexing') return 64;
      if (kb.status === 'error') return 32;
      return 0;
    }
    function render() {
      const q = (search && search.value || '').trim().toLowerCase();
      const st = statusSel ? statusSel.value : '';
      const list = rows.filter(function (kb) {
        if (st && kb.status !== st) return false;
        if (q && (kb.name + ' ' + kb.desc + ' ' + kb.embedding + ' ' + kb.strategy).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      if (count) count.textContent = '共 ' + list.length + ' 个知识库';
      grid.innerHTML = list.map(function (kb) {
        const pct = health(kb);
        const tone = kb.status === 'ready' ? '' : (kb.status === 'indexing' ? '' : ' meter--amber');
        const healthLabel = kb.status === 'ready' ? '索引健康度' : (kb.status === 'indexing' ? '索引进行中' : (kb.status === 'empty' ? '等待上传文档' : '索引异常'));
        return '<article class="panel kb-card">' +
          '<div class="kb-head"><span class="kb-icon">' + icon('database') + '</span>' + UI.badge(kb.statusLabel, UI.statusTone(kb.status)) + '</div>' +
          '<div><div class="kb-title"><a href="knowledge-detail.html?id=' + kb.id + '">' + esc(kb.name) + '</a></div></div>' +
          '<p class="kb-desc">' + esc(kb.desc) + '</p>' +
          '<div class="kb-stats"><div class="kb-stat"><span>文档</span><strong>' + kb.documents + '</strong></div><div class="kb-stat"><span>分段</span><strong>' + UI.num(kb.segments) + '</strong></div><div class="kb-stat"><span>存储</span><strong>' + esc(kb.size) + '</strong></div></div>' +
          '<div class="kb-progress"><div class="kb-progress-label"><span>' + healthLabel + '</span><span>' + pct + '%</span></div><progress class="meter' + tone + '" value="' + pct + '" max="100"></progress></div>' +
          '<div class="kb-foot"><span class="kb-embed">' + esc(kb.embedding) + ' · ' + esc(kb.strategy) + '</span>' +
            '<div class="kb-actions">' +
              '<a class="act" href="knowledge-detail.html?id=' + kb.id + '" title="查看详情">' + icon('eye') + '</a>' +
              '<a class="act" href="knowledge-detail.html?id=' + kb.id + '&tab=test" data-permission="knowledge:test" title="检索测试">' + icon('activity') + '</a>' +
              '<button type="button" class="act" data-kb-action="edit" data-id="' + kb.id + '" data-permission="knowledge:update" title="编辑配置">' + icon('pencil') + '</button>' +
              '<button type="button" class="act act--danger" data-kb-action="delete" data-id="' + kb.id + '" data-permission="knowledge:delete" title="删除知识库">' + icon('trash') + '</button>' +
            '</div></div></article>';
      }).join('') || '<div class="panel span-all"><div class="empty"><span class="empty-icon">' + icon('database') + '</span><strong>没有找到匹配的知识库</strong><span>调整关键词或状态筛选后重试</span></div></div>';
      refreshPerms();
    }

    grid.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-kb-action]');
      if (!btn) return;
      const kb = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!kb) return;
      if (btn.dataset.kbAction === 'edit') {
        UI.toast('已打开「' + kb.name + '」编辑（原型演示）', 'info');
      } else if (btn.dataset.kbAction === 'delete') {
        UI.confirm({ title: '删除知识库「' + kb.name + '」？', message: '删除后，其中 ' + kb.documents + ' 篇文档与 ' + UI.num(kb.segments) + ' 个分段将一并移除，绑定它的 Agent 将无法检索该知识库。', confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== kb.id; }); UI.toast('已删除知识库「' + kb.name + '」', 'success'); render(); } });
      }
    });
    if (search) search.addEventListener('input', UI.debounce(render, 180));
    if (statusSel) statusSel.addEventListener('change', render);

    const createBtn = document.getElementById('create-kb-btn');
    if (createBtn) createBtn.addEventListener('click', function () {
      const md = UI.openModal({
        title: '新建知识库', subtitle: '配置 Embedding 模型、分段策略与检索策略',
        size: 'md',
        body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="new-kb-name">知识库名称</label><input class="input" id="new-kb-name" placeholder="例如：产品帮助中心"></div>' +
          '<div class="form-row--full"><label class="label" for="new-kb-desc">描述</label><textarea class="textarea" id="new-kb-desc" rows="2" placeholder="说明知识库的内容范围与使用场景"></textarea></div>' +
          '<div><label class="label" for="new-kb-embed">Embedding 模型</label><div class="select-wrap select-wrap--block"><select class="select" id="new-kb-embed"><option>bge-m3</option><option>text-embedding-3-large</option><option>text-embedding-ada-002</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="new-kb-strategy">检索策略</label><div class="select-wrap select-wrap--block"><select class="select" id="new-kb-strategy"><option>混合检索</option><option>向量检索</option><option>全文检索</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-create-kb-ok>创建知识库</button>'
      });
      md.el.querySelector('[data-create-kb-ok]').addEventListener('click', function () {
        const nm = md.el.querySelector('#new-kb-name').value.trim();
        if (!nm) { UI.toast('请填写知识库名称', 'warn'); return; }
        UI.closeModal(); UI.toast('已创建知识库「' + nm + '」，可开始上传文档', 'success');
      });
    });
    render();
  };

  /* ===================== 知识库详情 ===================== */
  window.PageInits['knowledge-detail'] = function () {
    const kbId = Number(UI.param('id', '1'));
    const kb = DB.knowledgeBases.find(function (x) { return x.id === kbId; }) || DB.knowledgeBases[0];
    if (!kb) return;
    document.title = '辰光 Agent · ' + kb.name;
    const crumbEl = document.querySelector('.crumbs .crumb-current');
    if (crumbEl) crumbEl.textContent = kb.name;

    const KB_DOC_NAMES = {
      2: ['退换货政策说明.pdf', '物流异常处理指引.md', '售后工单处理规范.pdf', '保修与维修服务条款.docx', '补发与赔付标准.md', '客服话术示例.md', '订单取消规则.pdf', '发票与退款说明.docx', '海外售后政策.pdf', '会员权益说明.md', '售后 FAQ 汇总.pdf', '客户投诉处理流程.docx'],
      3: ['员工手册 2026.pdf', '考勤与休假制度.docx', '差旅报销管理办法.pdf', '信息安全管理制度.pdf', '采购审批流程.md', '绩效考核办法.docx', '培训与晋升制度.pdf', '办公设备领用规范.md'],
      4: ['系统架构设计文档.pdf', 'API 接入规范.md', '前端开发规范.docx', '后端服务开发规范.pdf', '数据库设计规范.md', '发布与回滚流程.pdf', '故障排查手册.md', '权限模型设计说明.pdf', '部署运维手册.docx', '监控告警配置指南.md', '代码审查清单.md', '测试用例规范.pdf'],
      5: ['标准采购合同模板.docx', '技术服务协议模板.pdf', '保密协议 NDA 模板.docx', '劳动合同模板.pdf', '软件授权协议模板.docx', '供应商合作协议.pdf'],
      6: ['2026 企业 AI 应用趋势报告.pdf', '智能体平台市场分析.pdf', '客服自动化行业白皮书.pdf', '大模型成本优化研究.pdf', '知识管理实践报告.pdf', '金融行业 AI 合规指引.pdf'],
      7: ['售前咨询话术.md', '退换货沟通话术.md', '投诉安抚话术.md', '电话回访话术.docx', '会员续费提醒话术.md', '新品推荐话术.md', '海外客户沟通话术.md', '升级挽留话术.md']
    };
    const KB_TOPICS = {
      2: ['签收后 7 天内且服务尚未激活的企业版套餐支持无理由退换，需保证订单与发票信息完整。', '物流轨迹超过 72 小时未更新时，可凭订单号发起物流核查工单，由售后组在 1 个工作日内反馈。', '退款审核通常在 1 个工作日内完成，审核通过后按原支付路径退回。', '因商品或服务问题产生的补发，需先在工单中登记问题凭证，再触发补发流程。', '客户投诉应先共情安抚，确认诉求后给出明确处理时限，并在工单中记录回访结果。', '海外订单的退换货需同时遵循当地消费者保护法规与平台售后政策。'],
      3: ['员工入职满一年可享受 5 天带薪年假，年假按司龄逐年递增，需提前 3 个工作日在系统提交申请。', '差旅报销需在行程结束后 15 个工作日内提交，并附上合规发票与审批单。', '对外发送客户数据前必须完成信息安全审批，敏感字段需脱敏处理。', '采购金额超过 5000 元需经部门负责人与财务双重审批，单一来源采购需补充说明。', '绩效考核每季度进行一次，结果由直属上级与 HRBP 共同校准后生效。'],
      4: ['后端服务统一使用 FastAPI 异步框架与 SQLAlchemy 2.0 管理数据库连接，接口挂载在 /api/v1 前缀下。', '所有业务接口必须通过 JWT 鉴权，并在依赖注入中声明所需权限码。', '数据库变更需通过 Alembic 生成迁移脚本，禁止在生产环境手工改表。', '发布前必须通过测试与代码审查，并准备可执行的回滚方案与版本说明。', '日志中不得输出密码、Token、密钥等敏感信息，异常需统一走 BizException。', '接口返回分页统一使用 PageResult 结构，包含 items、total、page、page_size 字段。'],
      5: ['标准采购合同的付款周期为验收合格后 90 日内，逾期付款需按日万分之五承担违约金。', '保密协议有效期自签署之日起持续五年，涉及核心技术的保密义务不受合同终止影响。', '违约责任按合同总额的 5% 计算，因不可抗力导致的延迟履行需提供书面证明。', '软件授权协议需明确授权范围、并发数量与二次开发限制，禁止未经许可的转授权。'],
      6: ['2026 年企业级 AI 应用正从单点试点走向规模化运营，智能体平台成为落地核心载体。', '智能客服与知识库问答是落地最快的两类场景，平均可将人工响应时间降低 60% 以上。', '随着推理成本下降，企业更关注多模型路由、权限治理与可观测性能力。', '模型调用成本同比下降约 38%，但高质量数据与检索效果仍是决定应用上限的关键。', '行业研报显示，超过 70% 的企业将 RBAC 权限体系列为智能体平台选型的必选项。'],
      7: ['您好，非常理解您的心情，我先帮您确认一下订单情况，请稍等。', '企业版套餐签收 7 天内且未激活可申请退换，我来协助您核对订单状态与发票信息。', '针对投诉建议先共情安抚，再给出明确的处理时限，避免使用推诿或绝对化表述。', '回访时先确认问题是否已解决，再记录客户满意度并同步到工单系统。', '续费提醒应提前 7 天发送，突出权益到期时间与续费优惠，不做夸大承诺。']
    };

    function extToType(name) {
      const e = String(name.split('.').pop() || 'md').toLowerCase();
      return e === 'markdown' ? 'md' : e;
    }
    function buildDocs() {
      if (kb.id === 1) return DB.kbDocuments.filter(function (d) { return d.kbId === 1; }).map(function (d) { return Object.assign({}, d); });
      const n = kb.documents || 0;
      const pool = KB_DOC_NAMES[kb.id] || [kb.name + '资料.md'];
      const people = ['林知夏', '沈星', '苏禾', '陈砚'];
      const out = [];
      for (let i = 0; i < n; i++) {
        const baseName = pool[i % pool.length];
        const suffix = i >= pool.length ? '-' + (Math.floor(i / pool.length) + 1) : '';
        const dot = baseName.lastIndexOf('.');
        const name = dot > 0 ? baseName.slice(0, dot) + suffix + baseName.slice(dot) : baseName + suffix;
        const type = extToType(name);
        const segCount = 12 + ((kb.id * 7 + i * 13) % 48);
        const words = segCount * (38 + ((i * 5 + kb.id) % 22));
        const isProcessing = kb.status === 'indexing' && i === 0;
        const day = 17 - (i % 9);
        const hh = String(9 + (i % 8)).padStart(2, '0');
        const mm = String((i * 7) % 60).padStart(2, '0');
        const doc = {
          id: kb.id * 1000 + i + 1, kbId: kb.id, name: name, type: type,
          size: type === 'pdf' ? (Math.round(words * 0.006 * 10) / 10) + ' MB' : Math.max(1, Math.round(words / 140)) + ' KB',
          status: isProcessing ? 'processing' : 'completed', statusLabel: isProcessing ? '处理中' : '已完成',
          segments: isProcessing ? 0 : segCount, words: isProcessing ? 0 : words,
          uploadedBy: people[i % people.length],
          uploadedAt: '2026-12-' + String(day).padStart(2, '0') + ' ' + hh + ':' + mm
        };
        if (isProcessing) doc.uploadProgress = 64;
        out.push(doc);
      }
      return out;
    }
    function buildSegs() {
      if (kb.id === 1) return DB.kbSegments.filter(function (s) { return s.kbId === 1; }).map(function (s) { return Object.assign({}, s); });
      const topics = KB_TOPICS[kb.id] || [];
      const usable = docs.filter(function (d) { return d.status === 'completed' && d.segments > 0; }).slice(0, 6);
      return usable.map(function (d, i) {
        const base = topics.length ? topics[i % topics.length] : ('本段内容来自《' + d.name + '》，用于说明「' + kb.name + '」的相关规范与操作要点。');
        const content = '《' + d.name + '》节选：' + base;
        const words = Math.round(content.replace(/[\s，。；：、,.;:（）《》「」]/g, '').length + 8);
        const tokens = Math.round(words * 1.35);
        return { kbId: kb.id, id: kb.id * 1000 + i + 1, docId: d.id, position: i + 1, content: content, words: words, tokens: tokens, hits: 12 + ((i * 17 + kb.id * 5) % 40) };
      });
    }

    let docs = buildDocs();
    let segs = buildSegs();
    let docPage = 1;
    const docPageSize = 8;
    let docQuery = '';
    const tabButtons = Array.prototype.slice.call(document.querySelectorAll('[data-kb-tab]'));
    const panels = { documents: document.getElementById('tab-documents'), segments: document.getElementById('tab-segments'), test: document.getElementById('tab-test'), config: document.getElementById('tab-config') };

    const hero = document.getElementById('kb-hero');
    function renderHero() {
      if (!hero) return;
      hero.innerHTML = '<div class="kb-hero-left"><span class="kb-icon">' + icon('database') + '</span><div><div class="agent-hero-title"><h1>' + esc(kb.name) + '</h1>' + UI.badge(kb.statusLabel, UI.statusTone(kb.status)) + '<span class="tag">' + esc(kb.strategy) + '</span></div>' +
        '<p class="agent-hero-desc">' + esc(kb.desc) + '</p>' +
        '<div class="kb-hero-stats"><span class="kb-hero-stat">文档<b>' + docs.length + '</b></span><span class="kb-hero-stat">分段<b>' + UI.num(kb.segments) + '</b></span><span class="kb-hero-stat">存储<b>' + esc(kb.size) + '</b></span><span class="kb-hero-stat">Embedding<b>' + esc(kb.embedding) + '</b></span><span class="kb-hero-stat">负责人<b>' + esc(kb.owner) + '</b></span></div></div></div>' +
        '<div class="kb-hero-actions">' +
          '<button type="button" class="btn btn--outline" data-goto-tab="test" data-permission="knowledge:test">' + icon('activity') + '<span>检索测试</span></button>' +
          '<button type="button" class="btn btn--outline" data-goto-tab="config" data-permission="knowledge:update">' + icon('sliders') + '<span>配置</span></button>' +
          '<button type="button" class="btn btn--primary" data-open-upload data-permission="knowledge:upload">' + icon('upload') + '<span>上传文档</span></button>' +
        '</div>';
    }

    const aside = document.getElementById('kb-config-aside');
    function renderAside() {
      if (!aside) return;
      aside.innerHTML = '<div class="aside-title">' + icon('sliders') + '检索与分段配置</div><div class="config-list">' +
        '<div class="config-item"><span>分段方式</span><b>' + esc(kb.chunkMethod) + '</b></div>' +
        '<div class="config-item"><span>分段大小</span><b>' + kb.chunkSize + ' tokens</b></div>' +
        '<div class="config-item"><span>重叠大小</span><b>' + kb.chunkOverlap + ' tokens</b></div>' +
        '<div class="config-item"><span>检索策略</span><b>' + esc(kb.strategy) + '</b></div>' +
        '<div class="config-item"><span>Top K</span><b>' + kb.topK + '</b></div>' +
        '<div class="config-item"><span>相似度阈值</span><b>' + kb.threshold.toFixed(2) + '</b></div>' +
        '<div class="config-item"><span>Embedding</span><b class="mono">' + esc(kb.embedding) + '</b></div>' +
      '</div><div class="divider"></div><div class="callout callout--info callout--sm">' + icon('info') + '<span>修改分段策略后，新上传文档按新配置处理；已有分段需重新索引后生效。</span></div>';
    }

    function updateCounts() {
      const dCount = document.querySelector('[data-kb-tab="documents"] .tab-count');
      if (dCount) dCount.textContent = docs.length;
      const sCount = document.querySelector('[data-kb-tab="segments"] .tab-count');
      if (sCount) sCount.textContent = UI.num(kb.segments);
      const avgEl = document.getElementById('kb-seg-avg');
      if (avgEl) {
        if (segs.length) {
          const avg = Math.round(segs.reduce(function (sum, s) { return sum + s.tokens; }, 0) / segs.length);
          avgEl.textContent = '示例平均 ' + avg + ' tokens / 段';
        } else {
          avgEl.textContent = '暂无分段';
        }
      }
    }

    function refreshKb() {
      renderHero();
      updateCounts();
      refreshPerms();
    }

    function docTypeClass(t) { return ['pdf', 'md', 'docx', 'csv'].indexOf(t) !== -1 ? t : 'md'; }
    function filteredDocs() {
      return docs.filter(function (d) { return !docQuery || (d.name + ' ' + d.type + ' ' + d.uploadedBy).toLowerCase().indexOf(docQuery) !== -1; });
    }

    function renderDocs() {
      const list = filteredDocs();
      const pages = Math.max(1, Math.ceil(list.length / docPageSize));
      if (docPage > pages) docPage = pages;
      const slice = list.slice((docPage - 1) * docPageSize, docPage * docPageSize);
      const tableEl = document.getElementById('kb-doc-table');
      if (tableEl) {
        UI.table(tableEl, {
          columns: [
            { label: '文档', render: function (d) {
              return '<div class="cell-entity"><span class="file-type file-type--' + docTypeClass(d.type) + '">' + esc(d.type.toUpperCase()) + '</span><div class="entity-text"><div class="entity-name">' + esc(d.name) + '</div><div class="entity-sub">' + esc(d.size) + (d.error ? ' · <span class="text-amber">' + esc(d.error) + '</span>' : '') + '</div></div></div>';
            } },
            { label: '状态', render: function (d) {
              if (d.status === 'processing') return UI.badge(d.statusLabel, 'info') + '<div class="row-progress row-progress--tight"><progress class="meter meter--thin" value="' + (d.uploadProgress || 48) + '" max="100"></progress><span>' + (d.uploadProgress || 48) + '%</span></div>';
              return UI.badge(d.statusLabel, UI.statusTone(d.status));
            } },
            { label: '分段 / 字数', className: 'td-right', render: function (d) { return d.segments ? '<span class="num">' + d.segments + '</span><span class="entity-sub"> / ' + UI.num(d.words) + '</span>' : '<span class="muted">—</span>'; } },
            { label: '上传者', render: function (d) { return esc(d.uploadedBy); } },
            { label: '上传时间', render: function (d) { return '<span class="nowrap">' + esc(d.uploadedAt) + '</span>'; } },
            { label: '操作', className: 'col-actions', render: function (d) {
              return '<div class="actions">' +
                '<button type="button" class="act" data-doc-action="segments" data-id="' + d.id + '" title="查看分段">' + icon('layers') + '<span>分段</span></button>' +
                (d.status === 'failed' ? '<button type="button" class="act act--primary" data-doc-action="retry" data-id="' + d.id + '" data-permission="knowledge:update" title="重试解析">' + icon('refresh') + '<span>重试</span></button>' : '') +
                '<button type="button" class="act act--icon act--danger" data-doc-action="delete" data-id="' + d.id + '" data-permission="knowledge:delete" title="删除文档" aria-label="删除 ' + esc(d.name) + '">' + icon('trash') + '</button>' +
              '</div>';
            } }
          ],
          rows: slice, compact: true, emptyTitle: docs.length ? '没有找到匹配的文档' : '该知识库还没有文档', emptyDesc: docs.length ? '调整关键词或上传新文档' : '点击右上角「上传文档」开始构建知识库'
        });
        UI.pagination(document.getElementById('kb-doc-pagination'), { total: list.length, page: docPage, pageSize: docPageSize, onChange: function (p) { docPage = p; renderDocs(); } });
      }
      refreshPerms();
    }

    function renderSegs(docId) {
      const list = docId ? segs.filter(function (s) { return s.docId === docId; }) : segs;
      const docName = function (id) { const d = docs.find(function (x) { return x.id === id; }); return d ? d.name : '文档'; };
      const el = document.getElementById('kb-seg-list');
      if (el) {
        if (!list.length) {
          el.innerHTML = '<div class="empty"><span class="empty-icon">' + icon('layers') + '</span><strong>' + (docId ? '该文档暂无示例分段' : '该知识库还没有分段') + '</strong><span>' + (docId ? '文档可能仍在解析中，或分段内容未在此原型中展开' : '上传并解析文档后，分段结果会显示在这里') + '</span></div>';
        } else {
          el.innerHTML = list.map(function (s) {
            return '<div class="seg-item"><div class="seg-head"><span class="seg-index">#' + String(s.position).padStart(2, '0') + '</span><span class="seg-doc">' + esc(docName(s.docId)) + '</span><span class="seg-meta"><span>' + s.tokens + ' tokens</span><span>' + s.words + ' 字</span><span>命中 ' + s.hits + ' 次</span></span></div><div class="seg-body">' + esc(s.content) + '</div></div>';
          }).join('');
        }
      }
      refreshPerms();
    }

    function retrievalForKb() {
      if (kb.id === 1) return DB.retrievalResults.slice();
      return segs.slice(0, 4).map(function (s, i) {
        const d = docs.find(function (x) { return x.id === s.docId; });
        return { rank: i + 1, score: [0.92, 0.87, 0.80, 0.73][i], doc: d ? d.name : '文档', segment: s.content.slice(0, 30) + '……', preview: s.content };
      });
    }

    function renderTest() {
      const wrap = document.getElementById('kb-test-results');
      if (!wrap) return;
      if (!UI.can('knowledge:test')) {
        wrap.innerHTML = '<div class="callout callout--quiet callout--sm">' + icon('lock') + '<span>当前账号没有 <span class="code-inline">knowledge:test</span> 权限，无法执行检索测试，请切换到拥有该权限的视角或联系管理员授权。</span></div>';
        refreshPerms();
        return;
      }
      const input = document.getElementById('kb-test-input');
      const query = input && input.value.trim() ? input.value.trim() : (kb.id === 1 ? '如何重置管理员密码？' : '请介绍「' + kb.name + '」的核心规定');
      const results = retrievalForKb();
      if (!results.length) {
        wrap.innerHTML = '<div class="empty"><span class="empty-icon">' + icon('activity') + '</span><strong>暂无可检索的分段</strong><span>请先上传并解析文档，再执行检索测试</span></div>';
        refreshPerms();
        return;
      }
      const cost = 30 + kb.id * 3;
      wrap.innerHTML = '<div class="result-meta"><span>检索词：<b>' + esc(query) + '</b></span><span>召回 <b>' + results.length + '</b> 条</span><span>耗时 <b>' + cost + ' ms</b></span><span>' + esc(kb.strategy) + ' · Top K ' + kb.topK + '</span></div>' +
        results.map(function (r) {
          return '<div class="result-item"><div class="score-badge"><strong>' + r.score.toFixed(2) + '</strong><span>相似度</span></div><div class="result-main"><strong>#' + r.rank + ' · ' + esc(r.segment) + '</strong><span class="result-source">' + icon('file-text') + esc(r.doc) + '</span><div class="result-text">' + esc(r.preview) + '</div></div></div>';
        }).join('');
      refreshPerms();
    }

    function renderConfig() {
      const form = document.getElementById('kb-config-form');
      if (!form) return;
      form.innerHTML = '<div class="form-grid">' +
        '<div><label class="label" for="kb-cfg-method">分段方式</label><div class="select-wrap select-wrap--block"><select class="select" id="kb-cfg-method"><option' + (kb.chunkMethod === '按段落' ? ' selected' : '') + '>按段落</option><option' + (kb.chunkMethod === '按句子' ? ' selected' : '') + '>按句子</option><option' + (kb.chunkMethod === '固定长度' ? ' selected' : '') + '>固定长度</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
        '<div><label class="label" for="kb-cfg-embed">Embedding 模型</label><input class="input mono" id="kb-cfg-embed" value="' + esc(kb.embedding) + '"></div>' +
        '<div><label class="label" for="kb-cfg-size">分段大小（tokens）</label><input class="input" id="kb-cfg-size" type="number" value="' + kb.chunkSize + '"><div class="hint">建议 100 ~ 2000，客服问答推荐 300 ~ 600</div></div>' +
        '<div><label class="label" for="kb-cfg-overlap">重叠大小（tokens）</label><input class="input" id="kb-cfg-overlap" type="number" value="' + kb.chunkOverlap + '"><div class="hint">建议为分段大小的 10% ~ 20%</div></div>' +
        '<div><label class="label" for="kb-cfg-strategy">检索策略</label><div class="select-wrap select-wrap--block"><select class="select" id="kb-cfg-strategy"><option' + (kb.strategy === '混合检索' ? ' selected' : '') + '>混合检索</option><option' + (kb.strategy === '向量检索' ? ' selected' : '') + '>向量检索</option><option' + (kb.strategy === '全文检索' ? ' selected' : '') + '>全文检索</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
        '<div><label class="label" for="kb-cfg-topk">返回结果数 Top K</label><input class="input" id="kb-cfg-topk" type="number" min="1" max="20" value="' + kb.topK + '"></div>' +
        '<div><label class="label" for="kb-cfg-threshold">相似度阈值</label><input class="input" id="kb-cfg-threshold" type="number" step="0.01" min="0" max="1" value="' + kb.threshold.toFixed(2) + '"><div class="hint">阈值越高越精确，建议 0.68 ~ 0.78</div></div>' +
        '<div><label class="label">知识库状态</label><div class="pt-6">' + UI.badge(kb.statusLabel, UI.statusTone(kb.status)) + '</div></div>' +
        '</div><div class="form-actions"><button type="button" class="btn btn--outline" data-reset-tab="documents">取消</button><button type="button" class="btn btn--primary" data-save-kb-config data-permission="knowledge:update">' + icon('check') + '<span>保存配置</span></button></div>';
      refreshPerms();
    }

    function setTab(name) {
      if (!panels[name]) name = 'documents';
      tabButtons.forEach(function (b) {
        const on = b.dataset.kbTab === name;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      Object.keys(panels).forEach(function (k) { if (panels[k]) panels[k].hidden = k !== name; });
      if (name === 'segments') renderSegs();
      if (name === 'test') renderTest();
      if (name === 'config') renderConfig();
      refreshPerms();
    }

    tabButtons.forEach(function (btn) { btn.addEventListener('click', function () { setTab(btn.dataset.kbTab); }); });

    function openUpload() {
      const m = UI.openModal({
        title: '上传文档', subtitle: '支持 TXT、Markdown、PDF、DOCX、HTML、CSV，单个文件建议不超过 20MB',
        size: 'md',
        body: '<div class="upload-drop">' + icon('upload') + '<strong>将文件拖放到此处，或点击选择文件</strong><span>上传后系统会自动解析、分段并向量化</span><em>选择文件（原型演示）</em></div>' +
          '<div class="form-grid mt-12"><div><label class="label" for="upload-doc-name">文件名</label><input class="input" id="upload-doc-name" placeholder="例如：退货政策说明.pdf" value="退货政策说明.pdf"></div><div><label class="label" for="upload-doc-type">文件类型</label><div class="select-wrap select-wrap--block"><select class="select" id="upload-doc-type"><option>PDF</option><option>Markdown</option><option>DOCX</option><option>CSV</option><option>TXT</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-upload-ok>' + icon('upload') + '<span>开始上传</span></button>'
      });
      m.el.querySelector('[data-upload-ok]').addEventListener('click', function () {
        const nm = m.el.querySelector('#upload-doc-name').value.trim() || '新上传文档.pdf';
        const tp = m.el.querySelector('#upload-doc-type').value.toLowerCase();
        docs.unshift({ id: Date.now(), kbId: kb.id, name: nm, type: tp === 'markdown' ? 'md' : tp, size: '1.2 MB', status: 'processing', statusLabel: '处理中', segments: 0, words: 0, uploadProgress: 12, uploadedBy: '管理员', uploadedAt: '2026-12-18 10:30' });
        kb.documents = docs.length;
        UI.closeModal();
        refreshKb();
        setTab('documents');
        renderDocs();
        UI.toast('已上传「' + nm + '」，正在解析并分段', 'success');
      });
    }

    const root = document.querySelector('.page');
    if (root) {
      root.addEventListener('click', function (e) {
        const goto = e.target.closest('[data-goto-tab]');
        if (goto) { setTab(goto.dataset.gotoTab); return; }
        if (e.target.closest('[data-open-upload]')) { openUpload(); return; }
        const docBtn = e.target.closest('[data-doc-action]');
        if (docBtn) {
          const d = docs.find(function (x) { return x.id === Number(docBtn.dataset.id); });
          if (!d) return;
          if (docBtn.dataset.docAction === 'segments') { setTab('segments'); renderSegs(d.id); }
          else if (docBtn.dataset.docAction === 'retry') {
            d.status = 'processing'; d.statusLabel = '处理中'; d.uploadProgress = 24; d.error = '';
            UI.toast('已重新提交「' + d.name + '」解析任务', 'info'); renderDocs();
          } else if (docBtn.dataset.docAction === 'delete') {
            UI.confirm({ title: '删除文档「' + d.name + '」？', message: '该文档及其全部 ' + (d.segments || 0) + ' 个分段将被移除，且无法恢复。', confirmText: '确认删除', onConfirm: function () {
              docs = docs.filter(function (x) { return x.id !== d.id; });
              segs = segs.filter(function (s) { return s.docId !== d.id; });
              kb.documents = docs.length;
              kb.segments = Math.max(0, kb.segments - (d.segments || 0));
              UI.toast('已删除文档「' + d.name + '」', 'success');
              refreshKb();
              renderDocs();
            } });
          }
          return;
        }
        if (e.target.closest('[data-save-kb-config]')) {
          const get = function (id) { const el = document.getElementById(id); return el ? el.value : ''; };
          kb.chunkMethod = get('kb-cfg-method'); kb.chunkSize = Number(get('kb-cfg-size')) || kb.chunkSize; kb.chunkOverlap = Number(get('kb-cfg-overlap')) || kb.chunkOverlap; kb.strategy = get('kb-cfg-strategy'); kb.topK = Number(get('kb-cfg-topk')) || kb.topK; kb.threshold = Number(get('kb-cfg-threshold')) || kb.threshold;
          renderHero(); renderAside(); refreshPerms();
          UI.toast('已保存「' + kb.name + '」的配置（原型演示）', 'success');
          return;
        }
        if (e.target.closest('[data-reset-tab]')) { setTab('documents'); return; }
        if (e.target.closest('[data-kb-test-run]')) {
          const btn = e.target.closest('[data-kb-test-run]');
          if (!segs.length && kb.id !== 1) { UI.toast('该知识库暂无可检索的分段，请先上传并解析文档', 'warn'); return; }
          const old = btn.innerHTML;
          btn.disabled = true; btn.innerHTML = icon('loader') + '<span>检索中…</span>';
          window.setTimeout(function () {
            btn.disabled = false; btn.innerHTML = old;
            renderTest();
            const count = retrievalForKb().length;
            UI.toast('检索完成，召回 ' + count + ' 条结果 · 耗时 ' + (30 + kb.id * 3) + 'ms', 'success');
          }, 520);
          return;
        }
      });
    }

    const docSearch = document.getElementById('kb-doc-search');
    if (docSearch) docSearch.addEventListener('input', UI.debounce(function () { docQuery = docSearch.value.trim().toLowerCase(); docPage = 1; renderDocs(); }, 180));

    renderHero();
    renderAside();
    updateCounts();
    renderDocs();
    renderConfig();
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-view-set]')) window.setTimeout(function () { if (panels.test && !panels.test.hidden) renderTest(); }, 0);
    });
    const initTab = UI.param('tab', 'documents');
    setTab(panels[initTab] ? initTab : 'documents');
    refreshPerms();
  };

  /* ===================== 工具列表 ===================== */
  window.PageInits.tools = function () {
    let rows = DB.tools.slice();
    let page = 1;
    const pageSize = 8;
    const els = {
      search: document.getElementById('tool-search'),
      type: document.getElementById('tool-type'),
      status: document.getElementById('tool-status'),
      table: document.getElementById('tool-table'),
      pager: document.getElementById('tool-pagination'),
      count: document.getElementById('tool-count')
    };
    if (!els.table) return;

    function typeTone(t) { return t === 'http_api' ? '' : (t === 'builtin' ? ' entity-icon--teal' : ' entity-icon--slate'); }
    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const tp = els.type ? els.type.value : '';
      const st = els.status ? els.status.value : '';
      return rows.filter(function (t) {
        if (tp && t.type !== tp) return false;
        if (st && t.status !== st) return false;
        if (q && (t.name + ' ' + t.slug + ' ' + t.desc + ' ' + t.typeLabel).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 个工具';
      UI.table(els.table, {
        columns: [
          { label: '工具', render: function (t) {
            return '<div class="cell-entity"><span class="entity-icon' + typeTone(t.type) + '">' + icon(t.type === 'http_api' ? 'globe' : (t.type === 'builtin' ? 'zap' : 'code')) + '</span><div class="entity-text"><div class="entity-name"><a href="tool-detail.html?id=' + t.id + '">' + esc(t.name) + '</a></div><div class="entity-sub">' + esc(t.desc) + '</div></div></div>';
          } },
          { label: '类型', render: function (t) { return '<span class="tag">' + esc(t.typeLabel) + '</span>'; } },
          { label: '状态', render: function (t) { return UI.badge(t.statusLabel, UI.statusTone(t.status)); } },
          { label: '近 7 日调用', className: 'td-right', render: function (t) { return '<span class="num">' + UI.num(t.calls7d) + '</span>'; } },
          { label: '成功率', className: 'td-right', render: function (t) { return t.successRate ? '<span class="num">' + t.successRate.toFixed(1) + '%</span>' : '<span class="muted">—</span>'; } },
          { label: '平均延迟', className: 'td-right', render: function (t) { return t.avgLatency ? '<span class="num">' + t.avgLatency + ' ms</span>' : '<span class="muted">—</span>'; } },
          { label: '更新时间', render: function (t) { return '<span class="nowrap">' + esc(t.updatedAt) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (t) {
            return '<div class="actions">' +
              '<a class="act" href="tool-detail.html?id=' + t.id + '">' + icon('eye') + '<span>详情</span></a>' +
              '<button type="button" class="act" data-tool-action="test" data-id="' + t.id + '" data-permission="tool:test">' + icon('zap') + '<span>测试</span></button>' +
              '<button type="button" class="act" data-tool-action="toggle" data-id="' + t.id + '" data-permission="tool:update">' + icon(t.status === 'enabled' ? 'pause' : 'play') + '<span>' + (t.status === 'enabled' ? '停用' : '启用') + '</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-tool-action="delete" data-id="' + t.id + '" data-permission="tool:delete" title="删除工具" aria-label="删除 ' + esc(t.name) + '">' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: slice, emptyTitle: '没有找到匹配的工具', emptyDesc: '调整关键词、类型或状态筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    els.table.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-tool-action]');
      if (!btn) return;
      const t = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!t) return;
      const act = btn.dataset.toolAction;
      if (act === 'test') {
        const m = UI.openModal({
          title: '测试工具 · ' + t.name, subtitle: t.typeLabel + ' · ' + t.slug, size: 'md',
          body: '<div class="result-meta" data-tool-test-meta><span class="console-ok">' + icon('check-circle') + '调用成功</span><span>200 OK</span><span>' + (t.avgLatency || 120) + ' ms</span></div>' +
            '<pre class="code-block" data-tool-test-out>' + jsonHighlight({ ok: true, tool: t.slug, latency_ms: t.avgLatency || 120, result: { message: '工具调用成功（原型演示结果）' } }) + '</pre>',
          footer: '<button type="button" class="btn btn--primary" data-modal-close>完成</button>'
        });
        const meta = m.el.querySelector('[data-tool-test-meta]');
        const out = m.el.querySelector('[data-tool-test-out]');
        meta.innerHTML = '<span class="console-ok">' + icon('loader') + '正在调用 ' + esc(t.name) + '…</span>';
        out.textContent = '执行中…';
        window.setTimeout(function () {
          meta.innerHTML = '<span class="console-ok">' + icon('check-circle') + '调用成功</span><span>200 OK</span><span>' + (t.avgLatency || 120) + ' ms</span>';
          out.innerHTML = jsonHighlight({ ok: true, tool: t.slug, latency_ms: t.avgLatency || 120, result: { message: '工具调用成功（原型演示结果）' } });
        }, 480);
      } else if (act === 'toggle') {
        const enable = t.status !== 'enabled';
        t.status = enable ? 'enabled' : 'disabled'; t.statusLabel = enable ? '已启用' : '已停用';
        UI.toast(enable ? '已启用工具「' + t.name + '」' : '已停用工具「' + t.name + '」', enable ? 'success' : 'info');
        render();
      } else if (act === 'delete') {
        UI.confirm({ title: '删除工具「' + t.name + '」？', message: '删除后，已绑定该工具的 Agent 将无法继续调用，需要重新配置。', detail: '工具标识 ' + t.slug + ' · 近 7 日调用 ' + UI.num(t.calls7d) + ' 次', confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== t.id; }); DB.tools = DB.tools.filter(function (x) { return x.id !== t.id; }); UI.toast('已删除工具「' + t.name + '」', 'success'); render(); } });
      }
    });

    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (els.type) els.type.addEventListener('change', function () { page = 1; render(); });
    if (els.status) els.status.addEventListener('change', function () { page = 1; render(); });

    const regBtn = document.getElementById('register-tool-btn');
    if (regBtn) regBtn.addEventListener('click', function () {
      const md = UI.openModal({
        title: '注册工具', subtitle: '注册 HTTP API、内置工具或自定义函数，供 Agent 在对话中调用', size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="reg-tool-name">工具名称</label><input class="input" id="reg-tool-name" placeholder="例如：订单查询"></div>' +
          '<div><label class="label" for="reg-tool-slug">函数名</label><input class="input mono" id="reg-tool-slug" placeholder="query_order"></div>' +
          '<div><label class="label" for="reg-tool-type">工具类型</label><div class="select-wrap select-wrap--block"><select class="select" id="reg-tool-type"><option>HTTP API</option><option>内置工具</option><option>自定义函数</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="reg-tool-method">请求方法</label><div class="select-wrap select-wrap--block"><select class="select" id="reg-tool-method"><option>GET</option><option>POST</option><option>PUT</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div class="form-row--full"><label class="label" for="reg-tool-url">接口地址 / 入口</label><input class="input mono" id="reg-tool-url" placeholder="https://api.example.com/v1/resource"></div>' +
          '<div class="form-row--full"><label class="label" for="reg-tool-desc">功能描述</label><textarea class="textarea" id="reg-tool-desc" rows="2" placeholder="描述工具能力，模型会依据该描述决定何时调用"></textarea></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-reg-tool-ok>注册工具</button>'
      });
      md.el.querySelector('[data-reg-tool-ok]').addEventListener('click', function () {
        const nm = md.el.querySelector('#reg-tool-name').value.trim();
        if (!nm) { UI.toast('请填写工具名称', 'warn'); return; }
        UI.closeModal(); UI.toast('已注册工具「' + nm + '」（原型演示）', 'success');
      });
    });

    render();
  };

  /* ===================== 工具详情 ===================== */
  window.PageInits['tool-detail'] = function () {
    const id = Number(UI.param('id', '5'));
    const base = DB.tools.find(function (t) { return t.id === id; }) || DB.tools.find(function (t) { return t.id === 5; });
    const stored = (DB.toolDetails && (DB.toolDetails[base.id] || DB.toolDetails[5])) || DB.toolDetail;
    const detail = Object.assign({}, stored, {
      id: base.id, name: base.name, slug: base.slug, desc: base.desc, typeLabel: base.typeLabel,
      status: base.status, statusLabel: base.statusLabel
    });
    document.title = '辰光 Agent · ' + detail.name;
    const crumbEl = document.querySelector('.crumbs .crumb-current');
    if (crumbEl) crumbEl.textContent = detail.name;

    const hero = document.getElementById('tool-hero');
    if (hero) {
      hero.innerHTML = '<div class="agent-hero-main"><span class="avatar avatar--xl avatar--a">' + icon('wrench') + '</span><div><div class="agent-hero-title"><h1>' + esc(detail.name) + '</h1>' + UI.badge(detail.statusLabel, UI.statusTone(detail.status)) + '<span class="tag">' + esc(detail.typeLabel) + '</span><span class="code-chip">' + esc(detail.slug) + '</span></div>' +
        '<p class="agent-hero-desc">' + esc(detail.desc) + '</p>' +
        '<div class="agent-hero-meta"><span>' + icon('activity') + ' 近 7 日调用 ' + UI.num(base.calls7d) + ' 次</span><span>' + icon('check-circle') + ' 成功率 ' + (base.successRate ? base.successRate.toFixed(1) + '%' : '—') + '</span><span>' + icon('clock') + ' 平均延迟 ' + (base.avgLatency ? base.avgLatency + ' ms' : '—') + '</span><span>' + icon('refresh') + ' 更新于 ' + esc(base.updatedAt) + '</span></div></div></div>' +
        '<div class="agent-hero-actions">' +
          '<button type="button" class="btn btn--outline" data-tool-detail-toggle data-permission="tool:update">' + icon(detail.status === 'enabled' ? 'pause' : 'play') + '<span>' + (detail.status === 'enabled' ? '停用' : '启用') + '</span></button>' +
          '<button type="button" class="btn btn--outline" data-tool-detail-edit data-permission="tool:update">' + icon('pencil') + '<span>编辑</span></button>' +
          '<button type="button" class="btn btn--primary" data-tool-detail-test data-permission="tool:test">' + icon('zap') + '<span>测试工具</span></button>' +
        '</div>';
    }

    const configEl = document.getElementById('tool-config');
    if (configEl) {
      configEl.innerHTML = '<div class="config-list">' +
        '<div class="config-row"><span class="config-label">' + icon('globe') + '请求方法</span><span class="config-value"><span class="code-chip code-chip--dark">' + esc(detail.method) + '</span></span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('link') + '接口地址</span><span class="config-value mono">' + esc(detail.url) + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('lock') + '鉴权方式</span><span class="config-value">' + esc(detail.authType) + '</span></div>' +
        '<div class="config-row"><span class="config-label">' + icon('clock') + '超时时间</span><span class="config-value">' + UI.num(detail.timeout) + ' ms</span></div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="aside-title">' + icon('sliders') + '请求头</div>' +
      (detail.headers && detail.headers.length
        ? '<table class="param-table"><thead><tr><th>Header</th><th>值</th><th>说明</th></tr></thead><tbody>' +
          detail.headers.map(function (h) { return '<tr><td class="mono">' + esc(h.key) + '</td><td class="mono">' + esc(h.value) + '</td><td class="muted">' + esc(h.desc) + '</td></tr>'; }).join('') +
          '</tbody></table>'
        : '<div class="callout callout--quiet callout--sm">' + icon('info') + '<span>该类型工具运行在平台内部，无需配置 HTTP 请求头与鉴权凭证。</span></div>');
    }

    const paramsEl = document.getElementById('tool-params');
    if (paramsEl) {
      paramsEl.innerHTML = '<table class="param-table"><thead><tr><th>参数</th><th>类型</th><th>必填</th><th>说明</th></tr></thead><tbody>' +
        detail.params.map(function (p) {
          return '<tr><td class="mono">' + esc(p.name) + '</td><td class="mono">' + esc(p.type) + '</td><td>' + (p.required ? '<span class="req-yes">必填</span>' : '<span class="req-no">可选</span>') + '</td><td class="muted">' + esc(p.desc) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    const fnEl = document.getElementById('tool-function-def');
    if (fnEl) fnEl.innerHTML = jsonHighlight(detail.functionDef);

    const testInput = document.getElementById('tool-test-input');
    const testRun = document.getElementById('tool-test-run');
    const testMeta = document.getElementById('tool-test-meta');
    const testOut = document.getElementById('tool-test-output');
    if (testInput) testInput.value = detail.testInput;
    function showOutput(meta) {
      if (!testMeta || !testOut) return;
      testMeta.innerHTML = '<span class="console-ok">' + icon('check-circle') + '200 OK</span><span>' + meta.latency + ' ms</span><span>' + meta.size + '</span><span>' + meta.time + '</span>';
      testOut.innerHTML = jsonHighlight(detail.testOutput);
    }
    if (testRun && testInput) {
      // 使用 onclick 覆盖绑定，避免启停后重跑 PageInits 时叠加多个监听器
      testRun.onclick = function () {
        if (!testInput.value.trim()) { UI.toast('请填写 JSON 格式的测试参数', 'warn'); testInput.focus(); return; }
        const old = testRun.innerHTML;
        testRun.disabled = true;
        testRun.innerHTML = icon('loader') + '<span>执行中…</span>';
        if (testMeta) testMeta.innerHTML = '<span class="console-ok">' + icon('loader') + '正在调用 ' + esc(detail.name) + ' · ' + esc(detail.method) + ' ' + esc(detail.url) + '…</span>';
        if (testOut) testOut.textContent = '等待响应…';
        window.setTimeout(function () {
          testRun.disabled = false; testRun.innerHTML = old;
          showOutput(detail.testMeta);
          UI.toast('「' + detail.name + '」调用成功 · ' + detail.testMeta.latency + ' ms', 'success');
        }, 620);
      };
    }
    showOutput(detail.testMeta);

    const recent = document.getElementById('tool-recent');
    if (recent) {
      recent.innerHTML = detail.recentCalls.map(function (c) {
        return '<div class="recent-call"><span>' + esc(c.time) + '</span><span class="mono">' + esc(c.trace) + '</span><span class="mono" title="' + esc(c.args) + '">' + esc(c.args) + '</span><span class="call-code' + (c.status === 200 ? '' : ' call-code--fail') + '">' + c.status + '</span><span class="num">' + c.latency + ' ms</span></div>';
      }).join('');
    }

    if (hero && !hero.dataset.bound) {
      hero.dataset.bound = '1';
      hero.addEventListener('click', function (e) {
        if (e.target.closest('[data-tool-detail-toggle]')) {
          detail.status = detail.status === 'enabled' ? 'disabled' : 'enabled';
          detail.statusLabel = detail.status === 'enabled' ? '已启用' : '已停用';
          base.status = detail.status; base.statusLabel = detail.statusLabel;
          UI.toast(detail.status === 'enabled' ? '已启用工具「' + detail.name + '」' : '已停用工具「' + detail.name + '」', detail.status === 'enabled' ? 'success' : 'info');
          window.PageInits['tool-detail']();
        } else if (e.target.closest('[data-tool-detail-edit]')) {
          const m = UI.openModal({
            title: '编辑工具 · ' + detail.name, size: 'md',
            body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="td-name">工具名称</label><input class="input" id="td-name" value="' + esc(detail.name) + '"></div>' +
              '<div><label class="label" for="td-method">请求方法</label><input class="input mono" id="td-method" value="' + esc(detail.method) + '"></div><div><label class="label" for="td-timeout">超时（ms）</label><input class="input" id="td-timeout" type="number" value="' + detail.timeout + '"></div>' +
              '<div class="form-row--full"><label class="label" for="td-url">接口地址</label><input class="input mono" id="td-url" value="' + esc(detail.url) + '"></div>' +
              '<div class="form-row--full"><label class="label" for="td-desc">功能描述</label><textarea class="textarea" id="td-desc" rows="2">' + esc(detail.desc) + '</textarea></div></div>',
            footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-tool-save>保存修改</button>'
          });
          m.el.querySelector('[data-tool-save]').addEventListener('click', function () {
            UI.closeModal(); UI.toast('已保存工具「' + detail.name + '」的配置（原型演示）', 'success');
          });
        } else if (e.target.closest('[data-tool-detail-test]')) {
          if (testRun) testRun.click();
          const panel = document.querySelector('.test-console');
          if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }
    refreshPerms();
  };
})();
