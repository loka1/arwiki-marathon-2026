#!/usr/bin/env bash
# Fetch all revisions made by the 7 first-phase users during the event period
# (2026-10-12 .. 2026-10-22, KUWAIT time UTC+3) from the arwiki analytics database replica,
# Day boundaries are Kuwait time (UTC+3): 2026-10-12 00:00 KWT = 2026-10-11 21:00 UTC,
# 2026-10-22 24:00 KWT = 2026-10-22 21:00 UTC. Then rebuild activity.json + analytics.json.
set -euo pipefail
cd "$(dirname "$0")"

ssh -o BatchMode=yes -o ConnectTimeout=10 toolforge \
  "become lokasbot bash -s" <<'EOF' > activity_raw.tsv
sql -N arwiki "
SELECT u.user_name,
       r.rev_id,
       r.rev_timestamp,
       r.rev_page,
       p.page_namespace,
       p.page_title,
       r.rev_len,
       COALESCE(pp.rev_len, 0) AS parent_len,
       r.rev_parent_id
FROM revision_userindex r
JOIN actor a ON a.actor_id = r.rev_actor
JOIN user u ON u.user_id = a.actor_user
JOIN page p ON p.page_id = r.rev_page
LEFT JOIN revision pp ON pp.rev_id = r.rev_parent_id
WHERE u.user_name IN ('فيصل','Mishary94','أحمد ناجي','لوقا','بن خليف','Cestsalam','Ali.tinbo')
  AND r.rev_timestamp >= '20261011210000' AND r.rev_timestamp < '20261022210000'
ORDER BY r.rev_timestamp, r.rev_id;"
EOF

python3 build_activity.py
python3 build_analytics.py
