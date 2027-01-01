-- migrate:up
-- Fail closed if the old schema already exists. Import only after backup/review.
CREATE SCHEMA trevvos_todo;
CREATE TYPE trevvos_todo."TodoMemberRole" AS ENUM ('OWNER','EDITOR','VIEWER');
CREATE TYPE trevvos_todo."TodoInviteRole" AS ENUM ('EDITOR','VIEWER');
CREATE TABLE trevvos_todo.guests (
 id uuid PRIMARY KEY, created_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'), last_seen_at timestamp(3)
);
CREATE TABLE trevvos_todo.lists (
 id uuid PRIMARY KEY, title text NOT NULL, owner_guest_id uuid NOT NULL REFERENCES trevvos_todo.guests(id),
 created_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'), updated_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
);
CREATE TABLE trevvos_todo.list_members (
 list_id uuid REFERENCES trevvos_todo.lists(id) ON DELETE CASCADE, guest_id uuid REFERENCES trevvos_todo.guests(id) ON DELETE CASCADE,
 role trevvos_todo."TodoMemberRole" NOT NULL, joined_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'), PRIMARY KEY(list_id,guest_id)
);
CREATE INDEX flow_members_guest ON trevvos_todo.list_members(guest_id);
CREATE TABLE trevvos_todo.todo_items (
 id uuid PRIMARY KEY, list_id uuid NOT NULL REFERENCES trevvos_todo.lists(id) ON DELETE CASCADE, text text NOT NULL,
 is_done boolean NOT NULL DEFAULT false, position integer NOT NULL DEFAULT 0,
 created_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'), updated_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
 updated_by_guest_id uuid REFERENCES trevvos_todo.guests(id) ON DELETE SET NULL, version integer NOT NULL DEFAULT 1
);
CREATE INDEX flow_items_list ON trevvos_todo.todo_items(list_id);
CREATE TABLE trevvos_todo.invites (
 id uuid PRIMARY KEY, list_id uuid NOT NULL REFERENCES trevvos_todo.lists(id) ON DELETE CASCADE,
 token text NOT NULL UNIQUE, role trevvos_todo."TodoInviteRole" NOT NULL DEFAULT 'EDITOR',
 expires_at timestamp(3) NOT NULL, max_uses integer NOT NULL DEFAULT 50, uses integer NOT NULL DEFAULT 0, revoked boolean NOT NULL DEFAULT false,
 created_by_guest_id uuid NOT NULL REFERENCES trevvos_todo.guests(id), created_at timestamp(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
);
CREATE TABLE trevvos_todo.account_links (
 user_id uuid PRIMARY KEY, guest_id uuid NOT NULL UNIQUE REFERENCES trevvos_todo.guests(id), created_at timestamptz NOT NULL DEFAULT now()
);
-- migrate:down
LOCK TABLE trevvos_todo.account_links, trevvos_todo.invites, trevvos_todo.todo_items,
 trevvos_todo.list_members, trevvos_todo.lists, trevvos_todo.guests IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM trevvos_todo.guests)
 OR EXISTS (SELECT 1 FROM trevvos_todo.account_links) THEN
  RAISE EXCEPTION 'Flow rollback requires a reviewed data preservation plan';
 END IF;
END $$;
DROP TABLE trevvos_todo.account_links,trevvos_todo.invites,trevvos_todo.todo_items,
 trevvos_todo.list_members,trevvos_todo.lists,trevvos_todo.guests;
DROP TYPE trevvos_todo."TodoMemberRole",trevvos_todo."TodoInviteRole";
DROP SCHEMA trevvos_todo;
