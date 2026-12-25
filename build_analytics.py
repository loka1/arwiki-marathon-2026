#!/usr/bin/env python3
"""Build analytics.json from activity_raw.tsv (arwiki replica revision dump).

ALL main metrics (edits, sessions, rates, hourly, creation gaps, sizes, etc.)
are computed for the ARTICLE namespace (namespace 0) ONLY.
Non-article namespace activity is reported separately as `other_edits` /
`other_ns_breakdown` for informational sections.

Times in rev_timestamp are UTC; ALL day boundaries, hours, sessions, gaps and
active-time calculations are done in KUWAIT time (UTC+3, no DST).

Key definitions:
- active time = sum of session durations (a session = consecutive edits with gaps
  <= 30 minutes; a gap > 30 minutes, e.g. sleep/inactivity, starts a new session and
  is EXCLUDED from active time). Each session counts as at least 1 minute.
- rates per hour / 15 min / 5 min are computed over this active time (sleep excluded).
- active buckets metric = edits / number of hour(15m/5m) buckets that contain edits.
- new article creation gaps = between consecutive ns0 rev_parent_id=0 creations by the
  same user on the same (Kuwait) day.
"""
import json
import datetime
import statistics
from collections import defaultdict, Counter

FIRST_PHASE = ['فيصل', 'Mishary94', 'أحمد ناجي', 'لوقا', 'بن خليف', 'Cestsalam', 'Ali.tinbo']
DAYS = [f'2026-10-{d:02d}' for d in range(12, 23)]
KUWAIT_OFFSET = datetime.timedelta(hours=3)
SESSION_GAP_SEC = 30 * 60  # 30 minutes
EPOCH_LOCAL = datetime.datetime(1970, 1, 1)

NS_GROUPS = {
    0: 'articles',
    1: 'talk', 3: 'talk', 5: 'talk',
    2: 'user', 4: 'project',
    10: 'templates', 14: 'categories',
}


def ns_group(ns):
    return NS_GROUPS.get(ns, 'other')


def load_rows():
    rows = []
    with open('activity_raw.tsv', encoding='utf-8') as f:
        for line in f:
            line = line.rstrip('\n')
            if not line.strip():
                continue
            parts = line.split('\t')
            if len(parts) != 9:
                continue
            user, rev_id, ts, page_id, ns, title, length, parent_len, parent_id = parts
            if user not in FIRST_PHASE:
                continue
            # rev_timestamp in DB is UTC -> convert to Kuwait local time (UTC+3)
            dt_utc = datetime.datetime.strptime(ts.strip(), '%Y%m%d%H%M%S')
            dt_loc = dt_utc + KUWAIT_OFFSET
            date = dt_loc.strftime('%Y-%m-%d')
            if date not in DAYS:
                continue
            lepoch = (dt_loc - EPOCH_LOCAL).total_seconds()
            rows.append({
                'user': user,
                'rev_id': int(rev_id),
                'ts': dt_utc,
                'local': dt_loc,
                'lepoch': lepoch,
                'date': date,
                'page_id': int(page_id),
                'ns': int(ns),
                'title': title.replace('_', ' '),
                'length': int(length),
                'parent_len': int(parent_len),
                'parent_id': int(parent_id),
                'delta': int(length) - int(parent_len),
            })
    rows.sort(key=lambda r: (r['lepoch'], r['rev_id']))
    return rows


