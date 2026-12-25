#!/usr/bin/env bash
# Rebuild data.json for the Arabic Wikipedia contest participants.
# Source of truth: the analytics database replica, queried through the
# Toolforge tool account `lokasbot` (ssh alias `toolforge` -> lokas7755,
# then `become lokasbot`). Optionally cross-checks the Wikimedia API batch.
set -euo pipefail
cd "$(dirname "$0")"

USERS=(
  'فيصل' 'Mishary94' 'بن خليف' 'Yaz1998' 'Yacoup almahdi' 'Coco Tweets'
  'Cestsalam' 'أبو صفوان فهد' 'SsoudQ8' 'Ali.tinbo' 'لطيفة النوفلية'
  'أحمد ناجي' 'لوقا'
)

INLIST=""
for u in "${USERS[@]}"; do
  INLIST+="${INLIST:+,}'${u}'"
done

SQL="SELECT user_id, user_name, user_editcount, user_registration FROM user WHERE user_name IN (${INLIST});"

ssh -o BatchMode=yes -o ConnectTimeout=10 toolforge \
  "become lokasbot bash -s" <<EOF > replica_raw.tsv
sql -N arwiki "${SQL}"
EOF

# Cross-check with Wikimedia API batch (run on Toolforge so it has network)
ssh -o BatchMode=yes -o ConnectTimeout=10 toolforge \
  "become lokasbot python3 -" <<'PY' > api_batch.json
import json, urllib.parse, urllib.request
users = ['فيصل','Mishary94','بن خليف','Yaz1998','Yacoup almahdi','Coco Tweets','Cestsalam','أبو صفوان فهد','SsoudQ8','Ali.tinbo','لطيفة النوفلية','أحمد ناجي','لوقا']
params = {
    'action': 'query', 'format': 'json', 'list': 'users',
    'ususers': '|'.join(users), 'usprop': 'editcount|registration',
}
url = 'https://ar.wikipedia.org/w/api.php?' + urllib.parse.urlencode(params)
req = urllib.request.Request(url, headers={'User-Agent': 'LokasBotContest/1.0 (https://meta.wikimedia.org/wiki/User:Lokas7755)'})
data = json.load(urllib.request.urlopen(req, timeout=30))
print(json.dumps({'url': url, 'response': data}, ensure_ascii=False, indent=2))
PY

python3 - <<'PY'
import datetime, json

rows = [l.split('\t') for l in open('replica_raw.tsv', encoding='utf-8').read().strip().splitlines() if l.strip()]
api = json.load(open('api_batch.json', encoding='utf-8'))['response']['query']['users']
api_map = {u['name']: u for u in api}
assert len(rows) == len(api_map) == 13, (len(rows), len(api_map))

def iso(ts):
    if ts in ('', 'NULL', '0'):
        return None
    return datetime.datetime.strptime(ts, '%Y%m%d%H%M%S').strftime('%Y-%m-%dT%H:%M:%SZ')

participants = []
for uid, name, ec, reg in rows:
    ec = int(ec)
    assert api_map[name]['editcount'] == ec, (name, ec, api_map[name]['editcount'])
    participants.append({
        'user_id': int(uid),
        'username': name,
        'editcount': ec,
        'registration': iso(reg),
        'category': 1 if ec > 1000 else 2,
        'category_label': 'الفئة الأولى (أكثر من 1000 تعديل)' if ec > 1000 else 'الفئة الثانية (أقل من 1000 تعديل)',
    })

participants.sort(key=lambda p: (p['category'], -p['editcount'], p['username']))
cat1 = [p for p in participants if p['category'] == 1]
cat2 = [p for p in participants if p['category'] == 2]

data = {
    'meta': {
        'wiki': 'arwiki',
        'wiki_name': 'ويكيبيديا العربية',
        'event': {
            'title': 'مسابقة التحرير',
            'start': '12 أكتوبر',
            'end': '22 أكتوبر',
            'organizers': ['Mohammed Qays', 'روتانا'],
        },
        'prizes': {
            'category_1': {'first': '150 دولار', 'second': '100 دولار', 'rule': 'المستخدمون الذين يملكون أكثر من 1000 تعديل'},
            'category_2': {'first': '150 دولار', 'second': '100 دولار', 'rule': 'المستخدمون الذين يملكون أقل من 1000 تعديل'},
        },
        'sources': {
            'replica': {
                'cluster': 'analytics',
                'host': 'arwiki.analytics.db.svc.wikimedia.cloud',
                'database': 'arwiki',
                'table': 'user (user_id, user_name, user_editcount, user_registration)',
                'tool': 'lokasbot via ssh toolforge -> become lokasbot -> sql arwiki',
            },
            'api': {
                'endpoint': 'https://ar.wikipedia.org/w/api.php',
                'params': 'action=query&format=json&list=users&ususers=<13 users>|&usprop=editcount|registration',
            },
        },
        'fetched_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'total_participants': len(participants),
        'category_1_count': len(cat1),
        'category_2_count': len(cat2),
    },
    'first_phase_usernames': [p['username'] for p in cat1],
    'participants': participants,
}
json.dump(data, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('data.json written:', len(cat1), 'first phase,', len(cat2), 'second phase')
PY
