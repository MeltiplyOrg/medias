INSERT INTO assets (
  id, org_id, brand_profile_id, uploaded_by, asset_type, title,
  duration_sec, file_size, mime_type, width, height, status, original_filename, finalized_at
)
SELECT ('da000000-0000-4000-8000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid,
  brand.org_id, brand.id, '10000000-0000-4000-8000-000000000001',
  CASE WHEN n > 45 THEN 'video' ELSE 'image' END,
  'Studio still ' || lpad(n::text, 2, '0'),
  CASE WHEN n > 45 THEN 30 END,
  196608,
  CASE WHEN n > 45 THEN 'video/mp4' ELSE 'image/webp' END,
  1080, 1080, 'ready',
  'still-' || lpad(n::text, 2, '0') || CASE WHEN n > 45 THEN '.mp4' ELSE '.webp' END,
  now()
FROM generate_series(1, 60) AS n
JOIN brand_profiles AS brand ON brand.id = (ARRAY[
  'c0000000-0000-4000-8000-000000000001',
  'c0000000-0000-4000-8000-000000000002',
  'c4000000-0000-4000-8000-000000000001'
]::uuid[])[1 + n % 3];

CREATE TEMP TABLE preview_media_pick AS
WITH wanted AS (
  SELECT post.id AS post_id, post.org_id, post.brand_profile_id, post.created_at,
    CASE WHEN EXISTS (
      SELECT 1 FROM post_targets AS target
      JOIN platform_accounts AS account ON account.id = target.platform_account_id
      WHERE target.post_id = post.id AND account.platform IN ('youtube', 'tiktok')
    ) THEN 'video' ELSE 'image' END AS asset_type
  FROM posts AS post
  WHERE left(post.id::text, 8) IN ('4f100000', '5c000000', '5f000000')
), turns AS (
  SELECT wanted.*, row_number() OVER (
    PARTITION BY brand_profile_id, asset_type ORDER BY created_at, post_id
  ) - 1 AS turn
  FROM wanted
), library AS (
  SELECT id, brand_profile_id, asset_type,
    row_number() OVER (PARTITION BY brand_profile_id, asset_type ORDER BY id) - 1 AS slot,
    count(*) OVER (PARTITION BY brand_profile_id, asset_type) AS slots
  FROM assets
  WHERE left(id::text, 8) = 'da000000'
)
SELECT turns.post_id, turns.org_id, turns.brand_profile_id, library.id AS asset_id
FROM turns
JOIN library ON library.brand_profile_id = turns.brand_profile_id
  AND library.asset_type = turns.asset_type AND library.slot = turns.turn % library.slots;

DELETE FROM post_attachments WHERE post_id IN (SELECT post_id FROM preview_media_pick);

INSERT INTO post_attachments (post_id, asset_id, org_id, brand_profile_id, position)
SELECT post_id, asset_id, org_id, brand_profile_id, 0 FROM preview_media_pick;

UPDATE post_targets SET attachment_ids = ARRAY[pick.asset_id]
FROM preview_media_pick AS pick WHERE post_targets.post_id = pick.post_id;

UPDATE distributions SET attachment_ids = ARRAY[pick.asset_id]
FROM preview_media_pick AS pick WHERE distributions.post_id = pick.post_id;
