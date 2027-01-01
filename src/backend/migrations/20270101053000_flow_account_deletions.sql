-- migrate:up
-- Retain only a technical cutoff to reject pre-deletion Flow sessions and
-- allow devices to purge their previous local data after a fresh login.
CREATE TABLE trevvos_todo.account_deletions (
  user_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL
);
-- migrate:down
LOCK TABLE trevvos_todo.account_deletions IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM trevvos_todo.account_deletions) THEN
   RAISE EXCEPTION 'Flow deletion cutoffs must be preserved';
 END IF;
END $$;
DROP TABLE trevvos_todo.account_deletions;
