-- sealText stores enc:v1: plus base64url(28 header bytes + JSON string).
-- Worst case: 500 UTF-16 units, each escaped to six bytes, and two quotes.
-- Keep the legacy plaintext limit and the status/scope checks intact.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE digital_support_cases
  DROP CONSTRAINT digital_support_cases_values,
  ADD CONSTRAINT digital_support_cases_values CHECK (
    (
      length(trim(question)) BETWEEN 4 AND 500 OR
      (
        length(question) BETWEEN 501 AND 4047
        AND question ~ '^enc:v1:[A-Za-z0-9_-]+$'
      )
    )
    AND status IN ('open', 'answered', 'closed')
    AND scope IN ('private', 'public')
  ) NOT VALID;
COMMIT;

-- Validate without holding the exclusive DDL lock during the table scan.
ALTER TABLE digital_support_cases VALIDATE CONSTRAINT digital_support_cases_values;
