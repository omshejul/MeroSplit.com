// A bounded browsing snapshot never overwrites the complete legacy/recovery cache.
// Select the latest row in SQLite so an old large complete snapshot is not parsed.
export const visibleGroups = `WITH snapshots AS (
  SELECT id,kind,snapshot,0 AS priority FROM groups_cache WHERE owner=?
  UNION ALL SELECT id,kind,snapshot,1 AS priority FROM group_summaries WHERE owner=?
), ranked AS (SELECT *,row_number() OVER (PARTITION BY id ORDER BY json_extract(snapshot,'$.version') DESC,priority DESC) AS rank FROM snapshots)
SELECT id,kind,snapshot FROM ranked WHERE rank=1`;
