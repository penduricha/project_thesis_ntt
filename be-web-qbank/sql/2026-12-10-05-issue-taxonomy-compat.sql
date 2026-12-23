-- Idempotent taxonomy alignment for databases initialized before the proposal-gap remediation.
-- Run after 2026-11-19-02-business-tables.sql and 2026-11-19-03-eval-tables.sql.
-- This updates labels/flags only: legacy codes and all historical rows are retained.

SET NAMES utf8mb4;

INSERT INTO ntt_issue_types (issue_type, label_vi, is_evaluated, sort_order)
VALUES ('grammar', 'Ngữ pháp và diễn đạt', 1, 20),
       ('presentation', 'Trình bày / diễn đạt (legacy; quy đổi sang ngữ pháp và diễn đạt)', 0, 30),
       ('style', 'Văn phong / nhất quán thuật ngữ (legacy; không tính điểm)', 0, 60)
ON DUPLICATE KEY UPDATE label_vi = VALUES(label_vi),
                        is_evaluated = VALUES(is_evaluated),
                        sort_order = VALUES(sort_order);

-- Collapse legacy presentation predictions/labels into grammar at read time. Keep the original
-- issue_type values in ntt_eval_labels and ntt_eval_predictions for auditability.
-- Only adjudicated items from this run's dataset/split enter the denominator; this view therefore
-- includes false negatives and true negatives as well as the positive counts.
CREATE OR REPLACE VIEW vw_eval_confusion AS
SELECT r.run_id,
       r.run_label,
       r.split,
       it.issue_type,
       SUM(CASE WHEN l.item_id IS NOT NULL AND p.item_id IS NOT NULL THEN 1 ELSE 0 END) AS tp,
       SUM(CASE WHEN l.item_id IS NULL AND p.item_id IS NOT NULL THEN 1 ELSE 0 END)     AS fp,
       SUM(CASE WHEN l.item_id IS NOT NULL AND p.item_id IS NULL THEN 1 ELSE 0 END)     AS fn,
       SUM(CASE WHEN l.item_id IS NULL AND p.item_id IS NULL THEN 1 ELSE 0 END)         AS tn
FROM ntt_eval_runs r
         JOIN ntt_eval_items ei
              ON ei.dataset_version = r.dataset_version
                  AND ei.split = r.split
                  AND ei.gold_status IN ('clean', 'has_errors')
         CROSS JOIN ntt_issue_types it
         LEFT JOIN (
             SELECT DISTINCT run_id,
                             item_id,
                             CASE WHEN issue_type = 'presentation' THEN 'grammar' ELSE issue_type END AS issue_type
             FROM ntt_eval_predictions
         ) p ON p.run_id = r.run_id AND p.item_id = ei.item_id AND p.issue_type = it.issue_type
         LEFT JOIN (
             SELECT DISTINCT item_id,
                             CASE WHEN issue_type = 'presentation' THEN 'grammar' ELSE issue_type END AS issue_type
             FROM ntt_eval_labels
             WHERE stage = 'gold'
         ) l ON l.item_id = ei.item_id AND l.issue_type = it.issue_type
WHERE it.is_evaluated = b'1'
  AND it.issue_type NOT IN ('presentation', 'style')
GROUP BY r.run_id, r.run_label, r.split, it.issue_type;

-- Spot-check after applying:
-- SELECT issue_type, is_evaluated, label_vi FROM ntt_issue_types ORDER BY sort_order;
-- SELECT run_id, run_label, issue_type, tp, fp, fn, tn FROM vw_eval_confusion ORDER BY run_id, issue_type;
