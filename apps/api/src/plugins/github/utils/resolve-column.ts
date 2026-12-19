import db from "../../../database";
import {
  resolveWorkflowColumnSlug,
  type WorkflowResolutionDb,
} from "../../sync/resolve-workflow-column";

export async function resolveTargetStatus(
  projectId: string,
  eventType: string,
  fallbackStatus: string,
  database?: WorkflowResolutionDb,
  integration?: { id: string } | null,
): Promise<string>;
export async function resolveTargetStatus(
  projectId: string,
  eventType: string,
  fallbackStatus: string | null,
  database?: WorkflowResolutionDb,
  integration?: { id: string } | null,
): Promise<string | null>;
export async function resolveTargetStatus(
  projectId: string,
  eventType: string,
  fallbackStatus: string | null,
  database: WorkflowResolutionDb = db,
  // RFC 0001 WP6: the integration row of the event's binding. When present,
  // a repository-specific rule (integration_id = the binding) wins over the
  // type-wide fallback (integration_id IS NULL). Callers without binding
  // context may omit it and get today's type-wide behavior.
  integration?: { id: string } | null,
): Promise<string | null> {
  return resolveWorkflowColumnSlug(
    projectId,
    "github",
    eventType,
    fallbackStatus,
    database,
    integration,
  );
}
