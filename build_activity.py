#!/usr/bin/env python3
"""Build activity.json from activity_raw.tsv (arwiki replica revision dump).

ALL statistics in activity.json are computed for the ARTICLE namespace
(namespace 0) ONLY. Raw TSV still contains all namespaces so that non-article
namespace activity can be reported separately in analytics.json.

Day boundaries & times use KUWAIT time (UTC+3).
Input TSV columns (from SQL in fetch_activity.sh):
  user_name, rev_id, rev_timestamp, rev_page, page_namespace,
  page_title, rev_len, parent_len, rev_parent_id
"""
import json
import datetime
import statistics
from collections import defaultdict

KUWAIT_OFFSET = datetime.timedelta(hours=3)
EPOCH_LOCAL = datetime.datetime(1970, 1, 1)

FIRST_PHASE = ['فيصل', 'Mishary94', 'أحمد ناجي', 'لوقا', 'بن خليف', 'Cestsalam', 'Ali.tinbo']
DAYS = [f'2026-10-{d:02d}' for d in range(12, 23)]


def empty_stats():
    return {
        'edits': 0,            # ns0 edits only
        'article_edits': 0,    # ns0 edits only (same as edits; kept for compatibility)
        'articles': 0,         # distinct ns0 pages
        'new_articles': 0,     # ns0 pages created (rev_parent_id == 0)
        'bytes_added': 0,      # sum of positive ns0 byte deltas
        'net_bytes': 0,        # sum of ns0 byte deltas (can be negative)
    }


def empty_user_extra():
    return {
        'avg_article_size': 0,
        'creation_gap_count': 0,
        'avg_creation_gap_minutes': 0,
        'avg_creation_gap_all_minutes': 0,
    }


