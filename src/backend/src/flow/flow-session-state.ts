import { GoneException, UnauthorizedException } from "@nestjs/common";

export const FLOW_SESSION_SQL = `
  SELECT s.created_at, d.deleted_at,
    COALESCE(s.created_at <= d.deleted_at, false) AS deleted
  FROM identity.sessions s
  LEFT JOIN trevvos_todo.account_deletions d ON d.user_id=s.user_id
  WHERE s.id=$1 AND s.user_id=$2
    AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
`;
export type FlowSessionRow = {
  created_at: Date;
  deleted_at: Date | null;
  deleted: boolean;
};
export function checkFlowSession(row: FlowSessionRow | undefined) {
  if (!row) throw new UnauthorizedException();
  if (row.deleted)
    throw new GoneException({
      code: "FLOW_ACCOUNT_DELETED",
      message: "Flow account deleted",
    });
  return row;
}
