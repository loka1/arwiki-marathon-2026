(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isArabic = (s) => /[\u0600-\u06FF]/.test(s);
  const fmt = (n) => new Intl.NumberFormat('en-US').format(n);
  const fmt1 = (n) => (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const fmtCompact = (n) => {
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return fmt(n);
  };

  const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  function arDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return `${AR_DAYS[dt.getUTCDay()]} ${d} ${AR_MONTHS[m - 1]} ${y}`;
  }
  function shortDate(iso) {
    const [, m, d] = iso.split('-').map(Number);
    return `${d} ${AR_MONTHS[m - 1]}`;
  }
  function initials(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2);
    return (parts[0][0] || '') + (parts[1][0] || '');
  }

  /* ---------- Basic chart helpers ---------- */
  function barChart(items, opts = {}) {
    const { fillClass = '', days = false, linkBase = null } = opts;
    const max = Math.max(1, ...items.map((i) => i.value));
    const bars = items.map((it) => {
      const h = it.value > 0 ? Math.max(4, Math.round((it.value / max) * 100)) : 0;
      const tag = linkBase && it.link ? 'a' : 'div';
      const href = tag === 'a' ? ` href="${esc(it.link)}"` : '';
      return `<${tag}${href} class="bar-col" title="${esc(it.label)}: ${fmt1(it.value)}">
        <span class="bar-val">${fmtCompact(it.value)}</span>
        <span class="bar-track"><span class="bar-fill ${fillClass}" style="height:${h}%"></span></span>
        <span class="bar-name">${esc(it.label)}</span>
      </${tag}>`;
    }).join('');
    return `<div class="chart ${days ? 'bars-days' : ''}"><div class="bars">${bars}</div></div>`;
  }

  /* Grouped bars: one group per item (user), N bars per group (series) */
  function groupedBarChart(items, series) {
    const allVals = items.flatMap((it) => it.values.map((v) => v || 0));
    const max = Math.max(1, ...allVals);
    const cols = items.map((it) => {
      const inner = it.values.map((v, i) => {
        const h = v > 0 ? Math.max(3, Math.round((v / max) * 100)) : 0;
        const s = series[i] || { name: '', cls: '' };
        return `<span class="gbar" title="${esc(it.label)} — ${esc(s.name)}: ${fmt1(v)}">
          <span class="gbar-val">${fmt1(v)}</span>
          <span class="bar-track"><span class="bar-fill ${s.cls || ''}" style="height:${h}%"></span></span>
        </span>`;
      }).join('');
      return `<div class="bar-col" title="${esc(it.label)}">
        <span class="gbar-group">${inner}</span>
        <span class="bar-name">${esc(it.label)}</span>
      </div>`;
    }).join('');
    const legend = series.map((s) =>
      `<span><span class="legend-dot ${s.legendCls || ''}"></span> ${esc(s.name)}</span>`).join('');
    return `<div class="chart"><div class="bars grouped">${cols}</div>
      <div class="legend">${legend}</div></div>`;
  }

  /* Daily grouped chart (edits + articles per day) */
  function dailyChart(series) {
    const max = Math.max(1, ...series.flatMap((d) => [d.edits, d.articles]));
    const cols = series.map((d) => {
      const he = d.edits > 0 ? Math.max(4, Math.round((d.edits / max) * 100)) : 0;
      const ha = d.articles > 0 ? Math.max(4, Math.round((d.articles / max) * 100)) : 0;
      return `<a class="bar-col" href="day-${parseInt(d.date.slice(8, 10), 10)}.html" title="${esc(d.date)} — تعديلات: ${fmt(d.edits)} · مقالات: ${fmt(d.articles)} · بايت: ${fmt(d.bytes_added)}">
        <span class="bar-val">${fmtCompact(d.edits)}</span>
        <span class="bar-track">
          <span class="dual-bars">
            <span class="bar-fill" style="height:${he}%"></span>
            <span class="bar-fill teal-fill" style="height:${ha}%"></span>
          </span>
        </span>
        <span class="bar-name">${shortDate(d.date)}</span>
      </a>`;
    }).join('');
    return `<div class="chart bars-days"><div class="bars">${cols}</div></div>
      <div class="note" style="display:flex;gap:14px;flex-wrap:wrap">
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--gold)"></span> التعديلات</span>
        <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--teal)"></span> المقالات</span>
        <span>اضغط على أي يوم لفتح صفحته</span>
      </div>`;
  }

  function statCard(label, value, hint, cls = '', tooltip = '') {
    const tip = tooltip || hint || label;
    return `<div class="stat ${cls}" title="${esc(tip)}">
      <div class="label">${esc(label)} <span class="help" title="${esc(tip)}">؟</span></div>
      <div class="value">${fmt(value)}</div>
      ${hint ? `<div class="hint">${esc(hint)}</div>` : ''}
    </div>`;
  }

  function articleTable(list) {
    if (!list.length) return `<div class="empty">لا توجد مقالات معدّلة.</div>`;
    const rows = list.map((a) => {
      const url = `https://ar.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, '_'))}`;
      const netCls = a.net_bytes >= 0 ? 'pos' : 'neg';
      const netSign = a.net_bytes > 0 ? '+' : '';
      return `<tr data-title="${esc(a.title.toLowerCase())}">
        <td class="title"><a href="${url}" target="_blank" rel="noopener">${esc(a.title)}</a></td>
        <td class="num">${fmt(a.edits)}</td>
        <td class="num pos">+${fmt(a.bytes_added)}</td>
        <td class="num ${netCls}" dir="ltr">${netSign}${fmt(a.net_bytes)}</td>
        <td class="num">${fmt(a.last_rev_len)}</td>
      </tr>`;
    }).join('');
    return `<div class="table-wrap"><table>
      <thead><tr>
        <th title="عنوان المقالة في ويكيبيديا العربية (نطاق 0)">المقالة</th>
        <th class="num" title="عدد التعديلات التي أجراها هذا المستخدم على هذه المقالة">التعديلات</th>
        <th class="num" title="مجموع البايتات المضافة على هذه المقالة (الفروق الموجبة فقط)">البايتات المضافة</th>
        <th class="num" title="صافي تغيّر حجم المقالة بالبايت (بما فيه الحذف)">صافي التغيير</th>
        <th class="num" title="حجم المقالة بالبايت بعد آخر تعديل (rev_len)">حجم المقالة</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  function userBlock(u) {
    const zero = u.edits === 0;
    const articlesCount = u.article_list.length;
    return `<div class="user-block" data-user="${esc(u.username)}">
      <div class="user-head">
        <div class="who">
          <span class="avatar">${esc(initials(u.username))}</span>
          <span class="name ${isArabic(u.username) ? 'ar' : ''}">${esc(u.username)}</span>
        </div>
        <div class="mini-stats">
          <span class="pill" title="عدد التعديلات في نطاق المقالات فقط">تعديلات المقالات <b>${fmt(u.edits)}</b></span>
          <span class="pill teal" title="عدد المقالات الفريدة التي عُدّلت">المقالات <b>${fmt(u.articles)}</b></span>
          <span class="pill teal" title="عدد المقالات الجديدة التي أنشأها المستخدم">المقالات المنشأة <b>${fmt(u.new_articles || 0)}</b></span>
          <span class="pill blue" title="مجموع البايتات المضافة (فروق موجبة فقط)">البايتات المضافة <b>+${fmt(u.bytes_added)}</b></span>
        </div>
      </div>
      <div class="user-body">
        ${zero ? '<div class="empty">لا توجد تعديلات لهذا المستخدم في هذه الفترة.</div>' : ''}
        ${articlesCount ? `<details><summary>عرض قائمة المقالات (${fmt(articlesCount)})</summary>${articleTable(u.article_list)}</details>` : ''}
      </div>
    </div>`;
  }

  /* ---------- Advanced analytics charts ---------- */
  const NS_LABELS = {
    articles: 'مقالات', talk: 'نقاش', user: 'مستخدم', project: 'مشروع/ويكيبيديا',
    templates: 'قوالب', categories: 'تصنيفات', other: 'أخرى',
  };
  const NS_ORDER = ['articles', 'talk', 'user', 'project', 'templates', 'categories', 'other'];
  const LINE_COLORS = ['#f5c451', '#35c8b0', '#6aa9ff', '#ff8fb1', '#c792ea', '#ffa94d', '#8bd450'];

  function heatmapHtml(userOrder, advUsers) {
    // max cell across users
    let max = 1;
    userOrder.forEach((u) => {
      const m = advUsers[u];
      if (m) m.hourly.forEach((v) => { if (v > max) max = v; });
    });
    const head = Array.from({ length: 24 }, (_, h) => `<th class="hm-h">${h}</th>`).join('');
    const rows = userOrder.map((u) => {
      const m = advUsers[u] || { hourly: Array(24).fill(0), peak_hour: null };
      const cells = m.hourly.map((v, h) => {
        const alpha = v ? Math.max(0.12, Math.sqrt(v / max) * 0.9) : 0;
        const bg = v ? `background:rgba(245,196,81,${alpha.toFixed(3)});color:${alpha > 0.55 ? '#2a1c00' : '#fff'};` : '';
        const peak = m.peak_hour === h && v > 0 ? ' hm-peak' : '';
        return `<td class="hm-cell${peak}" style="${bg}" title="${esc(u)} — الساعة ${h}:00 بتوقيت الكويت: ${fmt(v)} تعديل">${v ? fmtCompact(v) : ''}</td>`;
      }).join('');
      return `<tr><td class="hm-user ${isArabic(u) ? 'ar' : ''}">${esc(u)}</td>${cells}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table class="heatmap">
      <thead><tr><th class="hm-user">المستخدم</th>${head}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="note">الأرقام = عدد التعديلات في تلك الساعة بتوقيت الكويت (UTC+3). الإطار الذهبي = ذروة نشاط المستخدم.</div>`;
  }

  function sessionsHtml(userOrder, advUsers, isDay) {
    if (isDay) {
      // 24h timeline per user
      const rows = userOrder.map((u) => {
        const m = advUsers[u] || { sessions: [], session_count: 0, session_total_minutes: 0 };
        const bars = (m.sessions || []).map((s) => {
          const leftPct = (s.start_sec / 86400) * 100;
          const durSec = Math.max(s.end_sec - s.start_sec, 60);
          const widthPct = Math.min(100 - leftPct, Math.max(0.4, (durSec / 86400) * 100));
          return `<span class="tl-bar" style="left:${leftPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%" title="${esc(u)} — من ${s.start} إلى ${s.end} (${fmt1(s.minutes)} دقيقة، ${s.edits} تعديل، ${fmt1(s.rate_per_hour)}/ساعة)"></span>`;
        }).join('');
        return `<div class="tl-row">
          <span class="tl-user ${isArabic(u) ? 'ar' : ''}">${esc(u)}</span>
          <div class="tl-track">${bars}</div>
          <span class="tl-meta">${m.session_count} جلسة · ${fmt1(m.session_total_minutes)} د</span>
        </div>`;
      }).join('');
      const ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) =>
        `<span>${String(h).padStart(2, '0')}:00</span>`).join('');
      return `<div class="timeline">${rows}<div class="tl-axis">${ticks}</div></div>
        <div class="note">كل شريط = جلسة تحرير متصلة (الفاصل بين التعديلات ≤ 30 دقيقة). مرّر الماوس على الشريط لعرض البداية والنهاية والمدة وعدد التعديلات.</div>`;
    }
    // all page: session stats chart
    return groupedBarChart(userOrder.map((u) => {
      const m = advUsers[u] || { session_count: 0, session_avg_minutes: 0, session_total_minutes: 0 };
      return { label: u, values: [m.session_count, m.session_avg_minutes, m.session_total_minutes] };
    }), [
      { name: 'عدد الجلسات', cls: '', legendCls: 'gold' },
      { name: 'متوسط مدة الجلسة (دقيقة)', cls: 'teal-fill', legendCls: 'teal' },
      { name: 'إجمالي دقائق الجلسات', cls: 'blue-fill', legendCls: 'blue' },
    ]) + `<div class="note">كل جلسة = فترة تحرير متصلة؛ الفاصل > 30 دقيقة يبدأ جلسة جديدة. القيم معروضة فوق كل عمود.</div>`;
  }

  function gapsHtml(userOrder, advUsers) {
    const rows = userOrder.map((u) => {
      const m = advUsers[u] || {};
      const g = m.creation_gap_stats || { count: 0 };
      const ga = m.creation_gap_stats_all || { count: 0 };
      if (!m.creation_gaps || !m.creation_gaps.length) return '';
      const items = m.creation_gaps.slice(0, 200).map((x, i) => `<tr>
          <td class="num">${i + 1}</td>
          <td class="num">${esc(x.date)}</td>
          <td class="num">${esc(x.from)} → ${esc(x.to)}</td>
          <td class="num">${fmt1(x.gap_minutes)} د</td>
          <td class="num">${fmt(x.gap_seconds)} ث</td>
          <td class="title">${esc(x.from_title)} → ${esc(x.to_title)}</td>
        </tr>`).join('');
      const more = m.creation_gaps.length > 200 ? `<div class="note">عرض أول 200 من ${fmt(m.creation_gaps.length)} فاصل.</div>` : '';
      return `<details class="user-block" style="margin-bottom:10px">
        <summary style="cursor:pointer;padding:10px 14px;font-weight:700">
          ${esc(u)} — ${fmt(g.count)} فاصل (نفس اليوم) · متوسط ${fmt1(g.avg_minutes)} د · وسيط ${fmt1(g.median_minutes)} د · أقل ${fmt1(g.min_seconds)} ث · أكبر ${fmt1(g.max_seconds)} ث ${ga.count ? `|| كل الفترات (${fmt(ga.count)}): متوسط ${fmt1(ga.avg_minutes)} د` : ''}
        </summary>
        <div class="table-wrap" style="max-height:320px;overflow:auto"><table>
          <thead><tr><th class="num">#</th><th class="num">اليوم</th><th class="num">من → إلى</th><th class="num">الفاصل</th><th class="num">بالثواني</th><th>المقالة السابقة → التالية</th></tr></thead>
          <tbody>${items}</tbody>
        </table></div>${more}
      </details>`;
    }).join('');
    return rows || '<div class="empty">لا توجد مقالات جديدة منشأة في هذه الفترة.</div>';
  }

  const OTHER_NS_GROUPS = ['talk', 'user', 'project', 'templates', 'categories', 'other'];
  function otherNsHtml(userOrder, advUsers) {
    const rows = userOrder.map((u) => {
      const m = advUsers[u] || {};
      const ns = m.other_ns_breakdown || {};
      const sum = m.other_edits || 0;
      if (!sum) return `<div class="ns-row"><span class="ns-user ${isArabic(u) ? 'ar' : ''}">${esc(u)}</span><div class="ns-bar"></div><span class="ns-total">0</span></div>`;
      const segs = OTHER_NS_GROUPS.map((g) => {
        const v = ns[g] || 0;
        if (!v) return '';
        return `<span class="ns-seg nsg-${g}" style="width:${(v / sum * 100).toFixed(2)}%" title="${esc(u)} — ${NS_LABELS[g]}: ${fmt(v)} (${(v / sum * 100).toFixed(1)}%)"></span>`;
      }).join('');
      return `<div class="ns-row"><span class="ns-user ${isArabic(u) ? 'ar' : ''}">${esc(u)}</span><div class="ns-bar">${segs}</div><span class="ns-total">${fmt(sum)}</span></div>`;
    }).join('');
    const legend = OTHER_NS_GROUPS.map((g) => `<span><span class="legend-dot nsg-${g}"></span> ${NS_LABELS[g]}</span>`).join('');
    return rows + `<div class="legend">${legend}</div>`;
  }

  function topArticlesHtml(ds, sortKey = 'edits') {
    const map = new Map();
    ds.users.forEach((u) => {
      u.article_list.forEach((a) => {
        let e = map.get(a.page_id);
        if (!e) { e = { page_id: a.page_id, title: a.title, edits: 0, bytes_added: 0, users: new Set() }; map.set(a.page_id, e); }
        e.edits += a.edits;
        e.bytes_added += a.bytes_added;
        e.users.add(u.username);
      });
    });
    const top = Array.from(map.values()).sort((a, b) => {
      if (sortKey === 'bytes') return b.bytes_added - a.bytes_added || b.edits - a.edits;
      return b.edits - a.edits || b.bytes_added - a.bytes_added;
    }).slice(0, 10);
    if (!top.length) return '<div class="empty">لا توجد مقالات.</div>';
    const valOf = (t) => sortKey === 'bytes' ? t.bytes_added : t.edits;
    const max = Math.max(1, ...top.map(valOf));
    return top.map((t, i) => {
      const url = `https://ar.wikipedia.org/wiki/${encodeURIComponent(t.title.replace(/ /g, '_'))}`;
      const w = Math.max(2, Math.round((valOf(t) / max) * 100));
      return `<div class="hbar-row">
        <span class="hbar-rank">${i + 1}</span>
        <a class="hbar-title" href="${url}" target="_blank" rel="noopener">${esc(t.title)}</a>
        <span class="hbar-track"><span class="hbar-fill" style="width:${w}%"></span></span>
        <span class="hbar-val">${fmt(t.edits)} تعديل · +${fmtCompact(t.bytes_added)} بايت · ${t.users.size} مستخدم</span>
      </div>`;
    }).join('');
  }

  function cumulativeSvg(data) {
    const days = data.meta.days;
    const users = data.all.users.map((u) => u.username);
    const cum = {};
    users.forEach((u) => { cum[u] = []; let acc = 0; days.forEach((d) => {
      const ud = data.days[d].users.find((x) => x.username === u);
      acc += ud ? ud.edits : 0;
      cum[u].push(acc);
    }); });
    const max = Math.max(1, ...users.flatMap((u) => cum[u]));
    const W = 820, H = 260, padL = 50, padR = 16, padT = 16, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const x = (i) => padL + (days.length === 1 ? 0 : (i / (days.length - 1)) * plotW);
    const y = (v) => padT + plotH - (v / max) * plotH;
    const grid = [0, 0.25, 0.5, 0.75, 1].map((p) => {
      const yy = padT + plotH - p * plotH;
      return `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="rgba(255,255,255,.1)" stroke-width="1"/>
        <text x="${padL - 6}" y="${yy + 4}" fill="#9fb0c9" font-size="10" text-anchor="end">${fmtCompact(Math.round(max * p))}</text>`;
    }).join('');
    const xLabels = days.map((d, i) => `<text x="${x(i)}" y="${H - 10}" fill="#9fb0c9" font-size="10" text-anchor="middle">${shortDate(d)}</text>`).join('');
    const lines = users.map((u, idx) => {
      const pts = cum[u].map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      return `<polyline fill="none" stroke="${LINE_COLORS[idx % LINE_COLORS.length]}" stroke-width="2.4" points="${pts}"/>` +
        cum[u].map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" fill="${LINE_COLORS[idx % LINE_COLORS.length]}"><title>${esc(u)} — ${shortDate(days[i])}: ${fmt(v)} تراكمي</title></circle>`).join('');
    }).join('');
    const legend = users.map((u, idx) =>
      `<span><span class="legend-dot" style="background:${LINE_COLORS[idx % LINE_COLORS.length]}"></span> ${esc(u)}</span>`).join('');
    return `<div class="table-wrap"><svg viewBox="0 0 ${W} ${H}" class="cum-svg" role="img" aria-label="التعديلات التراكمية">
      ${grid}${xLabels}
      <path d="M${padL},${padT + plotH} L${W - padR},${padT + plotH}" stroke="rgba(255,255,255,.25)" fill="none"/>
      ${lines}
    </svg></div><div class="legend">${legend}</div>`;
  }

  function renderAdvanced(act, adv, key) {
    const advScope = key === 'all' ? adv.all : adv.days[key];
    if (!advScope) return;
    const ds = key === 'all' ? act.all : act.days[key];
    const userOrder = ds.users.map((u) => u.username);
    const users = advScope.users || {};

    const rateItems = userOrder.map((u) => {
      const m = users[u] || {};
      return { label: u, values: [
        (m.rates || {}).per_hour || 0,
        (m.rates || {}).per_15m || 0,
        (m.rates || {}).per_5m || 0,
      ] };
    });
    const activeItems = userOrder.map((u) => {
      const m = users[u] || {};
      const ab = m.active_buckets || {};
      return { label: u, values: [
        ab.per_hour_bucket || 0,
        ab.per_15m_bucket || 0,
        ab.per_5m_bucket || 0,
      ] };
    });
    const ratesTable = `<div class="table-wrap"><table>
      <thead><tr><th>المستخدم</th><th class="num" title="تعديلات نطاق المقالات فقط">تعديلات المقالات</th><th class="num" title="زمن النشاط الفعلي: مجموع مدد جلسات التحرير بعد استبعاد فترات النوم/الانقطاع > 30 دقيقة (كل جلسة ≥ دقيقة)">زمن النشاط الفعلي (د)</th><th class="num" title="الفارق من أول تعديل إلى آخر تعديل شاملًا فترات الانقطاع">من أول لآخر تعديل (د)</th><th class="num" title="متوسط التعديلات في الساعة خلال زمن النشاط الفعلي">في الساعة</th><th class="num" title="متوسط التعديلات لكل 15 دقيقة خلال زمن النشاط الفعلي (في الساعة ÷ 4)">في 15 دقيقة</th><th class="num" title="متوسط التعديلات لكل 5 دقائق خلال زمن النشاط الفعلي (في الساعة ÷ 12)">في 5 دقائق</th><th class="num" title="الساعة الأكثر نشاطًا بتوقيت الكويت (UTC+3)">ذروة الساعة (الكويت)</th><th class="num" title="عدد جلسات التحرير المنفصلة بفاصل أكبر من 30 دقيقة">جلسات</th></tr></thead>
      <tbody>${userOrder.map((u) => {
        const m = users[u] || {};
        const rate = m.rates || {};
        const peak = m.peak_hour !== null && m.peak_hour !== undefined ? `${String(m.peak_hour).padStart(2, '0')}:00 (${m.peak_hour_edits})` : '—';
        return `<tr><td class="${isArabic(u) ? '' : ''}">${esc(u)}</td>
          <td class="num">${fmt(m.edits || 0)}</td>
          <td class="num">${fmt1(m.active_minutes || 0)}</td>
          <td class="num">${fmt1(rate.first_last_minutes || 0)}</td>
          <td class="num">${fmt1(rate.per_hour || 0)}</td>
          <td class="num">${fmt1(rate.per_15m || 0)}</td>
          <td class="num">${fmt1(rate.per_5m || 0)}</td>
          <td class="num">${esc(peak)}</td>
          <td class="num">${fmt(m.session_count || 0)}</td></tr>`;
      }).join('')}</tbody>
    </table></div>`;

    const avgSizeItems = userOrder.map((u) => ({ label: u, value: ((users[u] || {}).sizes || {}).avg_article_size || 0 }));
    const avgAddedItems = userOrder.map((u) => ({ label: u, value: ((users[u] || {}).sizes || {}).avg_bytes_added_per_article || 0 }));
    const newArticlesItems = userOrder.map((u) => ({ label: u, value: (users[u] || {}).new_articles || 0 }));
    const gapItems = userOrder.filter((u) => ((users[u] || {}).creation_gap_stats || {}).count > 0)
      .map((u) => ({ label: u, value: ((users[u] || {}).creation_gap_stats || {}).avg_minutes || 0 }));
    const gapAllItems = userOrder.filter((u) => ((users[u] || {}).creation_gap_stats_all || {}).count > 0)
      .map((u) => ({ label: u, value: ((users[u] || {}).creation_gap_stats_all || {}).avg_minutes || 0 }));
    const sizeHist = advScope.article_size_hist_total || {};
    const sizeHistItems = Object.keys(sizeHist).map((k) => ({ label: k, value: sizeHist[k] }));
    const dsUsersMap = {};
    ds.users.forEach((u) => { dsUsersMap[u.username] = u; });
    const bytesPerEditItems = userOrder.map((u) => {
      const du = dsUsersMap[u] || { edits: 0, bytes_added: 0 };
      return { label: u, value: du.edits ? du.bytes_added / du.edits : 0 };
    });
    const newVsExistingItems = userOrder.map((u) => {
      const du = dsUsersMap[u] || { articles: 0, new_articles: 0 };
      const created = du.new_articles || 0;
      return { label: u, values: [created, Math.max(0, (du.articles || 0) - created)] };
    });
    const hist = advScope.edit_size_hist_total || {};
    const histLabels = Object.keys(hist);
    const histItems = histLabels.map((k) => ({ label: k, value: hist[k] }));
    const hourlyTotal = advScope.hourly_total || Array(24).fill(0);
    const hourlyItems = hourlyTotal.map((v, h) => ({ label: `${h}`, value: v }));

    $('#advanced').innerHTML = `
      <div class="section-title">📈 تحليلات متقدمة ${key === 'all' ? '(كل الأيام)' : '(' + arDate(key) + ')'}</div>

      <div class="card">
        <h2>معدل التعديلات: في الساعة / 15 دقيقة / 5 دقائق</h2>
        <div class="desc">كل الأرقام في <b>نطاق المقالات فقط</b>. المعدل محسوب على <b>زمن النشاط الفعلي</b> فقط: مجموع مدد جلسات التحرير بعد استبعاد فترات الانقطاع/النوم الأطول من 30 دقيقة (كل جلسة بحد أدنى دقيقة واحدة) — <b>بتوقيت الكويت (UTC+3)</b>. القيم = متوسط عدد التعديلات لكل وحدة زمنية.</div>
        ${groupedBarChart(rateItems, [
          { name: 'في الساعة', cls: '', legendCls: 'gold' },
          { name: 'في 15 دقيقة', cls: 'teal-fill', legendCls: 'teal' },
          { name: 'في 5 دقائق', cls: 'blue-fill', legendCls: 'blue' },
        ])}
        ${ratesTable}
      </div>

      <div class="card">
        <h2>متوسط التعديلات لكل فترة نشطة</h2>
        <div class="desc">متوسط عدد التعديلات داخل كل فترة (ساعة / 15 دقيقة / 5 دقائق) تحتوي على تعديل واحد على الأقل — مقياس أفضل لمقارنة كثافة النشاط.</div>
        ${groupedBarChart(activeItems, [
          { name: 'لكل ساعة نشطة', cls: '', legendCls: 'gold' },
          { name: 'لكل 15 دقيقة نشطة', cls: 'teal-fill', legendCls: 'teal' },
          { name: 'لكل 5 دقائق نشطة', cls: 'blue-fill', legendCls: 'blue' },
        ])}
      </div>

      <div class="card">
        <h2>${key === 'all' ? 'جلسات التحرير (الفترات الزمنية النشطة)' : 'الفترات الزمنية النشطة خلال اليوم (جلسات التحرير)'}</h2>
        <div class="desc">${key === 'all' ? 'ملخص جلسات التحرير لكل مستخدم خلال كل أيام الحدث.' : 'شريط زمني 24 ساعة بتوقيت الكويت (UTC+3): كل شريط ذهبي هو فترة تحرير متصلة للمستخدم خلال اليوم.'}</div>
        ${sessionsHtml(userOrder, users, key !== 'all')}
      </div>

      <div class="card">
        <h2>خريطة النشاط حسب الساعة (بتوقيت الكويت UTC+3)</h2>
        <div class="desc">عدد تعديلات كل مستخدم في كل ساعة من اليوم — لمعرفة أوقات نشاطه.</div>
        ${heatmapHtml(userOrder, users)}
      </div>

      <div class="card">
        <h2>إنشاء المقالات والفاصل الزمني بينها</h2>
        <div class="desc">المقالات الجديدة (نطاق المقالات 0، أول مراجعة للمقالة) لكل مستخدم، ومتوسط الفاصل الزمني بين كل إنشاء مقال والتالي لنفس المستخدم — مرة <b>في نفس اليوم</b> ومرة <b>على مستوى الفترة كلها</b> (يشمل الفواصل بين الأيام).</div>
        <div class="charts" style="margin-bottom:6px">
          <div>${barChart(newArticlesItems, { fillClass: 'teal-fill' })}<div class="desc" style="text-align:center">عدد المقالات المنشأة</div></div>
          <div>${gapItems.length ? barChart(gapItems, { fillClass: 'blue-fill' }) : '<div class="empty">لا توجد مقالات كافية لحساب الفواصل.</div>'}<div class="desc" style="text-align:center">متوسط الفاصل بين الإنشاءات — نفس اليوم (دقيقة)</div></div>
          <div>${gapAllItems.length ? barChart(gapAllItems, { fillClass: 'blue-fill' }) : '<div class="empty">لا توجد مقالات كافية لحساب الفواصل.</div>'}<div class="desc" style="text-align:center">متوسط الفاصل بين الإنشاءات — كل الفترات (دقيقة)</div></div>
          <div>${groupedBarChart(newVsExistingItems, [
            { name: 'مقالات منشأة جديدة', cls: 'teal-fill', legendCls: 'teal' },
            { name: 'مقالات قائمة عُدّلت', cls: '', legendCls: 'gold' },
          ])}<div class="desc" style="text-align:center">المقالات المنشأة مقابل المقالات القائمة المعدّلة</div></div>
        </div>
        ${gapsHtml(userOrder, users)}
      </div>

      <div class="card">
        <h2>متوسط حجم المقالات لكل مستخدم</h2>
        <div class="desc">متوسط حجم المقالة بالبايت (آخر حجم مسجل للمقالة بعد تعديلات المستخدم) ومتوسط البايتات المضافة لكل مقالة.</div>
        <div class="charts" style="margin-bottom:4px">
          <div>${barChart(avgSizeItems)}<div class="desc" style="text-align:center">متوسط حجم المقالة (بايت)</div></div>
          <div>${barChart(avgAddedItems, { fillClass: 'blue-fill' })}<div class="desc" style="text-align:center">متوسط البايتات المضافة لكل مقالة</div></div>
          <div>${barChart(bytesPerEditItems, { fillClass: 'teal-fill' })}<div class="desc" style="text-align:center">متوسط البايتات المضافة لكل تعديل</div></div>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>المستخدم</th><th class="num" title="عدد المقالات الفريدة المعدّلة">المقالات</th><th class="num" title="متوسط حجم المقالات بالبايت (آخر rev_len لكل مقالة)">متوسط الحجم</th><th class="num" title="الوسيط: القيمة التي يقع نصف المقالات فوقها ونصفها تحتها">وسيط الحجم</th><th class="num" title="أكبر حجم مقالة بالبايت">أكبر حجم</th><th class="num" title="متوسط البايتات المضافة لكل مقالة (فروق موجبة)">متوسط البايتات المضافة/مقالة</th><th class="num" title="متوسط عدد التعديلات لكل مقالة">متوسط التعديلات/مقالة</th></tr></thead>
          <tbody>${userOrder.map((u) => {
            const s = (users[u] || {}).sizes || {};
            return `<tr><td>${esc(u)}</td>
              <td class="num">${fmt(s.articles || 0)}</td>
              <td class="num">${fmt(Math.round(s.avg_article_size || 0))}</td>
              <td class="num">${fmt(Math.round(s.median_article_size || 0))}</td>
              <td class="num">${fmt(s.max_article_size || 0)}</td>
              <td class="num">${fmt(Math.round(s.avg_bytes_added_per_article || 0))}</td>
              <td class="num">${fmt1(s.avg_edits_per_article || 0)}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>

      <div class="charts">
        <div class="card">
          <h2>توزيع أحجام التعديلات (بايت)</h2>
          <div class="desc">عدد التعديلات في نطاق المقالات حسب مقدار تغيّر حجمها.</div>
          ${barChart(histItems, { fillClass: 'teal-fill' })}
        </div>
        <div class="card">
          <h2>توزيع أحجام المقالات</h2>
          <div class="desc">عدد المقالات الفريدة حسب حجمها النهائي (بايت).</div>
          ${barChart(sizeHistItems)}
        </div>
        <div class="card">
          <h2>النشاط حسب ساعة اليوم (بتوقيت الكويت)</h2>
          <div class="desc">إجمالي التعديلات في نطاق المقالات لكل ساعة عبر كل المستخدمين.</div>
          ${barChart(hourlyItems)}
        </div>
      </div>

      <div class="card">
        <h2>تعديلات في نطاقات أخرى (خارج نطاق المقالات) — معلومات إضافية</h2>
        <div class="desc">هذه التعديلات لا تدخل في أي رقم أو رسم بياني أساسي (كل الإحصائيات أعلاه لنطاق المقالات 0 فقط). تُعرض هنا للاطلاع على نشاط المستخدمين في النقاش وصفحات المستخدمين والتصنيفات وغيرها.</div>
        ${otherNsHtml(userOrder, users)}
      </div>

      <div class="charts">
        <div class="card">
          <h2>أكثر 10 مقالات من حيث عدد التعديلات</h2>
          <div class="desc">مجموع تعديلات جميع المستخدمين على المقالة خلال ${key === 'all' ? 'كل أيام الحدث' : 'هذا اليوم'}.</div>
          ${topArticlesHtml(ds, 'edits')}
        </div>
        <div class="card">
          <h2>أكثر 10 مقالات من حيث البايتات المضافة</h2>
          <div class="desc">مجموع البايتات المضافة (الفروق الموجبة) لكل مقالة خلال ${key === 'all' ? 'كل أيام الحدث' : 'هذا اليوم'}.</div>
          ${topArticlesHtml(ds, 'bytes')}
        </div>
      </div>

      ${key === 'all' ? `<div class="card">
        <h2>التعديلات التراكمية عبر أيام الحدث</h2>
        <div class="desc">مجموع التعديلات التراكمي لكل مستخدم من 12 إلى 22 أكتوبر.</div>
        ${cumulativeSvg(act)}
      </div>` : ''}
    `;
  }


  /* ---------- Per-user profiles & glossary ---------- */
  function miniHourlyChart(hourly) {
    const max = Math.max(1, ...hourly);
    const bars = hourly.map((v, h) => {
      const ht = v ? Math.max(8, Math.round((v / max) * 100)) : 0;
      return `<span class="mbar" title="الساعة ${String(h).padStart(2, '0')}:00 بتوقيت الكويت — ${fmt(v)} تعديل">
        <span class="mbar-fill" style="height:${ht}%"></span>
        <span class="mbar-lbl">${h % 3 === 0 ? h : ''}</span>
      </span>`;
    }).join('');
    return `<div class="mini-bars" aria-label="توزيع النشاط على 24 ساعة">${bars}</div>
      <div class="mini-axis"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>`;
  }

  function miniDailyUserChart(act, uname) {
    const days = act.meta.days;
    const vals = days.map((d) => {
      const u = act.days[d].users.find((x) => x.username === uname);
      return u ? u.edits : 0;
    });
    const max = Math.max(1, ...vals);
    const bars = days.map((d, i) => {
      const v = vals[i];
      const ht = v ? Math.max(6, Math.round((v / max) * 100)) : 0;
      const n = parseInt(d.slice(8, 10), 10);
      return `<a class="mbar" href="day-${n}.html" title="${d} — ${fmt(v)} تعديل">
        <span class="mbar-fill teal" style="height:${ht}%"></span>
        <span class="mbar-lbl">${n}</span>
      </a>`;
    }).join('');
    return `<div class="mini-bars" aria-label="تعديلات المستخدم اليومية">${bars}</div>
      <div class="mini-caption">تعديلات المقالات لكل يوم (اضغط على اليوم)</div>`;
  }

  function kvItem(label, value, desc) {
    return `<div class="kv" title="${esc(desc)}">
      <div class="kv-label">${esc(label)} <span class="help">؟</span></div>
      <div class="kv-val">${value}</div>
      <div class="kv-desc">${esc(desc)}</div>
    </div>`;
  }

  function profileCard(act, adv, key, uname, rank) {
    const ds = key === 'all' ? act.all : act.days[key];
    const advScope = key === 'all' ? adv.all : adv.days[key];
    const du = ds.users.find((x) => x.username === uname) || {
      edits: 0, articles: 0, new_articles: 0, bytes_added: 0, net_bytes: 0, avg_article_size: 0,
      avg_creation_gap_minutes: 0, article_list: [],
    };
    const au = (advScope.users || {})[uname] || {};
    const sizes = au.sizes || {};
    const rates = au.rates || {};
    const gap = au.creation_gap_stats || {};
    const gapAll = au.creation_gap_stats_all || {};
    const peak = (au.peak_hour !== null && au.peak_hour !== undefined)
      ? `${String(au.peak_hour).padStart(2, '0')}:00 (${fmt(au.peak_hour_edits || 0)} تعديل)`
      : '—';

    const top5 = (du.article_list || []).slice(0, 5).map((a) => {
      const url = `https://ar.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, '_'))}`;
      return `<tr>
        <td class="title"><a href="${url}" target="_blank" rel="noopener">${esc(a.title)}</a></td>
        <td class="num">${fmt(a.edits)}</td>
        <td class="num pos">+${fmt(a.bytes_added)}</td>
        <td class="num">${fmt(a.last_rev_len)}</td>
      </tr>`;
    }).join('');

    const kvs = [
      kvItem('تعديلات المقالات', fmt(du.edits), 'عدد التعديلات في نطاق المقالات فقط (namespace 0).'),
      kvItem('المقالات الفريدة', fmt(du.articles), 'عدد المقالات (نطاق 0) التي عُدّلت مرة واحدة على الأقل.'),
      kvItem('المقالات المنشأة', fmt(du.new_articles || 0), 'عدد المقالات الجديدة التي أنشأها المستخدم (rev_parent_id = 0).'),
      kvItem('البايتات المضافة', '+' + fmt(du.bytes_added), 'مجموع البايتات المضافة (الفروق الموجبة فقط) في نطاق المقالات.'),
      kvItem('صافي البايتات', fmt(du.net_bytes), 'صافي تغيّر البايتات في نطاق المقالات (يشمل الحذف).'),
      kvItem('متوسط حجم المقالة', fmt(Math.round(sizes.avg_article_size || du.avg_article_size || 0)), 'متوسط حجم المقالات بالبايت (آخر rev_len لكل مقالة).'),
      kvItem('زمن النشاط الفعلي', fmt1(au.active_minutes || 0) + ' د', 'مجموع مدد جلسات التحرير بعد استبعاد فترات النوم/الانقطاع > 30 دقيقة (كل جلسة ≥ دقيقة).'),
      kvItem('في الساعة', fmt1(rates.per_hour || 0), 'متوسط تعديلات المقالات في الساعة خلال زمن النشاط الفعلي.'),
      kvItem('في 15 دقيقة', fmt1(rates.per_15m || 0), 'متوسط تعديلات المقالات لكل 15 دقيقة خلال زمن النشاط الفعلي.'),
      kvItem('في 5 دقائق', fmt1(rates.per_5m || 0), 'متوسط تعديلات المقالات لكل 5 دقائق خلال زمن النشاط الفعلي.'),
      kvItem('جلسات التحرير', fmt(au.session_count || 0), `جلسات تحرير متصلة (الفاصل بينها > 30 دقيقة يبدأ جلسة جديدة). متوسط الجلسة: ${fmt1(au.session_avg_minutes || 0)} د.`),
      kvItem('ذروة النشاط (الكويت)', esc(peak), 'الساعة الأكثر نشاطًا بتوقيت الكويت (UTC+3) وعدد التعديلات فيها.'),
      kvItem('الفاصل بين الإنشاءات (نفس اليوم)', gap.count ? fmt1(gap.avg_minutes) + ' د' : '—', `متوسط الفاصل بين إنشاء مقال جديد والتالي لنفس المستخدم في نفس اليوم (${fmt(gap.count || 0)} فاصل، وسيط ${fmt1(gap.median_minutes || 0)} د).`),
      kvItem('الفاصل بين الإنشاءات (كل الفترات)', gapAll.count ? fmt1(gapAll.avg_minutes) + ' د' : '—', `متوسط الفاصل بين كل إنشاء والتالي لنفس المستخدم على مستوى الفترة كلها (${fmt(gapAll.count || 0)} فاصل، يشمل الفواصل الليلية).`),
      kvItem('تعديلات نطاقات أخرى', fmt(au.other_edits || 0), 'تعديلات في نطاقات غير المقالات (معلوماتية فقط ولا تدخل في الإحصائيات الأساسية).'),
    ].join('');

    return `<div class="profile-card">
      <div class="profile-head">
        <div class="who">
          <span class="rank-badge">#${rank}</span>
          <span class="avatar">${esc(initials(uname))}</span>
          <span class="name ${isArabic(uname) ? 'ar' : ''}">${esc(uname)}</span>
        </div>
        <span class="pill">${key === 'all' ? 'كل الأيام' : shortDate(key)}</span>
      </div>
      <div class="kv-grid">${kvs}</div>
      <div class="profile-charts">
        <div class="profile-chart-box">
          <div class="profile-chart-title">النشاط حسب ساعة اليوم (بتوقيت الكويت UTC+3)</div>
          ${miniHourlyChart(au.hourly || Array(24).fill(0))}
        </div>
        ${key === 'all' ? `<div class="profile-chart-box">
          <div class="profile-chart-title">تعديلات المقالات يومًا بيوم</div>
          ${miniDailyUserChart(act, uname)}
        </div>` : ''}
      </div>
      ${top5 ? `<div class="profile-top">
        <div class="profile-chart-title">أكثر 5 مقالات عدّلها (من حيث عدد التعديلات)</div>
        <div class="table-wrap"><table>
          <thead><tr><th>المقالة</th><th class="num" title="عدد تعديلات المستخدم على المقالة">التعديلات</th><th class="num" title="مجموع البايتات المضافة">البايتات المضافة</th><th class="num" title="حجم المقالة بعد آخر تعديل">حجم المقالة</th></tr></thead>
          <tbody>${top5}</tbody>
        </table></div>
      </div>` : '<div class="empty">لا توجد مقالات معدّلة في نطاق المقالات لهذا المستخدم.</div>'}
    </div>`;
  }

  function renderProfiles(act, adv, key) {
    const ds = key === 'all' ? act.all : act.days[key];
    const order = ds.users.map((u) => u.username);
    $('#profiles').innerHTML = `
      <div class="section-title">👤 ملفات المستخدمين — تفاصيل كل مستخدم</div>
      <div class="section-desc">كل بطاقة تعرض أرقام ومخططات مستخدم واحد في ${key === 'all' ? 'كل أيام الحدث' : 'هذا اليوم'} (كل الأرقام لنطاق المقالات فقط، والتوقيت بتوقيت الكويت UTC+3). مرّر الماوس على أي رقم أو علامة «؟» لقراءة شرحه.</div>
      <div class="profile-grid">${order.map((u, i) => profileCard(act, adv, key, u, i + 1)).join('')}</div>`;
  }

  function glossaryHtml() {
    const items = [
      ['تعديلات المقالات', 'عدد المراجعات (التعديلات) المحفوظة في نطاق المقالات فقط (namespace 0). جميع أرقام الموقع الأساسية تستخدم هذا النطاق فقط.'],
      ['عدد المقالات', 'عدد صفحات المقالات الفريدة (namespace 0) التي عُدّلت مرة واحدة على الأقل. المقالة الواحدة تُحسب مرة واحدة حتى لو عدّلها أكثر من مستخدم.'],
      ['المقالات المنشأة', 'عدد المقالات الجديدة التي أُنشئت لأول مرة في نطاق المقالات (rev_parent_id = 0).'],
      ['البايتات المضافة', 'مجموع فروق البايتات الموجبة فقط (rev_len − parent_len) في نطاق المقالات؛ أي حجم المحتوى المُضاف دون خصم الحذف.'],
      ['صافي تغيّر البايتات', 'مجموع كل فروق البايتات في نطاق المقالات (موجب وسالب)؛ أي صافي التغيّر في حجم المقالات بما فيه الحذف.'],
      ['متوسط حجم المقالة', 'متوسط حجم المقالات المعدّلة بالبايت: متوسط آخر rev_len مسجّل لكل مقالة بعد آخر تعديل عليها.'],
      ['زمن النشاط الفعلي (دقيقة)', 'مجموع مدد جلسات التحرير بعد استبعاد فترات النوم/الانقطاع (أي فاصل > 30 دقيقة بين تعديلين يُستبعد)، وكل جلسة بحد أدنى دقيقة واحدة.'],
      ['من أول لآخر تعديل (دقيقة)', 'الفارق الزمني الكامل من أول تعديل إلى آخر تعديل في النطاق، ويشمل فترات الانقطاع/النوم (للمقارنة فقط).'],
      ['في الساعة / في 15 دقيقة / في 5 دقائق', 'متوسط عدد تعديلات المقالات في كل وحدة زمنية خلال زمن النشاط الفعلي: في الساعة = التعديلات ÷ ساعات النشاط، وفي 15 دقيقة = في الساعة ÷ 4، وفي 5 دقائق = في الساعة ÷ 12.'],
      ['متوسط لكل فترة نشطة', 'متوسط عدد التعديلات داخل كل فترة (ساعة / 15 دقيقة / 5 دقائق) تحتوي على تعديل واحد على الأقل — مناسب لمقارنة كثافة النشاط بين المستخدمين.'],
      ['جلسات التحرير', 'فترات تحرير متصلة للمستخدم؛ أي فاصل أكبر من 30 دقيقة بين تعديلين يبدأ جلسة جديدة. لكل جلسة: البداية، النهاية، المدة، عدد التعديلات.'],
      ['الفاصل بين الإنشاءات (نفس اليوم)', 'الفاصل الزمني بين إنشاء مقال جديد والإنشاء التالي لنفس المستخدم في نفس اليوم (بتوقيت الكويت)، مع المتوسط والوسيط وأقل/أكبر فاصل.'],
      ['الفاصل بين الإنشاءات (كل الفترات)', 'نفس الفاصل لكن على مستوى الفترة كلها لنفس المستخدم، ويشمل الفواصل بين الأيام/الليالي.'],
      ['الخريطة الحرارية للساعات', 'عدد تعديلات كل مستخدم في كل ساعة من اليوم (0–23) بتوقيت الكويت UTC+3؛ الإطار الذهبي يمثل ذروة نشاط المستخدم.'],
      ['توزيع أحجام التعديلات', 'عدد التعديلات في نطاق المقالات موزّعة على فئات حسب مقدار تغيّر حجم المقالة بالبايت: حذف (<0)، 0، 1–100، 101–500، 501–2K، 2K–10K، >10K.'],
      ['توزيع أحجام المقالات', 'عدد المقالات الفريدة موزّعة على فئات حسب حجمها النهائي بالبايت: <1K، 1K–5K، 5K–10K، 10K–50K، 50K–100K، >100K.'],
      ['أكثر 10 مقالات', 'المقالات الأكثر تعديلًا أو الأكثر إضافة للبايتات، بعد تجميع تعديلات جميع المستخدمين على كل مقالة.'],
      ['التعديلات التراكمية', 'مجموع تعديلات كل مستخدم تراكميًا يومًا بعد يوم من 12 إلى 22 أكتوبر (رسم خطي لكل مستخدم في صفحة all).'],
      ['تعديلات نطاقات أخرى', 'تعديلات المستخدم في نطاقات غير المقالات (نقاش/مستخدم/مشروع/قوالب/تصنيفات/أخرى). معلومات إضافية فقط ولا تدخل في أي رقم أساسي.'],
      ['التوقيت', 'جميع الأيام والساعات والجلسات والفواصل محسوبة بتوقيت الكويت (Asia/Kuwait، UTC+3) بعد تحويل أوقات القاعدة من UTC.'],
      ['المصدر', 'قاعدة بيانات ويكيبيديا العربية (arwiki analytics replica) عبر أداة lokasbot في Toolforge — انظر DOCUMENTATION.md للاستعلامات كاملة.'],
    ];
    return `<div class="card">
      <h2>📖 دليل الأرقام — ماذا يعني كل رقم؟</h2>
      <div class="desc">شرح مختصر لكل مقياس يظهر في الصفحة (يمكنك كذلك تمرير الماوس على أي رقم أو علامة «؟» لقراءة شرحه).</div>
      <div class="gloss-grid">${items.map(([t, d]) =>
        `<div class="gloss-item"><div class="gloss-term">${esc(t)}</div><div class="gloss-desc">${esc(d)}</div></div>`).join('')}</div>
    </div>`;
  }

  /* ---------- Main render ---------- */
  function render(data, analytics, key) {
    const meta = data.meta;
    const day = key === 'all' ? null : data.days[key];
    const ds = key === 'all' ? data.all : day;

    if (key === 'all') {
      $('#pageTitle').textContent = 'كل أيام الحدث — الإحصائيات الكاملة';
      $('#pageSubtitle').textContent = `${meta.event.title} · من 12 أكتوبر إلى 22 أكتوبر 2026 (بتوقيت الكويت UTC+3) · المستخدمون في الفئة الأولى (أكثر من 1000 تعديل)`;
    } else {
      $('#pageTitle').textContent = arDate(key);
      $('#pageSubtitle').textContent = `${meta.event.title} · بيانات يوم ${key} (بتوقيت الكويت UTC+3) — المستخدمون في الفئة الأولى`;
    }

    const t = ds.totals;
    $('#stats').innerHTML =
      statCard('تعديلات المقالات', t.edits, 'نطاق المقالات فقط (0)', '', 'عدد المراجعات المحفوظة في نطاق المقالات (namespace 0) فقط لكل المستخدمين في الفترة المحددة. لا يشمل تعديلات النقاش أو المستخدمين أو القوالب.') +
      statCard('عدد المقالات', t.articles, 'مقالات فريدة معدّلة', 'teal', 'عدد صفحات المقالات الفريدة (namespace 0) التي عدّلها المستخدمون مرة واحدة على الأقل في الفترة. المقالة الواحدة تُحسب مرة واحدة حتى لو عدّلها أكثر من مستخدم.') +
      statCard('المقالات المنشأة', t.new_articles || 0, 'إنشاء جديد (parent=0)', 'teal', 'عدد المقالات الجديدة التي أُنشئت لأول مرة في نطاق المقالات (rev_parent_id = 0). لا يشمل التعديلات على المقالات الموجودة.') +
      statCard('البايتات المضافة', t.bytes_added, 'الفروق الموجبة فقط', 'blue', 'مجموع فروق البايتات الموجبة فقط (rev_len - parent_len) في نطاق المقالات؛ أي إجمالي حجم المحتوى المُضاف. لا يُخصم منه الحذف.') +
      statCard('صافي تغيّر البايتات', t.net_bytes, 'يشمل الحذف', 'pink', 'مجموع كل فروق البايتات في نطاق المقالات (موجب وسالب)؛ أي صافي التغيّر في حجم المقالات بما فيه الحذف والتقليص.') +
      statCard('متوسط حجم المقالة', Math.round(t.avg_article_size || 0), 'بايت لكل مقالة', 'blue', 'متوسط حجم المقالات المعدّلة بالبايت: متوسط آخر rev_len مسجّل لكل مقالة بعد آخر تعديل عليها.') +
      statCard('متوسط الفاصل بين الإنشاءات', Math.round(t.avg_creation_gap_minutes || 0), 'دقيقة (نفس اليوم/المستخدم)', 'pink', 'متوسط الوقت بالدقائق بين إنشاء مقال جديد والإنشاء التالي لنفس المستخدم في نفس اليوم (بتوقيت الكويت).');

    const activeUsers = ds.users;
    $('#userCharts').innerHTML = `
      <div class="card">
        <h2>تعديلات كل مستخدم</h2>
        <div class="desc">تعديلات نطاق المقالات فقط (namespace 0)</div>
        ${barChart(activeUsers.map((u) => ({ label: u.username, value: u.edits })))}
      </div>
      <div class="card">
        <h2>مقالات كل مستخدم</h2>
        <div class="desc">عدد المقالات الفريدة المعدّلة (نطاق 0)</div>
        ${barChart(activeUsers.map((u) => ({ label: u.username, value: u.articles })), { fillClass: 'teal-fill' })}
      </div>
      <div class="card">
        <h2>بايتات كل مستخدم</h2>
        <div class="desc">مجموع البايتات المضافة (نطاق 0)</div>
        ${barChart(activeUsers.map((u) => ({ label: u.username, value: u.bytes_added })), { fillClass: 'blue-fill' })}
      </div>`;

    if (key === 'all') {
      $('#trend').innerHTML = `<div class="card">
          <h2>نشاط الحدث يومًا بيوم</h2>
          <div class="desc">التعديلات والمقالات لكل يوم — اضغط على اليوم لفتح صفحاته</div>
          ${dailyChart(data.series)}
        </div>`;
    } else {
      const idx = meta.days.indexOf(key);
      const prev = idx > 0 ? meta.days[idx - 1] : null;
      const next = idx < meta.days.length - 1 ? meta.days[idx + 1] : null;
      $('#trend').innerHTML = `<div class="card" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <h2 style="margin:0;flex:1">تنقّل سريع</h2>
          ${prev ? `<a class="back-link" href="day-${parseInt(prev.slice(8, 10), 10)}.html">→ اليوم السابق (${shortDate(prev)})</a>` : ''}
          ${next ? `<a class="back-link" href="day-${parseInt(next.slice(8, 10), 10)}.html">اليوم التالي (${shortDate(next)}) ←</a>` : ''}
          <a class="back-link" href="all.html">📊 كل الأيام</a>
        </div>`;
    }

    // Advanced analytics
    renderAdvanced(data, analytics, key);
    renderProfiles(data, analytics, key);

    const blocks = activeUsers.map(userBlock).join('');
    $('#users').innerHTML = `<div class="card">
      <h2>تفاصيل المستخدمين والمقالات</h2>
      <div class="desc">قائمة المقالات لكل مستخدم مع عدد التعديلات والبايتات المضافة وحجم المقالة بعد آخر تعديل</div>
      <div class="search-row">
        <input id="searchBox" type="search" placeholder="ابحث عن مقالة أو مستخدم..." />
      </div>
      <div id="userList">${blocks}</div>
    </div>`;

    const box = $('#searchBox');
    box.addEventListener('input', () => {
      const q = box.value.trim().toLowerCase();
      document.querySelectorAll('#userList .user-block').forEach((blk) => {
        const user = (blk.dataset.user || '').toLowerCase();
        const rows = blk.querySelectorAll('tbody tr');
        const userMatch = !q || user.includes(q);
        let anyRow = false;
        rows.forEach((tr) => {
          const match = userMatch || (tr.dataset.title || '').includes(q);
          tr.style.display = match ? '' : 'none';
          if (match) anyRow = true;
        });
        const showUser = userMatch || anyRow;
        blk.style.display = showUser ? '' : 'none';
        if (q && anyRow) {
          const d = blk.querySelector('details');
          if (d) d.open = true;
        }
      });
    });

    $('#glossary').innerHTML = glossaryHtml();

    $('#footer').innerHTML = `آخر تحديث للبيانات: ${esc(new Date(meta.generated_at).toLocaleString('ar'))} · المصدر: قاعدة بيانات <code>arwiki</code> (replica) عبر أداة lokasbot · انظر <code>DOCUMENTATION.md</code>`;
    $('#loading').style.display = 'none';
    $('#main').style.display = '';
  }

  function markNav(key) {
    document.querySelectorAll('.navdays a').forEach((a) => {
      if (a.dataset.key === key) a.classList.add('active');
    });
  }

  function boot() {
    const key = document.body.dataset.day || 'all';
    markNav(key);
    Promise.all([
      fetch('activity.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('activity.json HTTP ' + r.status); return r.json(); }),
      fetch('analytics.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('analytics.json HTTP ' + r.status); return r.json(); }),
    ])
      .then(([data, analytics]) => render(data, analytics, key))
      .catch((err) => {
        $('#loading').innerHTML = `تعذّر تحميل البيانات (${esc(err.message)}).<br>شغّل الموقع عبر <code>python3 -m http.server 8080</code>.`;
        $('#loading').classList.add('error');
      });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
