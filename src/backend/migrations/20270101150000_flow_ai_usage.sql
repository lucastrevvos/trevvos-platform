-- migrate:up
-- Metadata-only usage ledger (ADR 0003). Never store titles, items, prompts or responses.
-- user_id becomes NULL when the Flow account is deleted; the row still counts globally.
CREATE TABLE trevvos_todo.ai_usage (
  id uuid PRIMARY KEY,
  user_id uuid,
  operation text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','SUCCEEDED','FAILED')),
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz
);
CREATE INDEX flow_ai_usage_created ON trevvos_todo.ai_usage(created_at);
CREATE INDEX flow_ai_usage_user ON trevvos_todo.ai_usage(user_id, created_at);
-- migrate:down
LOCK TABLE trevvos_todo.ai_usage IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM trevvos_todo.ai_usage) THEN
   RAISE EXCEPTION 'Flow AI usage ledger must be preserved';
 END IF;
END $$;
DROP TABLE trevvos_todo.ai_usage;