def main():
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
            ts = ts.strip()
            # replica timestamps are UTC; convert to Kuwait time (UTC+3) for day grouping
            dt_utc = datetime.datetime.strptime(ts, '%Y%m%d%H%M%S')
            dt_kwt = dt_utc + KUWAIT_OFFSET
            date = dt_kwt.strftime('%Y-%m-%d')
            if date not in DAYS:
                continue
            if user not in FIRST_PHASE:
                continue
            kwt_epoch = (dt_kwt - EPOCH_LOCAL).total_seconds()
            rows.append({
                'user': user,
                'rev_id': int(rev_id),
                'ts': ts,
                'date': date,
                'page_id': int(page_id),
                'ns': int(ns),
                'title': title.replace('_', ' '),
                'length': int(length),
                'parent_len': int(parent_len),
                'parent_id': int(parent_id),
                'delta': int(length) - int(parent_len),
                'added': max(int(length) - int(parent_len), 0),
                'kwt_epoch': kwt_epoch,
                'kwt_time': dt_kwt.strftime('%H:%M:%S'),
            })

    # Main statistics: ARTICLE NAMESPACE ONLY (ns 0)
    ns0_rows = [r for r in rows if r['ns'] == 0]

    def gap_stats_for_creations(creations):
        """creations: list of rows (ns0, parent_id==0) sorted chronologically."""
        all_gaps = []
        same_day_gaps = []
        for a, b in zip(creations, creations[1:]):
            gap = b['kwt_epoch'] - a['kwt_epoch']
            all_gaps.append(gap)
            if a['date'] == b['date']:
                same_day_gaps.append(gap)
        return {
            'count_all': len(all_gaps),
            'avg_all_minutes': round(statistics.mean(all_gaps) / 60.0, 2) if all_gaps else 0,
            'median_all_minutes': round(statistics.median(all_gaps) / 60.0, 2) if all_gaps else 0,
            'count_same_day': len(same_day_gaps),
            'avg_same_day_minutes': round(statistics.mean(same_day_gaps) / 60.0, 2) if same_day_gaps else 0,
            'median_same_day_minutes': round(statistics.median(same_day_gaps) / 60.0, 2) if same_day_gaps else 0,
        }

    def aggregate(revs):
        """Aggregate ns0 revisions into totals + per-user structure."""
        totals = empty_stats()
        totals_pages = {}          # page_id -> last_rev_len
        totals_creations = []      # creation rows
        # per user structures
        users = {}
        for u in FIRST_PHASE:
            users[u] = {
                'username': u,
                'stats': empty_stats(),
                'pages': set(),
                'articles_map': defaultdict(lambda: {
                    'page_id': None, 'title': '', 'edits': 0,
                    'bytes_added': 0, 'net_bytes': 0, 'last_rev_len': 0, 'last_ts': '',
                    'created_ts': '', 'created_date': '', 'created_kwt_epoch': 0,
                }),
                'creations': [],
            }

        for r in revs:
            u = users[r['user']]
            u['stats']['edits'] += 1
            u['stats']['article_edits'] += 1
            u['stats']['bytes_added'] += r['added']
            u['stats']['net_bytes'] += r['delta']
            u['pages'].add(r['page_id'])
            totals['edits'] += 1
            totals['article_edits'] += 1
            totals['bytes_added'] += r['added']
            totals['net_bytes'] += r['delta']

            art = u['articles_map'][r['page_id']]
            art['page_id'] = r['page_id']
            art['title'] = r['title']
            art['edits'] += 1
            art['bytes_added'] += r['added']
            art['net_bytes'] += r['delta']
            if r['ts'] >= art['last_ts']:
                art['last_ts'] = r['ts']
                art['last_rev_len'] = r['length']
            if r['parent_id'] == 0:
                art['created_ts'] = r['ts']
                art['created_date'] = r['date']
                art['created_kwt_epoch'] = r['kwt_epoch']
                u['creations'].append(r)

        totals['articles'] = len({r['page_id'] for r in revs})
        for r_pages in revs:
            # last rev_len per page across all users
            key = r_pages['page_id']
            if key not in totals_pages or r_pages['ts'] >= totals_pages[key][0]:
                totals_pages[key] = (r_pages['ts'], r_pages['length'])
        totals['new_articles'] = sum(1 for r in revs if r['parent_id'] == 0)
        totals['avg_article_size'] = round(
            statistics.mean([v[1] for v in totals_pages.values()]), 1
        ) if totals_pages else 0

        users_out = []
        for u in FIRST_PHASE:
            info = users[u]
            info['stats']['articles'] = len(info['pages'])
            creations = sorted(info['creations'], key=lambda r: (r['kwt_epoch'], r['rev_id']))
            creations = list({r['page_id']: r for r in creations}.values())  # unique pages
            creations.sort(key=lambda r: (r['kwt_epoch'], r['rev_id']))
            info['stats']['new_articles'] = len(creations)
            gs = gap_stats_for_creations(creations)

            articles = sorted(
                info['articles_map'].values(),
                key=lambda a: (-a['edits'], -a['bytes_added'], a['title']),
            )
            sizes = [a['last_rev_len'] for a in articles]
            avg_size = round(statistics.mean(sizes), 1) if sizes else 0
            for a in articles:
                a.pop('last_ts', None)
                a.pop('created_ts', None)
                a.pop('created_date', None)
                a.pop('created_kwt_epoch', None)

            users_out.append({
                'username': info['username'],
                **info['stats'],
                'avg_article_size': avg_size,
                'creation_gap_count': gs['count_same_day'],
                'avg_creation_gap_minutes': gs['avg_same_day_minutes'],
                'avg_creation_gap_all_minutes': gs['avg_all_minutes'],
                'creation_gap_all_count': gs['count_all'],
                'creation_gap_stats': gs,
                'article_list': articles,
            })
        users_out.sort(key=lambda x: (-x['edits'], -x['articles'], x['username']))

        # combine creation gap stats across all users for totals
        all_creations = []
        placements = []
        for u in FIRST_PHASE:
            cre = sorted(users[u]['creations'], key=lambda r: (r['kwt_epoch'], r['rev_id']))
            placements.extend(cre)
        # aggregate gaps from per-user stats to avoid cross-user gaps
        total_gaps_all = sum(u['creation_gap_all_count'] for u in users_out)
        total_gaps_same = sum(u['creation_gap_count'] for u in users_out)
        sum_all_min = sum(u['avg_creation_gap_all_minutes'] * u['creation_gap_all_count'] for u in users_out)
        sum_same_min = sum(u['avg_creation_gap_minutes'] * u['creation_gap_count'] for u in users_out)
        totals['creation_gap_count'] = total_gaps_same
        totals['avg_creation_gap_minutes'] = round(sum_same_min / total_gaps_same, 2) if total_gaps_same else 0
        totals['creation_gap_all_count'] = total_gaps_all
        totals['avg_creation_gap_all_minutes'] = round(sum_all_min / total_gaps_all, 2) if total_gaps_all else 0
        return totals, users_out

    days_out = {}
    for d in DAYS:
        day_revs = [r for r in ns0_rows if r['date'] == d]
        totals, users_out = aggregate(day_revs)
        days_out[d] = {'date': d, 'totals': totals, 'users': users_out}

    all_totals, all_users = aggregate(ns0_rows)
    series = []
    for d in DAYS:
        t = days_out[d]['totals']
        series.append({
            'date': d,
            'edits': t['edits'],
            'article_edits': t['article_edits'],
            'articles': t['articles'],
            'new_articles': t['new_articles'],
            'bytes_added': t['bytes_added'],
        })

    data = {
        'meta': {
            'wiki': 'arwiki',
            'wiki_name': 'ويكيبيديا العربية',
            'namespace_scope': '0 (نطاق المقالات فقط)',
            'event': {
                'title': 'ماراثون جامعات حول العالم',
                'start': '2026-10-12',
                'end': '2026-10-22',
                'timezone': 'Asia/Kuwait (UTC+3)',
                'timezone_note': 'أوقات القاعدة بتوقيت UTC؛ تم تحويل الأيام إلى توقيت الكويت (UTC+3) في الحساب',
                'utc_window': '2026-10-11 21:00:00 UTC <= rev_timestamp < 2026-10-22 21:00:00 UTC',
            },
            'first_phase_users': FIRST_PHASE,
            'days': DAYS,
            'generated_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'sources': {
                'replica': {
                    'host': 'arwiki.analytics.db.svc.wikimedia.cloud',
                    'database': 'arwiki',
                    'tables': 'revision_userindex JOIN actor JOIN user JOIN page LEFT JOIN revision (parent)',
                    'tool': 'lokasbot via ssh toolforge -> become lokasbot -> sql arwiki',
                    'raw_rows_all_namespaces': len(rows),
                    'ns0_rows': len(ns0_rows),
                },
            },
            'definitions': {
                'edits': 'عدد التعديلات في نطاق المقالات فقط (namespace 0) — جميع الأرقام محسوبة على نطاق المقالات فقط',
                'article_edits': 'التعديلات في نطاق المقالات فقط (namespace 0)',
                'articles': 'عدد المقالات الفريدة (نطاق 0) التي عُدّلت',
                'new_articles': 'عدد المقالات الجديدة المنشأة (نطاق 0، rev_parent_id = 0)',
                'bytes_added': 'مجموع البايتات المضافة (الفروق الموجبة فقط) في نطاق 0',
                'net_bytes': 'صافي تغيّر البايتات في نطاق 0 (يشمل الحذف)',
                'avg_article_size': 'متوسط حجم المقالة بالبايت (آخر rev_len لكل مقالة في النطاق)',
                'avg_creation_gap_minutes': 'متوسط الفاصل الزمني بالدقائق بين إنشاء مقال جديد والإنشاء التالي لنفس المستخدم في نفس اليوم (توقيت الكويت)',
                'avg_creation_gap_all_minutes': 'متوسط الفاصل الزمني بالدقائق بين كل إنشاء مقال جديد والإنشاء التالي لنفس المستخدم في الفترة (يشمل الفواصل بين الأيام)',
                'article_list': 'لكل مقالة: page_id, title, edits, bytes_added, net_bytes, last_rev_len',
            },
        },
        'series': series,
        'days': days_out,
        'all': {'date': 'all', 'totals': all_totals, 'users': all_users},
    }

    with open('activity.json', 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print('activity.json written: ns0 rows', len(ns0_rows), 'of', len(rows), 'total rows')
    print('all totals:', all_totals)
    for d in DAYS:
        t = days_out[d]['totals']
        print(d, 'edits', t['edits'], 'articles', t['articles'], 'new', t['new_articles'], 'bytes+', t['bytes_added'])


if __name__ == '__main__':
    main()
