/* 辰光 Agent 平台 · 对话日志与系统管理页面 */
(function () {
  'use strict';

  window.PageInits = window.PageInits || {};

  function esc(v) { return UI.esc(v); }
  function icon(n, c) { return UI.icon(n, c); }
  function refreshPerms() { UI.applyView(UI.getView(), true); }
  function setStat(key, value, unit) {
    const el = document.querySelector('[data-stat="' + key + '"]');
    if (el) el.innerHTML = value + ' <small>' + unit + '</small>';
  }

  function roleNames(codes) {
    return (codes || []).map(function (code) {
      const r = DB.roles.find(function (x) { return x.code === code; });
      return r ? r.name : code;
    });
  }

  /* ===================== 对话日志 ===================== */
  window.PageInits.conversations = function () {
    let rows = DB.conversations.slice();
    let page = 1;
    const pageSize = 8;
    const els = {
      search: document.getElementById('conv-search'),
      agent: document.getElementById('conv-agent'),
      sat: document.getElementById('conv-sat'),
      table: document.getElementById('conv-table'),
      pager: document.getElementById('conv-pagination'),
      count: document.getElementById('conv-count')
    };
    if (!els.table) return;

    if (els.agent) {
      const names = [];
      rows.forEach(function (c) { if (names.indexOf(c.agent) === -1) names.push(c.agent); });
      els.agent.innerHTML = '<option value="">全部 Agent</option>' + names.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('');
    }

    function satTone(s) { return s === '满意' ? 'success' : (s === '一般' ? 'warning' : 'neutral'); }
    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const agent = els.agent ? els.agent.value : '';
      const sat = els.sat ? els.sat.value : '';
      return rows.filter(function (c) {
        if (agent && c.agent !== agent) return false;
        if (sat && c.satisfaction !== sat) return false;
        if (q && (c.id + ' ' + c.title + ' ' + c.agent + ' ' + c.user + ' ' + c.preview).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 条会话';
      UI.table(els.table, {
        columns: [
          { label: '会话', render: function (c) {
            return '<div class="entity-text"><div class="entity-name"><a href="conversation-detail.html?id=' + encodeURIComponent(c.id) + '">' + esc(c.title) + '</a></div><div class="entity-sub mono">' + esc(c.id) + ' · ' + esc(c.channel) + '</div></div>';
          } },
          { label: 'Agent', render: function (c) { return '<span class="nowrap">' + esc(c.agent) + '</span>'; } },
          { label: '用户', render: function (c) { return '<span class="nowrap">' + esc(c.user) + '</span>'; } },
          { label: '轮次 / Token', className: 'td-right', render: function (c) { return '<span class="num">' + c.turns + ' 轮 · ' + UI.num(c.tokens) + '</span>'; } },
          { label: '费用', className: 'td-right', render: function (c) { return '<span class="num">¥' + c.cost.toFixed(3) + '</span>'; } },
          { label: '满意度', render: function (c) { return UI.badge(c.satisfaction, satTone(c.satisfaction)); } },
          { label: '耗时', className: 'td-right', render: function (c) { return '<span class="num">' + c.duration.toFixed(1) + 's</span>'; } },
          { label: '时间', render: function (c) { return '<span class="nowrap">' + esc(c.time) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (c) { return '<a class="act act--primary" href="conversation-detail.html?id=' + encodeURIComponent(c.id) + '">' + icon('git-branch') + '<span>查看链路</span></a>'; } }
        ],
        rows: slice, compact: true, emptyTitle: '没有找到匹配的会话', emptyDesc: '调整关键词、Agent 或满意度筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (els.agent) els.agent.addEventListener('change', function () { page = 1; render(); });
    if (els.sat) els.sat.addEventListener('change', function () { page = 1; render(); });
    render();
  };

  /* ===================== 对话详情 ===================== */
  window.PageInits['conversation-detail'] = function () {
    const cid = UI.param('id', DB.conversationDetail.id);
    const src = DB.conversations.find(function (c) { return c.id === cid; }) || DB.conversations[0];
    if (!src) return;
    const isBase = src.id === DB.conversationDetail.id;
    const agentMeta = DB.agents.find(function (a) { return a.name === src.agent; }) || {};
    const agentVersion = agentMeta.version || 'v1.0';
    const modelName = agentMeta.modelName || '通义千问 Qwen-Max';

    const CONV_SCRIPTS = {
      'CV-20261218-0418': {
        q1: '你好，我昨天下的订单显示已发货，能帮我查一下现在到哪了吗？订单号是 CG202612180042。',
        a1: '已为你查询订单 CG202612180042：由顺丰速运承运，当前状态为「运输中」，预计 2026-12-19 送达。',
        q2: '好的，那还需要我做什么吗？',
        a2: '暂时不需要。你可以随时在「我的订单」查看物流轨迹；如果超过预计时间仍未送达，我可以帮你创建物流核查工单。',
        tool: { desc: 'query_order(order_no="CG202612180042")', meta: ['HTTP 200', '顺丰速运 SF1428036194', '运输中'] }
      },
      'CV-20261218-0412': {
        q1: '我们团队想从专业版升级到企业版，想了解下计费方式和需要补的差价。',
        a1: '企业版按席位年付计费，当前团队 12 个席位从专业版升级可按剩余周期折算补差，并解锁知识库、工具调用与 RBAC 权限治理能力。',
        q2: '升级后原来的 Agent 和对话数据会保留吗？',
        a2: '会保留的。升级只变更套餐权益，原有 Agent、Prompt、知识库与历史对话不受影响；如需合同与发票变更，我可以协助创建工单。'
      },
      'CV-20261218-0407': {
        q1: '帮忙审查一下这段 FastAPI 鉴权中间件，看看有没有安全和并发问题：async def auth(request, call_next): ...',
        a1: '从正确性、性能、安全性与可读性四个维度审查，这段中间件存在两个主要问题：1）同步阻塞的 Token 校验会阻塞事件循环；2）异常路径未统一返回 401 结构。建议改为异步校验并复用依赖注入。',
        q2: '能给出修改后的关键代码片段吗？',
        a2: '可以。建议将 Token 解析放入异步依赖 get_current_user，在中间件中仅做请求 ID 注入与异常兜底，完整建议已按「问题-依据-建议」整理。'
      },
      'CV-20261218-0398': {
        q1: '我这边需要开一张企业抬头的增值税专用发票，请问需要提供哪些资料？',
        a1: '开具企业增值税专用发票需要提供：企业名称、纳税人识别号、注册地址与电话、开户行及账号，以及订单号。提交后通常 3 个工作日内开具并发送至预留邮箱。',
        q2: '发票可以修改抬头或重开吗？',
        a2: '可以。当月发票可申请作废重开，跨月需走红冲流程；请提供订单号与新的开票资料，我帮你登记处理。'
      },
      'CV-20261218-0391': {
        q1: '刚入职新员工，想了解下考勤打卡和差旅报销的流程。',
        a1: '公司实行弹性打卡制度，工作日 9:00–10:00 上班、18:00–19:00 下班，每日需完成上下班两次打卡；差旅需在出发前提交出差申请，行程结束后 15 个工作日内在系统提交报销并附合规发票。',
        q2: '如果忘记打卡怎么办？',
        a2: '每月可提交 3 次补卡申请，由直属上级审批后生效；超出次数需由部门负责人说明原因。'
      },
      'CV-20261217-0376': {
        q1: '我的会员积分快到期了，请问积分怎么兑换、有效期是多久？',
        a1: '会员积分有效期为获得之日起 12 个月，可在「会员中心 → 积分兑换」兑换优惠券、增值服务或企业版试用时长。到期未使用的积分将自动清零。',
        q2: '企业版用户兑换的优惠券可以和年付折扣叠加吗？',
        a2: '企业版兑换券可与年付折扣叠加使用，但同一订单仅可使用一张兑换券，具体以结算页展示为准。'
      },
      'CV-20261217-0369': {
        q1: '调用 /api/v1/agents 时一直返回 401，按文档配置了 API Key 还是不行，可能是什么原因？',
        a1: '返回 401 通常有三类原因：1）请求头未使用 Authorization: Bearer <token> 格式；2）Token 已过期或被吊销；3）调用账号被禁用或缺少对应权限码。请先确认请求头格式与密钥状态。',
        q2: '请求头格式是对的，密钥状态也显示生效中。',
        a2: '那请检查调用账号是否被禁用，以及角色是否包含 agent:list 权限；权限变更后下一次请求立即生效，无需重新登录。若仍失败，可在审计日志中按请求时间排查。'
      },
      'CV-20261217-0358': {
        q1: '帮我看看这份年度采购合同里的付款周期和违约责任条款，有没有风险点？',
        a1: '审查发现两处主要风险：1）付款周期约定为验收后 120 日，明显长于标准模板的 90 日；2）逾期付款违约金按日万分之五计算，高于常规水平。建议将付款周期调整为 90 日内并对违约金设置上限。',
        q2: '如果对方坚持 120 日付款周期，有没有折中方案？',
        a2: '可将付款拆分为「验收后 60 日支付 70% + 尾款 30% 在验收后 120 日支付」，并增加逾期利息封顶条款，降低单方风险。'
      },
      'CV-20261217-0344': {
        q1: '双十二活动马上到了，帮企业版写 3 版朋友圈和社群推广文案，要有紧迫感但不浮夸。',
        a1: '已生成 3 版文案方向：1）效率向——「把重复工作交给 Agent，把时间留给增长」；2）成本向——「用一套平台管理模型、知识库与 Agent，双十二年度订阅限时优惠」；3）场景向——「客服、研发、运营团队都在用的企业级 Agent 平台」。每版均控制在 80 字以内。',
        q2: '第二版再口语化一点，适合发社群。',
        a2: '可以：「双十二想给团队提效？辰光 Agent 企业版年度订阅限时优惠中，模型、知识库、Agent 一站式管起来，欢迎私信了解～」'
      },
      'CV-20261217-0331': {
        q1: '我三天前申请的退款还没到账，订单号 CG202612150317，能帮我查一下进度吗？',
        a1: '已查询订单 CG202612150317 的退款进度：退款申请已审核通过，款项于 12-16 原路退回，银行处理通常需要 1–3 个工作日，预计 12-19 前到账。',
        q2: '如果明天还没到账怎么办？',
        a2: '如果 12-19 后仍未到账，请提供支付渠道的流水号，我会为你创建财务核查工单并优先跟进。',
        tool: { desc: 'query_refund(order_no="CG202612150317")', meta: ['HTTP 200', '退款状态：已退回', '预计 12-19 前到账'] }
      },
      'CV-20261217-0320': {
        q1: '下面是我们周会的转写内容，帮我整理成纪要和待办事项，按负责人分组。',
        a1: '已整理完成：会议主题为「Agent 运营复盘」；关键结论 3 条；待办事项已按负责人分组：林知夏——优化退换货话术；苏禾——补充 API 鉴权文档；陈砚——更新双十二活动文案。',
        q2: '再补一个下周的时间节点。',
        a2: '已补充：12-22 前完成知识库增量索引；12-24 前完成客服话术评审；12-25 前上线营销文案并复盘点击率。'
      },
      'CV-20261216-0312': {
        q1: '我想把对话日志导出成 CSV 做分析，请问支持哪些字段和时间范围？',
        a1: '对话日志导出支持会话 ID、Agent、用户、渠道、轮次、Token、费用、满意度、耗时等字段，单次最多导出 90 天范围的数据；导出文件会生成下载链接，24 小时内有效。',
        q2: '可以按 Agent 和满意度筛选后再导出吗？',
        a2: '可以。在「对话日志」页面先设置 Agent、满意度与时间筛选条件，再点击右上角「导出日志」，导出内容会与当前筛选结果一致。'
      },
      'CV-20261216-0298': {
        q1: "Hi, I'm an overseas user. Can you explain your refund policy and how long it takes?",
        a1: 'Sure. Overseas orders can be refunded within 14 days of delivery if the service has not been activated. Once approved, refunds are returned to the original payment method within 5–7 business days.',
        q2: 'What information do I need to provide?',
        a2: 'Please provide your order number, the email used at checkout, and the reason for the refund. Our support team will confirm within 1 business day.'
      }
    };
    const script = CONV_SCRIPTS[src.id] || {
      q1: '你好，我想咨询「' + src.title + '」。',
      a1: '收到，关于「' + src.title + '」，我结合知识库与当前配置为你整理如下要点与办理路径。',
      q2: '好的，能再补充一下具体操作步骤吗？',
      a2: '可以。请按页面引导提交，系统会在 1 个工作日内完成审核；如仍有疑问，可随时回复「转人工」。'
    };

    function parseStart(timeStr) {
      let date = '2026-12-18';
      let t = String(timeStr || '');
      if (t.indexOf('今天') === 0) { date = '2026-12-18'; t = t.replace('今天', '').trim(); }
      else if (t.indexOf('昨天') === 0) { date = '2026-12-17'; t = t.replace('昨天', '').trim(); }
      else {
        const m = t.match(/^(\d{2})-(\d{2})\s+(\d{2}:\d{2})$/);
        if (m) { date = '2026-' + m[1] + '-' + m[2]; t = m[3]; }
      }
      if (!/^\d{2}:\d{2}/.test(t)) t = '09:42';
      return { date: date, hhmm: t.slice(0, 5) };
    }
    function pad2(n) { return String(n).padStart(2, '0'); }
    function clockFrom(baseSec, offsetSec) {
      const total = baseSec + offsetSec;
      return pad2(Math.floor(total / 3600) % 24) + ':' + pad2(Math.floor(total / 60) % 60) + ':' + pad2(total % 60);
    }
    function clockMsFrom(baseMs, offsetMs) {
      const total = baseMs + offsetMs;
      return pad2(Math.floor(total / 3600000) % 24) + ':' + pad2(Math.floor(total / 60000) % 60) + ':' + pad2(Math.floor(total / 1000) % 60) + '.' + String(Math.floor(total % 1000)).padStart(3, '0');
    }

    const start = parseStart(src.time);
    const baseSec = parseInt(start.hhmm.slice(0, 2), 10) * 3600 + parseInt(start.hhmm.slice(3, 5), 10) * 60 + 3;
    const baseMs = baseSec * 1000 + 118;
    const totalTokens = src.tokens;
    const promptTokens = isBase ? DB.conversationDetail.promptTokens : Math.round(totalTokens * 0.77);
    const completionTokens = isBase ? DB.conversationDetail.completionTokens : totalTokens - promptTokens;

    let messages, trace;
    if (isBase) {
      messages = DB.conversationDetail.messages;
      trace = DB.conversationDetail.trace;
    } else {
      const extras = [
        ['好的。如果后续情况有变化，我会再联系你们。', '没问题，如有新进展可随时在本会话补充信息或回复「转人工」。'],
        ['另外，这个流程大约多久能全部完成？', '通常 1–2 个工作日内完成，具体以页面提示与短信或邮件通知为准。']
      ];
      const pairs = [[script.q1, script.a1], [script.q2, script.a2]].concat(extras);
      const seq = [];
      let pi = 0;
      while (seq.length + 2 <= src.turns) {
        const pair = pairs[pi % pairs.length];
        seq.push({ role: 'user', content: pair[0] }, { role: 'assistant', content: pair[1] });
        pi += 1;
      }
      if (seq.length < src.turns) seq.push({ role: 'assistant', content: '补充说明：如需进一步协助，可在会话中回复「转人工」，我会为你转接对应团队。' });
      const offsets = [0, 2, 9, 12, 18, 21, 27];
      messages = seq.slice(0, src.turns).map(function (m, i) {
        const item = { role: m.role, time: clockFrom(baseSec, offsets[i] || i * 6), content: m.content };
        if (m.role === 'assistant') {
          item.meta = i === 1 ? ('检索 3 条 · 模型 ' + promptTokens + ' tokens · ' + src.duration.toFixed(1) + 's') : ('模型 ' + Math.round(completionTokens / 2) + ' tokens · ' + Math.max(1, Math.round(src.duration * 0.4)) + 's');
        }
        return item;
      });

      const hasTool = !!script.tool;
      const hasKnow = src.agent !== '代码审查助手' && src.agent !== '营销文案生成器' && src.agent !== '会议纪要整理';
      let specs = [{ step: '接收请求', icon: 'inbox', desc: '接收用户消息，会话 ID ' + src.id, meta: ['渠道：' + src.channel, '轮次：第 1 轮'], w: 1 }];
      if (hasKnow) specs.push({ step: '知识检索', icon: 'database', desc: '在「' + (agentMeta.knowledge ? agentMeta.knowledge[0] : '知识库') + '」召回 3 个相关分段', meta: ['混合检索', 'Top K = 5', '阈值 0.72'], hits: [{ title: src.title + '相关政策', score: 0.92 }, { title: '常见问题 FAQ', score: 0.86 }, { title: '标准处理流程', score: 0.81 }], w: 16 });
      specs.push({ step: 'Prompt 组装', icon: 'file-text', desc: '注入系统提示词、知识上下文与对话历史', meta: ['Prompt ' + (agentMeta.promptName || src.agent) + ' ' + agentVersion, promptTokens + ' tokens'], w: 1 });
      specs.push({ step: '模型推理', icon: 'sparkles', desc: '调用 ' + modelName + ' 生成回复', meta: ['输入 ' + promptTokens + ' tokens', '输出 ' + completionTokens + ' tokens', '首 token 380ms'], w: hasTool ? 40 : 55 });
      if (hasTool) {
        specs.push({ step: '工具调用', icon: 'wrench', desc: script.tool.desc, meta: script.tool.meta, w: 8 });
        specs.push({ step: '模型推理', icon: 'sparkles', desc: '基于工具结果生成最终回复', meta: ['输入 ' + Math.round(totalTokens * 0.52) + ' tokens', '输出 ' + Math.round(completionTokens * 0.45) + ' tokens'], w: 20 });
      }
      specs.push({ step: '返回响应', icon: 'send', desc: '流式响应结束，记录调用日志与指标', meta: ['总耗时 ' + src.duration.toFixed(1) + 's', '总 Token ' + UI.num(totalTokens), '费用 ¥' + src.cost.toFixed(3)], w: 1 });

      const totalMs = Math.round(src.duration * 1000);
      const sumW = specs.reduce(function (s, x) { return s + x.w; }, 0);
      let cursor = 0;
      trace = specs.map(function (sp, i) {
        let ms = Math.max(10, Math.round(sp.w / sumW * totalMs));
        if (i === specs.length - 1) ms = Math.max(10, totalMs - cursor);
        const item = { step: sp.step, time: clockMsFrom(baseMs - 118, cursor), duration: ms + 'ms', icon: sp.icon, desc: sp.desc, meta: sp.meta };
        if (sp.hits) item.hits = sp.hits;
        cursor += ms;
        return item;
      });
    }

    const detail = {
      id: src.id, title: src.title, agent: src.agent, agentVersion: agentVersion, user: src.user,
      time: isBase ? DB.conversationDetail.time : start.date + ' ' + start.hhmm + ':03',
      channel: src.channel, satisfaction: src.satisfaction, turns: messages.length, totalTokens: totalTokens,
      promptTokens: promptTokens, completionTokens: completionTokens, cost: '¥' + src.cost.toFixed(3), duration: src.duration.toFixed(1) + 's',
      messages: messages, trace: trace
    };
    const modelCalls = trace.filter(function (t) { return t.step === '模型推理'; }).length;
    document.title = '辰光 Agent · ' + detail.title;
    const crumbEl = document.querySelector('.crumbs .crumb-current');
    if (crumbEl) crumbEl.textContent = detail.title;

    const hero = document.getElementById('conv-hero');
    if (hero) {
      hero.innerHTML = '<div class="agent-hero-main"><span class="avatar avatar--lg avatar--a">' + icon('message-square') + '</span><div><div class="agent-hero-title"><h1>' + esc(detail.title) + '</h1>' + UI.badge(detail.satisfaction, detail.satisfaction === '满意' ? 'success' : (detail.satisfaction === '一般' ? 'warning' : 'neutral')) + '<span class="tag">' + esc(detail.channel) + '</span></div>' +
        '<div class="agent-hero-meta"><span class="mono">' + esc(detail.id) + '</span><span>' + icon('bot') + ' ' + esc(detail.agent) + ' ' + esc(detail.agentVersion) + '</span><span>' + icon('user') + ' ' + esc(detail.user) + '</span><span>' + icon('clock') + ' ' + esc(detail.time) + '</span></div></div></div>' +
        '<div class="agent-hero-actions"><a class="btn btn--outline" href="conversations.html">' + icon('arrow-left') + '<span>返回列表</span></a><button type="button" class="btn btn--primary" data-export-conv>' + icon('download') + '<span>导出会话</span></button></div>';
    }

    const summary = document.getElementById('conv-summary');
    if (summary) {
      summary.innerHTML = '<div class="stat-band stat-band--tight">' +
        '<div class="stat-cell"><div class="stat-label">' + icon('activity') + '总 Token</div><div class="stat-value">' + UI.num(detail.totalTokens) + '</div><div class="stat-foot"><span class="delta-note">输入 ' + UI.num(detail.promptTokens) + ' · 输出 ' + UI.num(detail.completionTokens) + '</span></div></div>' +
        '<div class="stat-cell"><div class="stat-label">' + icon('wallet') + '本次费用</div><div class="stat-value">' + esc(detail.cost) + '</div><div class="stat-foot"><span class="delta-note">按当前模型计价估算</span></div></div>' +
        '<div class="stat-cell"><div class="stat-label">' + icon('clock') + '总耗时</div><div class="stat-value">' + esc(detail.duration) + '</div><div class="stat-foot"><span class="delta-note">' + detail.turns + ' 轮对话 · ' + modelCalls + ' 次模型推理</span></div></div>' +
        '<div class="stat-cell"><div class="stat-label">' + icon('check-circle') + '用户满意度</div><div class="stat-value">' + esc(detail.satisfaction) + '</div><div class="stat-foot"><span class="delta-note">会话结束后由用户评价</span></div></div>' +
      '</div>';
    }

    const recSub = document.getElementById('conv-record-sub');
    if (recSub) recSub.textContent = '共 ' + detail.messages.length + ' 轮 · 用户与助手的完整消息，以及每轮的检索、工具与模型消耗';
    const chTag = document.getElementById('conv-channel-tag');
    if (chTag) chTag.textContent = detail.channel;
    const traceSub = document.getElementById('conv-trace-sub');
    if (traceSub) traceSub.textContent = '从接收请求到返回响应的 ' + detail.trace.length + ' 个步骤，完整记录检索、模型推理与工具调用链路';
    const traceDur = document.getElementById('conv-trace-duration');
    if (traceDur) traceDur.textContent = 'Trace · ' + detail.duration;

    const thread = document.getElementById('conv-thread');
    if (thread) {
      thread.innerHTML = detail.messages.map(function (m) {
        const isUser = m.role === 'user';
        let chips = '';
        if (m.meta) {
          chips = '<div class="trace-chips">' + m.meta.split(' · ').map(function (part) {
            const ic = part.indexOf('检索') === 0 ? 'database' : (part.indexOf('工具') === 0 ? 'wrench' : (part.indexOf('模型') === 0 ? 'sparkles' : 'clock'));
            return '<span class="trace-chip">' + icon(ic) + esc(part) + '</span>';
          }).join('') + '</div>';
        }
        return '<div class="turn ' + (isUser ? 'turn--user' : 'turn--bot') + '">' +
          (isUser ? '<span class="avatar avatar--sm avatar--b">' + esc(detail.user.slice(0, 1)) + '</span>' : '<span class="avatar avatar--sm avatar--a">' + icon('bot') + '</span>') +
          '<div class="turn-body"><div class="turn-bubble">' + esc(m.content) + '</div>' +
            '<div class="turn-meta"><span>' + esc(isUser ? detail.user : detail.agent) + '</span><span>·</span><span>' + esc(m.time) + '</span></div>' +
            chips + '</div></div>';
      }).join('');
    }

    const traceEl = document.getElementById('conv-trace');
    if (traceEl) {
      traceEl.innerHTML = detail.trace.map(function (t, i) {
        const last = i === detail.trace.length - 1;
        let hits = '';
        if (t.hits) {
          hits = '<div class="trace-hits">' + t.hits.map(function (h) {
            return '<div class="hit-row"><span>' + esc(h.title) + '</span><progress class="meter meter--thin" value="' + Math.round(h.score * 100) + '" max="100"></progress><b>' + h.score.toFixed(2) + '</b></div>';
          }).join('') + '</div>';
        }
        return '<div class="trace-step' + (last ? ' trace-step--final' : '') + '"><span class="trace-marker">' + icon(t.icon) + '</span><div class="trace-main">' +
          '<div class="trace-head"><strong>' + esc(t.step) + '</strong><span class="trace-duration">' + esc(t.duration) + '</span><span class="trace-time">' + esc(t.time) + '</span></div>' +
          '<div class="trace-desc">' + esc(t.desc) + '</div>' +
          '<div class="trace-meta">' + t.meta.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' + hits + '</div></div>';
      }).join('');
    }

    const exportBtn = document.querySelector('[data-export-conv]');
    if (exportBtn) exportBtn.addEventListener('click', function () { UI.toast('已生成会话 ' + detail.id + ' 的导出文件（原型演示）', 'success'); });
    refreshPerms();
  };

  /* ===================== 用户管理 ===================== */
  window.PageInits['system-users'] = function () {
    let rows = DB.users.map(function (u) { return Object.assign({}, u); });
    let page = 1;
    const pageSize = 8;
    const els = {
      search: document.getElementById('user-search'),
      role: document.getElementById('user-role'),
      status: document.getElementById('user-status'),
      table: document.getElementById('user-table'),
      pager: document.getElementById('user-pagination'),
      count: document.getElementById('user-count')
    };
    if (!els.table) return;

    if (els.role) els.role.innerHTML = '<option value="">全部角色</option>' + DB.roles.map(function (r) { return '<option value="' + esc(r.code) + '">' + esc(r.name) + '</option>'; }).join('');

    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const role = els.role ? els.role.value : '';
      const st = els.status ? els.status.value : '';
      return rows.filter(function (u) {
        if (role && u.roleCodes.indexOf(role) === -1) return false;
        if (st && String(u.active) !== st) return false;
        if (q && (u.username + ' ' + u.name + ' ' + u.email + ' ' + roleNames(u.roleCodes).join(' ')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function roleCheckboxes(selected) {
      return DB.roles.map(function (r) {
        return '<label class="perm-check perm-check--loose"><input type="checkbox" value="' + esc(r.code) + '"' + (selected.indexOf(r.code) !== -1 ? ' checked' : '') + '><span class="perm-check-text"><strong>' + esc(r.name) + ' <code>' + esc(r.code) + '</code></strong><em>' + esc(r.desc) + '</em></span></label>';
      }).join('');
    }

    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 位用户';
      setStat('total', rows.length, '人');
      setStat('active', rows.filter(function (u) { return u.active; }).length, '人');
      setStat('disabled', rows.filter(function (u) { return !u.active; }).length, '人');
      setStat('admins', rows.filter(function (u) { return u.roleCodes.indexOf('admin') !== -1; }).length, '人');
      UI.table(els.table, {
        columns: [
          { label: '用户', render: function (u) {
            return '<div class="cell-entity">' + UI.avatar(u.name) + '<div class="entity-text"><div class="entity-name">' + esc(u.name) + ' <span class="muted fw-400">@' + esc(u.username) + '</span>' + (u.isSuperuser ? ' ' + UI.badge('超管', 'dark') : '') + '</div><div class="entity-sub">' + esc(u.email) + '</div></div></div>';
          } },
          { label: '角色', render: function (u) { return '<div class="tags">' + roleNames(u.roleCodes).map(function (n) { return '<span class="tag">' + esc(n) + '</span>'; }).join('') + '</div>'; } },
          { label: '状态', render: function (u) { return UI.badge(u.active ? '启用' : '已禁用', u.active ? 'success' : 'neutral'); } },
          { label: '最后登录', render: function (u) { return '<span class="nowrap">' + esc(u.lastLogin) + '</span>'; } },
          { label: '创建时间', render: function (u) { return '<span class="nowrap">' + esc(u.createdAt) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (u) {
            return '<div class="actions">' +
              '<button type="button" class="act" data-user-action="assign" data-id="' + u.id + '" data-permission="user:assign">' + icon('shield') + '<span>分配角色</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-user-action="delete" data-id="' + u.id + '" data-permission="user:delete"' + (u.username === 'admin' ? ' disabled title="内置管理员账号不可删除"' : ' title="删除用户" aria-label="删除 ' + esc(u.name) + '"') + '>' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: slice, compact: true, emptyTitle: '没有找到匹配的用户', emptyDesc: '调整关键词、角色或状态筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    function openAssign(u) {
      const m = UI.openModal({
        title: '分配角色 · ' + u.name, subtitle: '用户权限为所有已分配角色权限的并集，保存后下一次请求立即生效',
        size: 'md',
        body: '<div class="callout callout--quiet callout--mb">' + icon('info') + '<span>加载角色列表需要 <code class="code-inline">role:list</code> 权限；请确保使用 <code class="code-inline">user:assign</code> 的角色同时拥有该权限。</span></div>' +
          '<div class="perm-check-grid perm-check-grid--sm">' + roleCheckboxes(u.roleCodes) + '</div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-assign-user-ok>保存角色</button>'
      });
      m.el.querySelector('[data-assign-user-ok]').addEventListener('click', function () {
        const checked = Array.prototype.slice.call(m.el.querySelectorAll('.perm-check input:checked')).map(function (i) { return i.value; });
        if (!checked.length) { UI.toast('至少为用户分配一个角色', 'warn'); return; }
        if (u.username === 'admin') {
          // 演示账号保持管理员角色
          if (checked.indexOf('admin') === -1) { UI.toast('内置管理员账号必须保留 admin 角色', 'warn'); return; }
        }
        u.roleCodes = checked;
        UI.closeModal(); UI.toast('已更新「' + u.name + '」的角色：' + roleNames(checked).join('、'), 'success');
        render();
      });
    }

    function openCreate() {
      const m = UI.openModal({
        title: '新建用户', subtitle: '创建账号并分配初始角色，初始密码建议由用户首次登录后修改',
        size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="new-user-name">姓名 <span class="req">*</span></label><input class="input" id="new-user-name" placeholder="例如：林知夏"></div>' +
          '<div><label class="label" for="new-user-username">用户名 <span class="req">*</span></label><input class="input" id="new-user-username" placeholder="例如：lin.zhixia"></div>' +
          '<div class="form-row--full"><label class="label" for="new-user-email">邮箱</label><input class="input" id="new-user-email" type="email" placeholder="name@chenguang.ai"></div>' +
          '<div class="form-row--full"><label class="label" for="new-user-password">初始密码</label><input class="input" id="new-user-password" type="text" value="123456"><div class="hint">演示环境默认初始密码为 123456</div></div>' +
          '<div class="form-row--full"><label class="label">角色</label><div class="perm-check-grid perm-check-grid--xs">' + roleCheckboxes(['operator']) + '</div></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-create-user-ok>创建用户</button>'
      });
      m.el.querySelector('[data-create-user-ok]').addEventListener('click', function () {
        const name = m.el.querySelector('#new-user-name').value.trim();
        const username = m.el.querySelector('#new-user-username').value.trim();
        const email = m.el.querySelector('#new-user-email').value.trim() || username + '@chenguang.ai';
        const codes = Array.prototype.slice.call(m.el.querySelectorAll('.perm-check input:checked')).map(function (i) { return i.value; });
        if (!name || !username) { UI.toast('请填写姓名与用户名', 'warn'); return; }
        if (!codes.length) { UI.toast('至少分配一个角色', 'warn'); return; }
        rows.unshift({ id: Date.now(), username: username, name: name, email: email, roleCodes: codes, isSuperuser: codes.indexOf('admin') !== -1, active: true, lastLogin: '尚未登录', createdAt: '2026-12-18 10:32' });
        UI.closeModal(); UI.toast('已创建用户「' + name + '」', 'success'); render();
      });
    }

    els.table.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-user-action]');
      if (!btn) return;
      const u = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!u) return;
      if (btn.dataset.userAction === 'assign') openAssign(u);
      else if (btn.dataset.userAction === 'delete') {
        if (u.username === 'admin') return;
        UI.confirm({ title: '删除用户「' + u.name + '」？', message: '删除后该账号将无法登录，其角色绑定会一并解除，历史操作日志仍会保留。', detail: '用户名 @' + u.username + ' · 角色：' + roleNames(u.roleCodes).join('、'), confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== u.id; }); UI.toast('已删除用户「' + u.name + '」', 'success'); render(); } });
      }
    });
    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (els.role) els.role.addEventListener('change', function () { page = 1; render(); });
    if (els.status) els.status.addEventListener('change', function () { page = 1; render(); });
    const createBtn = document.getElementById('create-user-btn');
    if (createBtn) createBtn.addEventListener('click', openCreate);
    render();
  };

  /* ===================== 角色管理 ===================== */
  window.PageInits['system-roles'] = function () {
    let rows = DB.roles.map(function (r) { return Object.assign({}, r, { permissions: r.permissions.slice() }); });
    const tableEl = document.getElementById('role-table');
    if (!tableEl) return;

    function userCount(role) {
      return DB.users.filter(function (u) { return u.roleCodes.indexOf(role.code) !== -1; }).length;
    }

    function render() {
      UI.table(tableEl, {
        columns: [
          { label: '角色', render: function (r) {
            return '<div class="cell-entity"><span class="entity-icon' + (r.builtin ? '' : ' entity-icon--teal') + '">' + icon(r.builtin ? 'shield' : 'users') + '</span><div class="entity-text"><div class="entity-name">' + esc(r.name) + (r.builtin ? ' ' + UI.badge('内置', 'info') : '') + '</div><div class="entity-sub mono">' + esc(r.code) + '</div></div></div>';
          } },
          { label: '描述', render: function (r) { return '<span class="clamp-2 clamp-w-300">' + esc(r.desc) + '</span>'; } },
          { label: '权限', render: function (r) {
            if (r.permissions.indexOf('*') !== -1) return '<span class="code-chip">*</span> <span class="muted small">全部权限（46 项）</span>';
            return '<span class="num">' + r.permissions.length + ' 项</span> <span class="muted small">' + esc(r.permissions.slice(0, 2).map(function (c) { return c.split(':')[0]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(' / ')) + (r.permissions.length > 2 ? ' …' : '') + '</span>';
          } },
          { label: '关联用户', className: 'td-right', render: function (r) { return '<span class="num">' + userCount(r) + '</span>'; } },
          { label: '更新时间', render: function (r) { return '<span class="nowrap">' + esc(r.updatedAt) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (r) {
            return '<div class="actions">' +
              '<button type="button" class="act" data-role-action="edit" data-id="' + r.id + '" data-permission="role:update">' + icon('pencil') + '<span>编辑</span></button>' +
              '<button type="button" class="act act--primary" data-role-action="assign" data-id="' + r.id + '" data-permission="role:assign">' + icon('key-round') + '<span>分配权限</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-role-action="delete" data-id="' + r.id + '" data-permission="role:delete"' + (r.builtin ? ' disabled title="内置角色不可删除"' : ' title="删除角色" aria-label="删除 ' + esc(r.name) + '"') + '>' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: rows, compact: true
      });
      refreshPerms();
    }

    function openEdit(role) {
      const m = UI.openModal({
        title: '编辑角色 · ' + role.name, size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="edit-role-name">角色名称</label><input class="input" id="edit-role-name" value="' + esc(role.name) + '"></div><div><label class="label" for="edit-role-code">角色编码</label><input class="input mono" id="edit-role-code" value="' + esc(role.code) + '"' + (role.builtin ? ' readonly' : '') + '></div>' +
          '<div class="form-row--full"><label class="label" for="edit-role-desc">描述</label><textarea class="textarea" id="edit-role-desc" rows="3">' + esc(role.desc) + '</textarea></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-role>保存修改</button>'
      });
      m.el.querySelector('[data-save-role]').addEventListener('click', function () {
        role.name = m.el.querySelector('#edit-role-name').value.trim() || role.name;
        role.desc = m.el.querySelector('#edit-role-desc').value.trim() || role.desc;
        role.updatedAt = '2026-12-18 10:36';
        UI.closeModal(); UI.toast('已保存角色「' + role.name + '」', 'success'); render();
      });
    }

    function openPermissions(role) {
      const wildcard = role.permissions.indexOf('*') !== -1;
      const modules = [];
      DB.permissions.forEach(function (p) {
        let m = modules.find(function (x) { return x.key === p.module; });
        if (!m) { m = { key: p.module, name: p.moduleName, items: [] }; modules.push(m); }
        m.items.push(p);
      });
      const total = wildcard ? DB.permissions.length : DB.permissions.filter(function (p) { return p.code !== '*'; }).length;
      const selected = new Set(wildcard ? DB.permissions.map(function (p) { return p.code; }) : role.permissions.filter(function (c) { return c !== '*'; }));
      const body = '<div class="callout callout--quiet callout--mb">' + icon('info') + '<span>' + (wildcard ? '内置 <code class="code-inline">admin</code> 角色绑定通配权限 <code class="code-inline">*</code>，每次启动会由种子数据同步覆盖；如需定制权限，请新建自定义角色。' : (role.builtin ? '内置角色由种子数据管理：每次执行 init_data.py 或启动引导都会将权限绑定重置为定义值。如需长期定制，建议新建自定义角色。' : '加载权限清单需要 <code class="code-inline">permission:list</code> 权限；保存后该角色的用户下一次请求即按新权限判定。')) + '</span></div>' +
        '<div class="perm-select-all"><label class="checkbox"><input type="checkbox" data-perm-all' + (wildcard ? ' checked disabled' : '') + '><strong>' + (wildcard ? '全选全部权限' : '全选全部可分配权限') + '</strong></label><span class="count" data-perm-count>' + (wildcard ? '通配 * · 全部 ' + total + ' 项' : selected.size + ' / ' + total + ' 项') + '</span></div>' +
        '<div class="perm-check-grid">' + modules.map(function (m) {
          return '<div class="perm-module"><div class="perm-module-head"><span class="text-ink">' + esc(m.name) + '</span><span>' + m.items.length + ' 项</span></div><div class="perm-checks">' + m.items.map(function (p) {
            const wildcardItem = p.code === '*';
            const locked = wildcard || wildcardItem;
            const on = selected.has(p.code);
            const desc = wildcardItem && !wildcard ? '通配权限仅内置 admin 角色可用，非 admin 角色不可勾选' : p.desc;
            return '<label class="perm-check"><input type="checkbox" value="' + esc(p.code) + '"' + (on ? ' checked' : '') + (locked ? ' disabled' : '') + '><span class="perm-check-text"><strong>' + esc(p.name) + '</strong><code>' + esc(p.code) + '</code><em>' + esc(desc) + '</em></span></label>';
          }).join('') + '</div></div>';
        }).join('') + '</div>';
      const m = UI.openModal({
        title: '分配权限 · ' + role.name + '（' + role.code + '）',
        subtitle: wildcard ? '权限按模块分组展示；通配角色只读查看，共 ' + total + ' 项权限' : '权限按模块分组展示，勾选后点击保存；可分配 ' + total + ' 项权限（通配 * 仅内置 admin 角色可用）',
        size: 'xl', body: body,
        footer: wildcard
          ? '<button type="button" class="btn btn--primary" data-modal-close>知道了</button>'
          : '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-perms>' + icon('check') + '<span>保存权限</span></button>'
      });
      if (wildcard) return;
      const boxes = Array.prototype.slice.call(m.el.querySelectorAll('.perm-check input:not(:disabled)'));
      const all = m.el.querySelector('[data-perm-all]');
      const count = m.el.querySelector('[data-perm-count]');
      function update() {
        const n = boxes.filter(function (b) { return b.checked; }).length;
        count.textContent = n + ' / ' + total + ' 项';
        all.checked = n === total;
        all.indeterminate = n > 0 && n < total;
      }
      boxes.forEach(function (b) { b.addEventListener('change', update); });
      all.addEventListener('change', function () { boxes.forEach(function (b) { b.checked = all.checked; }); update(); });
      update();
      const saveBtn = m.el.querySelector('[data-save-perms]');
      saveBtn.addEventListener('click', function () {
        const codes = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
        if (!codes.length) { UI.toast('至少选择一项权限，或保留角色为空作为只读占位', 'warn'); return; }
        role.permissions = codes;
        role.updatedAt = '2026-12-18 10:40';
        UI.closeModal();
        UI.toast('已保存「' + role.name + '」的 ' + codes.length + ' 项权限', 'success');
        render();
      });
    }

    function openCreate() {
      const m = UI.openModal({
        title: '新建角色', subtitle: '创建自定义角色后，再为角色分配权限', size: 'md',
        body: '<div class="form-grid"><div><label class="label" for="new-role-name">角色名称 <span class="req">*</span></label><input class="input" id="new-role-name" placeholder="例如：客服主管"></div>' +
          '<div><label class="label" for="new-role-code">角色编码 <span class="req">*</span></label><input class="input mono" id="new-role-code" placeholder="例如：cs_lead"></div>' +
          '<div class="form-row--full"><label class="label" for="new-role-desc">描述</label><textarea class="textarea" id="new-role-desc" rows="3" placeholder="说明该角色的职责与适用范围"></textarea></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-create-role-ok>创建角色</button>'
      });
      m.el.querySelector('[data-create-role-ok]').addEventListener('click', function () {
        const name = m.el.querySelector('#new-role-name').value.trim();
        const code = m.el.querySelector('#new-role-code').value.trim();
        if (!name || !code) { UI.toast('请填写角色名称与编码', 'warn'); return; }
        rows.push({ id: Date.now(), code: code, name: name, builtin: false, desc: m.el.querySelector('#new-role-desc').value.trim() || '自定义角色', permissions: [], updatedAt: '2026-12-18 10:42' });
        UI.closeModal(); UI.toast('已创建角色「' + name + '」，请继续为它分配权限', 'success'); render();
      });
    }

    tableEl.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-role-action]');
      if (!btn) return;
      const role = rows.find(function (r) { return r.id === Number(btn.dataset.id); });
      if (!role) return;
      const act = btn.dataset.roleAction;
      if (act === 'edit') openEdit(role);
      else if (act === 'assign') openPermissions(role);
      else if (act === 'delete') {
        if (role.builtin) return;
        UI.confirm({ title: '删除角色「' + role.name + '」？', message: '删除后，关联该角色的用户将失去由它授予的权限，请先确认并调整用户角色。', detail: '角色编码 ' + role.code + ' · 关联 ' + userCount(role) + ' 位用户', confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (r) { return r.id !== role.id; }); UI.toast('已删除角色「' + role.name + '」', 'success'); render(); } });
      }
    });
    const createBtn = document.getElementById('create-role-btn');
    if (createBtn) createBtn.addEventListener('click', openCreate);
    render();
  };

  /* ===================== 权限管理 ===================== */
  window.PageInits['system-permissions'] = function () {
    let rows = DB.permissions.map(function (p) { return Object.assign({}, p); });
    let page = 1;
    const pageSize = 8;
    let moduleFilter = 'all';
    const els = {
      search: document.getElementById('perm-search'),
      tabs: document.getElementById('perm-module-tabs'),
      table: document.getElementById('perm-table'),
      pager: document.getElementById('perm-pagination'),
      count: document.getElementById('perm-count')
    };
    if (!els.table) return;
    const modules = [];
    rows.forEach(function (p) { if (!modules.find(function (m) { return m.key === p.module; })) modules.push({ key: p.module, name: p.moduleName }); });

    function renderTabs() {
      if (!els.tabs) return;
      els.tabs.innerHTML = '<button type="button" class="chip' + (moduleFilter === 'all' ? ' is-active' : '') + '" data-module="all">全部<span class="chip-count">' + rows.length + '</span></button>' +
        modules.map(function (m) {
          const n = rows.filter(function (p) { return p.module === m.key; }).length;
          return '<button type="button" class="chip' + (moduleFilter === m.key ? ' is-active' : '') + '" data-module="' + esc(m.key) + '">' + esc(m.name) + '<span class="chip-count">' + n + '</span></button>';
        }).join('');
    }

    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      return rows.filter(function (p) {
        if (moduleFilter !== 'all' && p.module !== moduleFilter) return false;
        if (q && (p.code + ' ' + p.name + ' ' + p.desc + ' ' + p.moduleName).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function render() {
      renderTabs();
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 项权限';
      const wildcardCount = rows.filter(function (p) { return p.code === '*'; }).length;
      const systemCount = rows.filter(function (p) { return ['user', 'role', 'permission'].indexOf(p.module) !== -1; }).length;
      setStat('total', rows.length, '项');
      setStat('system', systemCount, '项');
      setStat('business', rows.length - systemCount - wildcardCount, '项');
      setStat('wildcard', wildcardCount, '项');
      UI.table(els.table, {
        columns: [
          { label: '权限名称', render: function (p) { return '<div class="entity-name">' + esc(p.name) + '</div>'; } },
          { label: '权限码', render: function (p) { return '<span class="code-chip">' + esc(p.code) + '</span>'; } },
          { label: '所属模块', render: function (p) { return '<span class="tag">' + esc(p.moduleName) + '</span>'; } },
          { label: '描述', render: function (p) { return '<span class="clamp-2 clamp-w-360">' + esc(p.desc) + '</span>'; } },
          { label: '创建时间', render: function (p) { return '<span class="nowrap">' + esc(p.createdAt) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (p) {
            return '<div class="actions">' +
              '<button type="button" class="act" data-perm-action="edit" data-id="' + p.id + '" data-permission="permission:update">' + icon('pencil') + '<span>编辑</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-perm-action="delete" data-id="' + p.id + '" data-permission="permission:delete"' + (p.code === '*' ? ' disabled title="通配权限不可删除"' : ' title="删除权限" aria-label="删除 ' + esc(p.name) + '"') + '>' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: slice, compact: true, emptyTitle: '没有找到匹配的权限', emptyDesc: '调整关键词或模块筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }

    function openForm(p) {
      const edit = !!p;
      const m = UI.openModal({
        title: edit ? '编辑权限 · ' + p.name : '新建权限', subtitle: '权限码采用「模块:动作」两段式小写格式，支持 模块:* 与 * 通配',
        size: 'md',
        body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="perm-code">权限码 <span class="req">*</span></label><input class="input mono" id="perm-code" placeholder="例如：agent:create" value="' + (edit ? esc(p.code) : '') + '"' + (edit ? ' readonly' : '') + '>' + (edit ? '<div class="hint">权限码创建后不可修改，与后端 PermissionUpdate 约束保持一致。</div>' : '<div class="hint">仅创建时可填写，需符合 模块:动作 格式。</div>') + '</div>' +
          '<div><label class="label" for="perm-name">权限名称 <span class="req">*</span></label><input class="input" id="perm-name" value="' + (edit ? esc(p.name) : '') + '" placeholder="例如：新建 Agent"></div>' +
          '<div><label class="label" for="perm-module">所属模块</label><div class="select-wrap select-wrap--block"><select class="select" id="perm-module"' + (edit ? ' disabled' : '') + '>' + modules.map(function (x) { return '<option value="' + esc(x.key) + '"' + (edit && p.module === x.key ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div class="form-row--full"><label class="label" for="perm-desc">描述</label><textarea class="textarea" id="perm-desc" rows="2">' + (edit ? esc(p.desc) : '') + '</textarea></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-perm>保存</button>'
      });
      m.el.querySelector('[data-save-perm]').addEventListener('click', function () {
        const code = m.el.querySelector('#perm-code').value.trim();
        const name = m.el.querySelector('#perm-name').value.trim();
        if (!edit && !/^[a-z0-9_]+:[a-z0-9_*]+$|^\*$/.test(code)) { UI.toast('权限码格式应为 模块:动作（小写字母/数字/下划线）', 'warn'); return; }
        if (!name) { UI.toast('请填写权限名称', 'warn'); return; }
        if (edit) {
          p.name = name; p.desc = m.el.querySelector('#perm-desc').value.trim();
          UI.closeModal(); UI.toast('已保存权限「' + name + '」', 'success'); render();
        } else {
          const mod = m.el.querySelector('#perm-module').value;
          const modName = (modules.find(function (x) { return x.key === mod; }) || {}).name || mod;
          rows.push({ id: Date.now(), module: mod, moduleName: modName, code: code, name: name, desc: m.el.querySelector('#perm-desc').value.trim() || '自定义权限', createdAt: '2026-12-18' });
          UI.closeModal(); UI.toast('已创建权限「' + name + '」', 'success'); render();
        }
      });
    }

    if (els.tabs) els.tabs.addEventListener('click', function (e) {
      const chip = e.target.closest('[data-module]');
      if (!chip) return;
      moduleFilter = chip.dataset.module; page = 1; render();
    });
    els.table.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-perm-action]');
      if (!btn) return;
      const p = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!p) return;
      if (btn.dataset.permAction === 'edit') openForm(p);
      else if (btn.dataset.permAction === 'delete') {
        if (p.code === '*') return;
        UI.confirm({ title: '删除权限「' + p.name + '」？', message: '删除后，已绑定该权限的角色将立即失去对应能力。', detail: '权限码 ' + p.code + ' · 所属模块 ' + p.moduleName, confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== p.id; }); UI.toast('已删除权限「' + p.name + '」', 'success'); render(); } });
      }
    });
    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    const createBtn = document.getElementById('create-perm-btn');
    if (createBtn) createBtn.addEventListener('click', function () { openForm(null); });
    render();
  };

  /* ===================== API 密钥 ===================== */
  window.PageInits['system-api-keys'] = function () {
    let rows = DB.apiKeys.map(function (k) { return Object.assign({}, k, { scopes: k.scopes.slice() }); });
    const tableEl = document.getElementById('apikey-table');
    if (!tableEl) return;

    function render() {
      setStat('total', rows.length, '个');
      setStat('active', rows.filter(function (k) { return k.active; }).length, '个');
      setStat('calls', UI.num(rows.reduce(function (s, k) { return s + (k.calls || 0); }, 0)), '次');
      setStat('revoked', rows.filter(function (k) { return !k.active; }).length, '个');
      UI.table(tableEl, {
        columns: [
          { label: '名称', render: function (k) {
            return '<div class="cell-entity"><span class="entity-icon' + (k.active ? '' : ' entity-icon--slate') + '">' + icon('key-round') + '</span><div class="entity-text"><div class="entity-name">' + esc(k.name) + '</div><div class="entity-sub">' + esc(k.owner) + ' · 创建于 ' + esc(k.createdAt) + '</div></div></div>';
          } },
          { label: '密钥', render: function (k) {
            return '<span class="code-chip">' + esc(k.prefix) + '••••' + esc(k.last4) + '</span> <button type="button" class="act act--icon" data-key-action="copy" data-id="' + k.id + '" title="复制密钥前缀" aria-label="复制密钥">' + icon('copy') + '</button>';
          } },
          { label: '权限范围', render: function (k) { return '<div class="scope-tags">' + k.scopes.map(function (s) { return '<span class="tag">' + esc(s) + '</span>'; }).join('') + '</div>'; } },
          { label: '速率限制', render: function (k) { return '<span class="nowrap">' + esc(k.rateLimit) + '</span>'; } },
          { label: '调用次数', className: 'td-right', render: function (k) { return '<span class="num">' + UI.num(k.calls) + '</span>'; } },
          { label: '状态', render: function (k) { return UI.badge(k.statusLabel, k.active ? 'success' : 'neutral'); } },
          { label: '最近使用', render: function (k) { return '<span class="nowrap">' + esc(k.lastUsed) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (k) {
            return '<div class="actions">' +
              (k.active ? '<button type="button" class="act" data-key-action="rotate" data-id="' + k.id + '">' + icon('refresh') + '<span>轮换</span></button><button type="button" class="act act--danger" data-key-action="revoke" data-id="' + k.id + '">' + icon('x-circle') + '<span>吊销</span></button>' : '<span class="muted small">已吊销</span>') +
            '</div>';
          } }
        ],
        rows: rows, compact: true
      });
    }

    tableEl.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-key-action]');
      if (!btn) return;
      const k = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!k) return;
      const act = btn.dataset.keyAction;
      if (act === 'copy') { UI.copyText(k.prefix + '••••' + k.last4); return; }
      if (act === 'rotate') {
        UI.confirm({ title: '轮换密钥「' + k.name + '」？', message: '轮换后旧密钥立即失效，请及时更新使用该密钥的集成配置。', detail: '新密钥仅会在轮换成功后展示一次。', confirmText: '确认轮换', confirmClass: 'btn--primary', icon: 'refresh', onConfirm: function () {
          k.last4 = Math.random().toString(16).slice(2, 6);
          k.lastUsed = '刚刚';
          UI.toast('已轮换密钥「' + k.name + '」，请更新集成配置', 'success');
          render();
        } });
      } else if (act === 'revoke') {
        UI.confirm({ title: '吊销密钥「' + k.name + '」？', message: '吊销后，使用该密钥的接口调用将立即返回 401，且无法恢复。', detail: '累计调用 ' + UI.num(k.calls) + ' 次 · 最近使用 ' + k.lastUsed, confirmText: '确认吊销', onConfirm: function () { k.active = false; k.statusLabel = '已吊销'; UI.toast('已吊销密钥「' + k.name + '」', 'success'); render(); } });
      }
    });

    const createBtn = document.getElementById('create-key-btn');
    if (createBtn) createBtn.addEventListener('click', function () {
      const m = UI.openModal({
        title: '创建 API 密钥', subtitle: '密钥仅在创建成功后完整展示一次，请妥善保存', size: 'md',
        body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="new-key-name">密钥名称 <span class="req">*</span></label><input class="input" id="new-key-name" placeholder="例如：生产环境 · 客服集成"></div>' +
          '<div><label class="label" for="new-key-limit">速率限制</label><div class="select-wrap select-wrap--block"><select class="select" id="new-key-limit"><option>60 次/分钟</option><option>30 次/分钟</option><option>20 次/分钟</option><option>10 次/分钟</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="new-key-scope">权限范围</label><div class="select-wrap select-wrap--block"><select class="select" id="new-key-scope"><option>对话调用 + 知识库检索</option><option>对话日志只读 + 统计只读</option><option>对话调用 + 工单创建</option></select><span class="select-caret">' + icon('chevron-down') + '</span></div></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-create-key-ok>' + icon('key-round') + '<span>生成密钥</span></button>'
      });
      m.el.querySelector('[data-create-key-ok]').addEventListener('click', function () {
        const name = m.el.querySelector('#new-key-name').value.trim();
        if (!name) { UI.toast('请填写密钥名称', 'warn'); return; }
        // 关闭弹窗前读取所选速率限制与权限范围
        const rateLimit = m.el.querySelector('#new-key-limit').value;
        const scopeText = m.el.querySelector('#new-key-scope').value;
        const scopeMap = {
          '对话调用 + 知识库检索': ['对话调用', '知识库检索'],
          '对话日志只读 + 统计只读': ['对话日志只读', '统计只读'],
          '对话调用 + 工单创建': ['对话调用', '工单创建']
        };
        const scopes = scopeMap[scopeText] || ['对话调用', '知识库检索'];
        const full = 'ck_live_' + Math.random().toString(16).slice(2, 6) + '••••' + Math.random().toString(16).slice(2, 6);
        UI.closeModal();
        UI.openModal({
          title: '密钥已创建', subtitle: '请立即复制并妥善保存，关闭后将不再完整展示', size: 'md',
          body: '<div class="callout callout--warn callout--mb">' + icon('alert-triangle') + '<span><strong>安全提示：</strong>密钥等同于调用凭证，请勿提交到代码仓库或公开渠道。</span></div><div class="code-block code-block--wrap">' + esc(full) + '</div>',
          footer: '<button type="button" class="btn btn--outline" data-copy="' + esc(full) + '">' + icon('copy') + '<span>复制密钥</span></button><button type="button" class="btn btn--primary" data-modal-close>我已保存</button>'
        });
        rows.unshift({ id: Date.now(), name: name, prefix: full.slice(0, 12), last4: full.slice(-4), scopes: scopes, rateLimit: rateLimit, calls: 0, active: true, statusLabel: '生效中', createdAt: '2026-12-18 10:45', lastUsed: '尚未使用', owner: '管理员' });
        UI.toast('已创建 API 密钥「' + name + '」', 'success');
        render();
      });
    });
    render();
  };

  /* ===================== 审计日志 ===================== */
  window.PageInits['system-audit'] = function () {
    let rows = DB.auditLogs.slice();
    let page = 1;
    const pageSize = 9;
    const els = {
      search: document.getElementById('audit-search'),
      module: document.getElementById('audit-module'),
      result: document.getElementById('audit-result'),
      table: document.getElementById('audit-table'),
      pager: document.getElementById('audit-pagination'),
      count: document.getElementById('audit-count')
    };
    if (!els.table) return;
    if (els.module) {
      const mods = [];
      rows.forEach(function (r) { if (mods.indexOf(r.module) === -1) mods.push(r.module); });
      els.module.innerHTML = '<option value="">全部模块</option>' + mods.map(function (m) { return '<option>' + esc(m) + '</option>'; }).join('');
    }
    function filtered() {
      const q = (els.search && els.search.value || '').trim().toLowerCase();
      const mod = els.module ? els.module.value : '';
      const res = els.result ? els.result.value : '';
      return rows.filter(function (r) {
        if (mod && r.module !== mod) return false;
        if (res && r.result !== res) return false;
        if (q && (r.user + ' ' + r.action + ' ' + r.module + ' ' + r.target + ' ' + r.ip).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }
    function render() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / pageSize));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      if (els.count) els.count.textContent = '共 ' + list.length + ' 条记录';
      UI.table(els.table, {
        columns: [
          { label: '时间', render: function (r) { return '<span class="mono nowrap">' + esc(r.time) + '</span>'; } },
          { label: '操作人', render: function (r) { return '<div class="cell-entity">' + UI.avatar(r.user) + '<span class="entity-name">' + esc(r.user) + '</span></div>'; } },
          { label: '操作', render: function (r) { return '<span class="audit-action">' + esc(r.action) + '</span>'; } },
          { label: '模块', render: function (r) { return '<span class="tag">' + esc(r.module) + '</span>'; } },
          { label: '对象', render: function (r) { return '<span class="audit-target">' + esc(r.target) + '</span>'; } },
          { label: 'IP 地址', render: function (r) { return '<span class="mono">' + esc(r.ip) + '</span>'; } },
          { label: '结果', render: function (r) { return UI.badge(r.result, r.result === '成功' ? 'success' : 'failed'); } }
        ],
        rows: slice, compact: true, emptyTitle: '没有找到匹配的审计记录', emptyDesc: '调整关键词、模块或结果筛选'
      });
      UI.pagination(els.pager, { total: list.length, page: page, pageSize: pageSize, onChange: function (p) { page = p; render(); } });
      refreshPerms();
    }
    if (els.search) els.search.addEventListener('input', UI.debounce(function () { page = 1; render(); }, 180));
    if (els.module) els.module.addEventListener('change', function () { page = 1; render(); });
    if (els.result) els.result.addEventListener('change', function () { page = 1; render(); });
    render();
  };

  /* ===================== 告警规则 ===================== */
  window.PageInits['system-alerts'] = function () {
    let rows = DB.alerts.map(function (a) { return Object.assign({}, a, { channels: a.channels.slice() }); });
    const tableEl = document.getElementById('alert-table');
    if (!tableEl) return;

    function render() {
      const firing = rows.filter(function (a) { return a.status === 'firing'; });
      setStat('total', rows.length, '条');
      setStat('firing', firing.length, '条');
      setStat('ok', rows.filter(function (a) { return a.status === 'ok'; }).length, '条');
      setStat('muted', rows.filter(function (a) { return a.status === 'muted'; }).length, '条');
      const callout = document.getElementById('alert-firing-callout');
      if (callout) {
        if (firing.length) {
          callout.className = 'callout callout--warn role-callout';
          callout.innerHTML = UI.icon('alert-triangle') + '<span><strong>' + firing.length + ' 条规则正在触发中：</strong>' + firing.map(function (a) { return '「' + esc(a.name) + '」（' + esc(a.metric) + ' ' + esc(a.operator) + ' ' + esc(a.threshold) + '，最近触发 ' + esc(a.lastTriggered) + '）'; }).join('，') + '。通知已通过企业微信发送给值班人员。</span>';
        } else {
          callout.className = 'callout callout--info role-callout';
          callout.innerHTML = UI.icon('check-circle') + '<span><strong>当前没有触发中的告警规则。</strong>全部规则均处于正常或已静默状态。</span>';
        }
      }
      UI.table(tableEl, {
        columns: [
          { label: '规则名称', render: function (a) {
            return '<div class="entity-text"><div class="entity-name">' + esc(a.name) + '</div><div class="entity-sub">' + esc(a.desc) + '</div></div>';
          } },
          { label: '触发条件', render: function (a) {
            return '<div class="alert-cond"><strong>' + esc(a.metric) + ' ' + esc(a.operator) + ' ' + esc(a.threshold) + '</strong><span>' + esc(a.duration) + '</span></div>';
          } },
          { label: '监控对象', render: function (a) { return '<span class="nowrap">' + esc(a.target) + '</span>'; } },
          { label: '状态', render: function (a) { return UI.badge(a.statusLabel, a.status === 'firing' ? 'warning' : (a.status === 'muted' ? 'neutral' : 'success')); } },
          { label: '通知渠道', render: function (a) { return '<div class="channel-tags">' + a.channels.map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join('') + '</div>'; } },
          { label: '最近触发', render: function (a) { return '<span class="nowrap">' + esc(a.lastTriggered) + '</span>'; } },
          { label: '操作', className: 'col-actions', render: function (a) {
            const muted = a.status === 'muted';
            return '<div class="actions">' +
              '<button type="button" class="act' + (a.status === 'firing' ? ' act--warn' : '') + '" data-alert-action="toggle" data-id="' + a.id + '">' + icon(muted ? 'bell' : 'minus') + '<span>' + (muted ? '恢复' : '静默') + '</span></button>' +
              '<button type="button" class="act" data-alert-action="edit" data-id="' + a.id + '">' + icon('pencil') + '<span>编辑</span></button>' +
              '<button type="button" class="act act--icon act--danger" data-alert-action="delete" data-id="' + a.id + '" title="删除规则" aria-label="删除 ' + esc(a.name) + '">' + icon('trash') + '</button>' +
            '</div>';
          } }
        ],
        rows: rows, compact: true
      });
    }

    function openForm(rule) {
      const edit = !!rule;
      const r = rule || { name: '', metric: '模型调用失败率', operator: '大于', threshold: '', duration: '持续 5 分钟', target: '全部模型', channels: ['企业微信'] };
      const m = UI.openModal({
        title: edit ? '编辑告警规则 · ' + r.name : '新建告警规则', size: 'md',
        body: '<div class="form-grid"><div class="form-row--full"><label class="label" for="alert-name">规则名称 <span class="req">*</span></label><input class="input" id="alert-name" value="' + esc(r.name) + '" placeholder="例如：模型调用失败率异常"></div>' +
          '<div><label class="label" for="alert-metric">监控指标</label><div class="select-wrap select-wrap--block"><select class="select" id="alert-metric">' + ['模型调用失败率', 'P95 响应延迟', '失败文档数', '当日估算费用', 'Token 日环比', '连接测试结果'].map(function (x) { return '<option' + (r.metric === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="alert-operator">比较方式</label><div class="select-wrap select-wrap--block"><select class="select" id="alert-operator">' + ['大于', '大于等于', '连续失败'].map(function (x) { return '<option' + (r.operator === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select><span class="select-caret">' + icon('chevron-down') + '</span></div></div>' +
          '<div><label class="label" for="alert-threshold">阈值 <span class="req">*</span></label><input class="input" id="alert-threshold" value="' + esc(r.threshold) + '" placeholder="例如：5%"></div>' +
          '<div><label class="label" for="alert-duration">持续时间</label><input class="input" id="alert-duration" value="' + esc(r.duration) + '"></div>' +
          '<div class="form-row--full"><label class="label" for="alert-target">监控对象</label><input class="input" id="alert-target" value="' + esc(r.target) + '"></div>' +
          '<div class="form-row--full"><label class="label">通知渠道</label><div class="chip-row"><label class="checkbox"><input type="checkbox" value="企业微信"' + (r.channels.indexOf('企业微信') !== -1 ? ' checked' : '') + '>企业微信</label><label class="checkbox"><input type="checkbox" value="邮件"' + (r.channels.indexOf('邮件') !== -1 ? ' checked' : '') + '>邮件</label><label class="checkbox"><input type="checkbox" value="短信"' + (r.channels.indexOf('短信') !== -1 ? ' checked' : '') + '>短信</label></div></div></div>',
        footer: '<button type="button" class="btn btn--outline" data-modal-close>取消</button><button type="button" class="btn btn--primary" data-save-alert>' + icon('check') + '<span>' + (edit ? '保存修改' : '创建规则') + '</span></button>'
      });
      m.el.querySelector('[data-save-alert]').addEventListener('click', function () {
        const name = m.el.querySelector('#alert-name').value.trim();
        const threshold = m.el.querySelector('#alert-threshold').value.trim();
        if (!name || !threshold) { UI.toast('请填写规则名称与阈值', 'warn'); return; }
        const channels = Array.prototype.slice.call(m.el.querySelectorAll('.chip-row input:checked')).map(function (i) { return i.value; });
        if (!channels.length) { UI.toast('至少选择一个通知渠道', 'warn'); return; }
        if (edit) {
          rule.name = name; rule.metric = m.el.querySelector('#alert-metric').value; rule.operator = m.el.querySelector('#alert-operator').value; rule.threshold = threshold; rule.duration = m.el.querySelector('#alert-duration').value; rule.target = m.el.querySelector('#alert-target').value; rule.channels = channels;
          UI.toast('已保存告警规则「' + name + '」', 'success');
        } else {
          rows.unshift({ id: Date.now(), name: name, metric: m.el.querySelector('#alert-metric').value, operator: m.el.querySelector('#alert-operator').value, threshold: threshold, duration: m.el.querySelector('#alert-duration').value, target: m.el.querySelector('#alert-target').value, status: 'ok', statusLabel: '正常', channels: channels, lastTriggered: '尚未触发', desc: '新建规则，等待下一次指标评估。' });
          UI.toast('已创建告警规则「' + name + '」', 'success');
        }
        UI.closeModal(); render();
      });
    }

    tableEl.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-alert-action]');
      if (!btn) return;
      const a = rows.find(function (x) { return x.id === Number(btn.dataset.id); });
      if (!a) return;
      const act = btn.dataset.alertAction;
      if (act === 'toggle') {
        if (a.status === 'muted') { a.status = 'ok'; a.statusLabel = '正常'; UI.toast('已恢复告警规则「' + a.name + '」', 'success'); }
        else { a.status = 'muted'; a.statusLabel = '已静默'; UI.toast('已静默告警规则「' + a.name + '」，恢复前不再发送通知', 'info'); }
        render();
      } else if (act === 'edit') openForm(a);
      else if (act === 'delete') {
        UI.confirm({ title: '删除告警规则「' + a.name + '」？', message: '删除后，将不再对该指标进行监控和通知，历史触发记录保留在审计日志中。', confirmText: '确认删除', onConfirm: function () { rows = rows.filter(function (x) { return x.id !== a.id; }); UI.toast('已删除告警规则「' + a.name + '」', 'success'); render(); } });
      }
    });
    const createBtn = document.getElementById('create-alert-btn');
    if (createBtn) createBtn.addEventListener('click', function () { openForm(null); });
    render();
  };

  /* ===================== 系统配置 ===================== */
  window.PageInits['system-settings'] = function () {
    const navItems = Array.prototype.slice.call(document.querySelectorAll('[data-settings-tab]'));
    const panels = Array.prototype.slice.call(document.querySelectorAll('[data-settings-panel]'));
    if (!navItems.length) return;
    navItems.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.dataset.settingsTab;
        navItems.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        panels.forEach(function (p) { p.hidden = p.dataset.settingsPanel !== key; });
      });
    });
    const tempRange = document.getElementById('set-temp');
    if (tempRange) {
      tempRange.addEventListener('input', function () {
        const row = tempRange.closest('.range-row');
        const out = row && row.querySelector('.range-val');
        if (out) out.textContent = Number(tempRange.value).toFixed(1);
      });
    }
    document.querySelectorAll('[data-settings-save]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const panel = btn.closest('[data-settings-panel]');
        const name = panel ? panel.dataset.settingsName || '系统配置' : '系统配置';
        UI.toast('已保存「' + name + '」（原型演示，不会写入 .env）', 'success');
      });
    });
    document.querySelectorAll('[data-settings-test]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const old = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = icon('loader') + '<span>测试中…</span>';
        window.setTimeout(function () {
          btn.disabled = false; btn.innerHTML = old;
          UI.toast(btn.dataset.settingsTest || '连接测试通过', 'success');
        }, 520);
      });
    });
  };

  /* ===================== 403 页面（静态内容 + 视角切换由 app.js 处理） ===================== */
  window.PageInits['403'] = function () {
    // 该页面以静态 HTML 呈现 403 内容；仅同步默认运营视角的提示
  };
})();