def user_metrics(revs):
    """Compute advanced metrics for one user over a set of revisions (Kuwait time)."""
    if not revs:
        return None
    revs = sorted(revs, key=lambda r: (r['lepoch'], r['rev_id']))
    edits = len(revs)
    n0 = [r for r in revs if r['ns'] == 0]

    # --- hourly histogram (Kuwait local hour 0..23) ---
    hourly = [0] * 24
    for r in revs:
        hourly[r['local'].hour] += 1
    peak_hour = max(range(24), key=lambda h: hourly[h]) if edits else None

    # --- namespace breakdown ---
    ns_counts = Counter()
    for r in revs:
        ns_counts[ns_group(r['ns'])] += 1

    # --- sessions (gap > 30 min starts a new session; sleep/inactivity excluded) ---
    sessions = []
    for r in revs:
        ep = r['lepoch']
        if not sessions or ep - sessions[-1]['_last_epoch'] > SESSION_GAP_SEC:
            sessions.append({
                '_first': r, '_last': r,
                '_first_epoch': ep, '_last_epoch': ep,
                'edits': 0,
            })
        s = sessions[-1]
        s['_last'] = r
        s['_last_epoch'] = ep
        s['edits'] += 1

    out_sessions = []
    for s in sessions:
        dur_sec = s['_last_epoch'] - s['_first_epoch']
        dur_min = round(dur_sec / 60.0, 2)
        start_sec = s['_first_epoch'] % 86400
        end_sec = s['_last_epoch'] % 86400
        out_sessions.append({
            'date': s['_first']['date'],
            'start': s['_first']['local'].strftime('%H:%M:%S'),
            'end': s['_last']['local'].strftime('%H:%M:%S'),
            'end_date': s['_last']['date'],
            'start_sec': round(start_sec, 1),
            'end_sec': round(end_sec, 1),
            'minutes': dur_min,
            'edits': s['edits'],
            'rate_per_hour': round(s['edits'] / max(dur_min / 60.0, 1 / 60.0), 2),
        })

    # --- active time (exclude gaps > 30 min = sleep/inactivity); min 1 min per session ---
    active_minutes = sum(max(s['minutes'], 1.0) for s in out_sessions)
    active_hours = active_minutes / 60.0
    first_epoch = revs[0]['lepoch']
    last_epoch = revs[-1]['lepoch']
    first_last_minutes = round((last_epoch - first_epoch) / 60.0, 2)
    span_hours = active_hours

    rate = {
        'active_minutes': round(active_minutes, 2),
        'first_last_minutes': first_last_minutes,
        'sleep_excluded_minutes': round(first_last_minutes - active_minutes, 2),
        'span_minutes': round(active_minutes, 2),
        'per_hour': round(edits / span_hours, 2),
        'per_15m': round(edits / (span_hours * 4), 3),
        'per_5m': round(edits / (span_hours * 12), 3),
    }

    # --- edits per *active* bucket (local-time aligned buckets that contain >=1 edit) ---
    buckets = {3600: set(), 900: set(), 300: set()}
    for r in revs:
        ep = r['lepoch']
        buckets[3600].add(int(ep // 3600))
        buckets[900].add(int(ep // 900))
        buckets[300].add(int(ep // 300))
    active_bucket = {
        'hour_buckets': len(buckets[3600]),
        'm15_buckets': len(buckets[900]),
        'm5_buckets': len(buckets[300]),
        'per_hour_bucket': round(edits / len(buckets[3600]), 2),
        'per_15m_bucket': round(edits / len(buckets[900]), 2),
        'per_5m_bucket': round(edits / len(buckets[300]), 2),
    }

    # --- new article creations & gaps (ns0, rev_parent_id == 0) ---
    creations = [r for r in n0 if r['parent_id'] == 0]
    creation_list = [{
        'ts': r['local'].strftime('%Y-%m-%d %H:%M:%S'),
        'time': r['local'].strftime('%H:%M:%S'),
        'page_id': r['page_id'],
        'title': r['title'],
        'length': r['length'],
    } for r in creations]
    # gaps between consecutive creations within the same (Kuwait) day for the same user
    gaps = []
    by_day = defaultdict(list)
    for r in creations:
        by_day[r['date']].append(r)
    gap_items = []
    for d, crs in sorted(by_day.items()):
        crs.sort(key=lambda r: (r['lepoch'], r['rev_id']))
        for a, b in zip(crs, crs[1:]):
            sec = b['lepoch'] - a['lepoch']
            gaps.append(sec)
            gap_items.append({
                'date': d,
                'from': a['local'].strftime('%H:%M:%S'),
                'to': b['local'].strftime('%H:%M:%S'),
                'from_title': a['title'],
                'to_title': b['title'],
                'gap_seconds': round(sec, 1),
                'gap_minutes': round(sec / 60.0, 2),
            })

    gap_stats = {
        'count': len(gaps),
        'avg_seconds': round(statistics.mean(gaps), 1) if gaps else 0,
        'median_seconds': round(statistics.median(gaps), 1) if gaps else 0,
        'min_seconds': round(min(gaps), 1) if gaps else 0,
        'max_seconds': round(max(gaps), 1) if gaps else 0,
        'avg_minutes': round(statistics.mean(gaps) / 60.0, 2) if gaps else 0,
        'median_minutes': round(statistics.median(gaps) / 60.0, 2) if gaps else 0,
    }

    # overall gaps between consecutive new-article creations (same user, across all days)
    all_creation_sorted = sorted(creations, key=lambda r: (r['lepoch'], r['rev_id']))
    gaps_all = [b['lepoch'] - a['lepoch'] for a, b in zip(all_creation_sorted, all_creation_sorted[1:])]
    gap_stats_all = {
        'count': len(gaps_all),
        'avg_seconds': round(statistics.mean(gaps_all), 1) if gaps_all else 0,
        'median_seconds': round(statistics.median(gaps_all), 1) if gaps_all else 0,
        'min_seconds': round(min(gaps_all), 1) if gaps_all else 0,
        'max_seconds': round(max(gaps_all), 1) if gaps_all else 0,
        'avg_minutes': round(statistics.mean(gaps_all) / 60.0, 2) if gaps_all else 0,
        'median_minutes': round(statistics.median(gaps_all) / 60.0, 2) if gaps_all else 0,
    }

    # --- article sizes ---
    article_map = {}
    for r in n0:
        a = article_map.setdefault(r['page_id'], {
            'title': r['title'], 'length': 0, 'last_ts': None,
            'bytes_added': 0, 'edits': 0,
        })
        a['edits'] += 1
        a['bytes_added'] += max(r['delta'], 0)
        if a['last_ts'] is None or (r['lepoch'], r['rev_id']) >= a['last_ts']:
            a['last_ts'] = (r['lepoch'], r['rev_id'])
            a['length'] = r['length']
    sizes = [a['length'] for a in article_map.values()]
    size_stats = {
        'articles': len(article_map),
        'avg_article_size': round(statistics.mean(sizes), 1) if sizes else 0,
        'median_article_size': round(statistics.median(sizes), 1) if sizes else 0,
        'max_article_size': max(sizes) if sizes else 0,
        'min_article_size': min(sizes) if sizes else 0,
        'avg_bytes_added_per_article': round(
            sum(a['bytes_added'] for a in article_map.values()) / len(article_map), 1
        ) if article_map else 0,
        'avg_edits_per_article': round(
            sum(a['edits'] for a in article_map.values()) / len(article_map), 2
        ) if article_map else 0,
    }

    # --- edit-size histogram (bytes delta, ns0) ---
    bins = [('حذف (<0)', lambda d: d < 0),
            ('0', lambda d: d == 0),
            ('1–100', lambda d: 1 <= d <= 100),
            ('101–500', lambda d: 101 <= d <= 500),
            ('501–2K', lambda d: 501 <= d <= 2000),
            ('2K–10K', lambda d: 2001 <= d <= 10000),
            ('>10K', lambda d: d > 10000)]
    hist = {label: 0 for label, _ in bins}
    for r in n0:
        for label, fn in bins:
            if fn(r['delta']):
                hist[label] += 1
                break

    return {
        'username': None,
        'edits': edits,
        'article_edits': len(n0),
        'first_ts': revs[0]['local'].strftime('%H:%M:%S'),
        'last_ts': revs[-1]['local'].strftime('%H:%M:%S'),
        'first_full': revs[0]['local'].strftime('%Y-%m-%d %H:%M:%S'),
        'last_full': revs[-1]['local'].strftime('%Y-%m-%d %H:%M:%S'),
        'first_date': revs[0]['date'],
        'last_date': revs[-1]['date'],
        'span_minutes': rate['active_minutes'],
        'active_minutes': rate['active_minutes'],
        'rates': rate,
        'active_buckets': active_bucket,
        'sessions': out_sessions,
        'session_count': len(out_sessions),
        'session_avg_minutes': round(statistics.mean([s['minutes'] for s in out_sessions]), 2) if out_sessions else 0,
        'session_total_minutes': round(sum(s['minutes'] for s in out_sessions), 2),
        'hourly': hourly,
        'peak_hour': peak_hour,
        'peak_hour_edits': hourly[peak_hour] if peak_hour is not None else 0,
        'ns_breakdown': dict(ns_counts),
        'new_articles': len(creation_list),
        'creations': creation_list,
        'creation_gaps': gap_items,
        'creation_gap_stats': gap_stats,
        'creation_gap_stats_all': gap_stats_all,
        'sizes': size_stats,
        'edit_size_hist': hist,
    }


def empty_metrics():
    return {
        'username': None, 'edits': 0, 'article_edits': 0,
        'first_ts': None, 'last_ts': None, 'first_full': None, 'last_full': None,
        'first_date': None, 'last_date': None,
        'span_minutes': 0, 'active_minutes': 0,
        'rates': {'active_minutes': 0, 'first_last_minutes': 0, 'sleep_excluded_minutes': 0,
                  'span_minutes': 0, 'per_hour': 0, 'per_15m': 0, 'per_5m': 0},
        'active_buckets': {'hour_buckets': 0, 'm15_buckets': 0, 'm5_buckets': 0,
                           'per_hour_bucket': 0, 'per_15m_bucket': 0, 'per_5m_bucket': 0},
        'sessions': [], 'session_count': 0, 'session_avg_minutes': 0, 'session_total_minutes': 0,
        'hourly': [0] * 24, 'peak_hour': None, 'peak_hour_edits': 0,
        'ns_breakdown': {}, 'new_articles': 0, 'creations': [], 'creation_gaps': [],
        'creation_gap_stats': {'count': 0, 'avg_seconds': 0, 'median_seconds': 0,
                               'min_seconds': 0, 'max_seconds': 0, 'avg_minutes': 0, 'median_minutes': 0},
        'creation_gap_stats_all': {'count': 0, 'avg_seconds': 0, 'median_seconds': 0,
                                   'min_seconds': 0, 'max_seconds': 0, 'avg_minutes': 0, 'median_minutes': 0},
        'other_edits': 0, 'other_ns_breakdown': {},
        'sizes': {'articles': 0, 'avg_article_size': 0, 'median_article_size': 0,
                  'max_article_size': 0, 'min_article_size': 0,
                  'avg_bytes_added_per_article': 0, 'avg_edits_per_article': 0},
        'edit_size_hist': {'حذف (<0)': 0, '0': 0, '1–100': 0, '101–500': 0,
                           '501–2K': 0, '2K–10K': 0, '>10K': 0},
    }


def build_scope(revs_all):
    import math
    revs = [r for r in revs_all if r['ns'] == 0]            # all main stats: ns0 only
    other_revs = [r for r in revs_all if r['ns'] != 0]      # supplemental only
    users_out = {}
    for u in FIRST_PHASE:
        urevs = [r for r in revs if r['user'] == u]
        m = user_metrics(urevs) or empty_metrics()
        m['username'] = u
        orevs = [r for r in other_revs if r['user'] == u]
        m['other_edits'] = len(orevs)
        oc = Counter(ns_group(r['ns']) for r in orevs)
        m['other_ns_breakdown'] = dict(oc)
        users_out[u] = m

    hist_labels = ['حذف (<0)', '0', '1–100', '101–500', '501–2K', '2K–10K', '>10K']
    hist_total = {k: 0 for k in hist_labels}
    hourly_total = [0] * 24
    for m in users_out.values():
        for k in hist_labels:
            hist_total[k] += m['edit_size_hist'].get(k, 0)
        for h in range(24):
            hourly_total[h] += m['hourly'][h]

    # article-size distribution (unique ns0 pages, last rev_len per page)
    page_last = {}
    for r in revs:
        key = r['page_id']
        if key not in page_last or (r['lepoch'], r['rev_id']) >= page_last[key][0]:
            page_last[key] = ((r['lepoch'], r['rev_id']), r['length'])
    size_bins = [
        ('<1K', lambda x: x < 1000),
        ('1K–5K', lambda x: 1000 <= x < 5000),
        ('5K–10K', lambda x: 5000 <= x < 10000),
        ('10K–50K', lambda x: 10000 <= x < 50000),
        ('50K–100K', lambda x: 50000 <= x < 100000),
        ('>100K', lambda x: x >= 100000),
    ]
    size_hist = {label: 0 for label, _ in size_bins}
    for (_, length) in page_last.values():
        for label, fn in size_bins:
            if fn(length):
                size_hist[label] += 1
                break

    return {
        'users': users_out,
        'edit_size_hist_total': hist_total,
        'hourly_total': hourly_total,
        'article_size_hist_total': size_hist,
    }


def main():
    rows = load_rows()
    days_out = {}
    for d in DAYS:
        days_out[d] = build_scope([r for r in rows if r['date'] == d])
    all_out = build_scope(rows)

    data = {
        'meta': {
            'generated_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'first_phase_users': FIRST_PHASE,
            'days': DAYS,
            'session_gap_minutes': 30,
            'timezone': 'Asia/Kuwait (UTC+3)',
            'timezone_note': 'أوقات rev_timestamp في القاعدة بتوقيت UTC؛ تم تحويلها إلى توقيت الكويت (UTC+3) لحساب الأيام والساعات والجلسات والفواصل',
            'namespace_scope': '0 (نطاق المقالات فقط) — جميع المقاييس الأساسية محسوبة على تعديلات نطاق المقالات فقط؛ تعديلات النطاقات الأخرى معروضة بشكل منفصل في other_edits / other_ns_breakdown',
            'definitions': {
                'rates.per_hour': 'متوسط التعديلات في نطاق المقالات فقط في الساعة خلال زمن النشاط الفعلي (بدون فترات النوم/الانقطاع > 30 دقيقة). زمن النشاط = مجموع مدد الجلسات، كل جلسة بحد أدنى دقيقة.',
                'rates.per_15m': 'متوسط التعديلات لكل 15 دقيقة خلال زمن النشاط الفعلي (per_hour ÷ 4)',
                'rates.per_5m': 'متوسط التعديلات لكل 5 دقائق خلال زمن النشاط الفعلي (per_hour ÷ 12)',
                'rates.active_minutes': 'زمن النشاط الفعلي بالدقائق = مجموع مدد الجلسات (كل جلسة ≥ دقيقة واحدة)، بعد استبعاد أي فاصل > 30 دقيقة (نوم/انقطاع)',
                'rates.first_last_minutes': 'الفارق من أول تعديل إلى آخر تعديل (يشمل فترات الانقطاع) للمقارنة',
                'rates.sleep_excluded_minutes': 'الوقت المستبعد من فترة النشاط (فترات النوم/الانقطاع > 30 دقيقة)',
                'active_buckets.per_hour_bucket': 'متوسط التعديلات لكل ساعة نشطة (الساعة التي فيها تعديل واحد على الأقل)',
                'active_buckets.per_15m_bucket': 'متوسط التعديلات لكل فترة 15 دقيقة نشطة',
                'active_buckets.per_5m_bucket': 'متوسط التعديلات لكل فترة 5 دقائق نشطة',
                'sessions': 'الفترات الزمنية النشطة: تُقسَّم تعديلات المستخدم إلى جلسات بتوقيت الكويت؛ أي فاصل أكبر من 30 دقيقة يبدأ جلسة جديدة (تُستبعد فترات النوم من زمن النشاط)',
                'creation_gaps': 'الفاصل الزمني بالثواني بين كل إنشاء مقال جديد (نطاق 0، rev_parent_id=0) والإنشاء التالي لنفس المستخدم في نفس اليوم (بتوقيت الكويت)',
                'creation_gap_stats_all': 'نفس الفاصل لكن بين كل إنشاء والإنشاء التالي لنفس المستخدم في الفترة كلها (يشمل الفواصل بين الأيام/الليالي)',
                'other_edits': 'عدد تعديلات المستخدم في النطاقات الأخرى (خارج نطاق المقالات 0) — معلومات إضافية فقط ولا تدخل في أي إحصائية أساسية',
                'article_size_hist_total': 'توزيع أحجام المقالات (آخر rev_len) على فئات: <1K, 1K–5K, 5K–10K, 10K–50K, 50K–100K, >100K',
                'sizes.avg_article_size': 'متوسط حجم المقالة بالبايت (آخر rev_len لكل مقالة عدّلها المستخدم)',
                'sizes.avg_bytes_added_per_article': 'متوسط البايتات المضافة لكل مقالة',
                'edit_size_hist': 'توزيع أحجام التعديلات (فرق البايتات في نطاق 0) على فئات',
            },
            'source': {
                'host': 'arwiki.analytics.db.svc.wikimedia.cloud',
                'database': 'arwiki',
                'tool': 'lokasbot via ssh toolforge -> become lokasbot -> sql arwiki',
                'query': 'same revision_userindex JOIN query as fetch_activity.sh (activity_raw.tsv)',
                'utc_window': '2026-10-11 21:00:00 UTC <= rev_timestamp < 2026-10-22 21:00:00 UTC (Kuwait days 12..22)',
                'rows_all_namespaces': len(rows),
                'rows_ns0': len([r for r in rows if r['ns'] == 0]),
            },
        },
        'days': days_out,
        'all': all_out,
    }

    with open('analytics.json', 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))

    print('analytics.json written:', len([r for r in rows if r['ns'] == 0]), 'ns0 revisions of', len(rows), 'total (Kuwait day boundaries UTC+3)')
    a = all_out['users']
    for u in FIRST_PHASE:
        m = a[u]
        print(
            u,
            '| edits', m['edits'],
            '| active_min', m['active_minutes'],
            '| first-last_min', m['rates']['first_last_minutes'],
            '| per_h', m['rates']['per_hour'],
            '| per15', m['rates']['per_15m'],
            '| per5', m['rates']['per_5m'],
            '| sessions', m['session_count'],
            '| new', m['new_articles'],
            '| gap_avg_min', m['creation_gap_stats']['avg_minutes'],
            '| avg_size', m['sizes']['avg_article_size'],
        )


if __name__ == '__main__':
    main()
