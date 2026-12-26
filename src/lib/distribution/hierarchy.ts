/**
 * Distribution agent hierarchy validator.
 *
 * Canonical tree:
 *   COMPANY_DIRECT → MASTER_AGENT → SUPER_AGENT → AGENT → (Customer orders)
 *
 * Rejects:
 *   - Self-parenting
 *   - Circular references (arbitrary depth)
 *   - Cross-tenant parent references
 *   - Invalid inverted tiers (e.g. MASTER_AGENT reporting to AGENT)
 */

export const AGENT_TIERS = ["COMPANY_DIRECT", "MASTER_AGENT", "SUPER_AGENT", "AGENT"] as const;
export type AgentTier = (typeof AGENT_TIERS)[number];

const TIER_RANK: Record<AgentTier, number> = {
  COMPANY_DIRECT: 0,
  MASTER_AGENT: 1,
  SUPER_AGENT: 2,
  AGENT: 3,
};

export interface AgentNode {
  id: string;
  tenantId: string;
  agentTier: AgentTier;
  parentAgentId: string | null;
}

export class HierarchyValidationError extends Error {
  constructor(
    public readonly code:
      | "SELF_PARENT"
      | "CROSS_TENANT_PARENT"
      | "PARENT_NOT_FOUND"
      | "INVALID_TIER_EDGE"
      | "CYCLE_DETECTED",
    message: string,
  ) {
    super(message);
    this.name = "HierarchyValidationError";
  }
}

export function isValidTierEdge(parentTier: AgentTier, childTier: AgentTier): boolean {
  return TIER_RANK[parentTier] < TIER_RANK[childTier];
}

export function validateAgentHierarchyAssignment(input: {
  agentId: string;
  tenantId: string;
  agentTier: AgentTier;
  proposedParentId: string | null;
  existingNodes: readonly AgentNode[];
}): void {
  const { agentId, tenantId, agentTier, proposedParentId, existingNodes } = input;
  if (proposedParentId === null) {
    return;
  }
  if (proposedParentId === agentId) {
    throw new HierarchyValidationError("SELF_PARENT", "An agent cannot be its own parent");
  }
  const byId = new Map(existingNodes.map((n) => [n.id, n]));
  const parent = byId.get(proposedParentId);
  if (!parent) {
    throw new HierarchyValidationError("PARENT_NOT_FOUND", `Parent agent ${proposedParentId} does not exist`);
  }
  if (parent.tenantId !== tenantId) {
    throw new HierarchyValidationError(
      "CROSS_TENANT_PARENT",
      "Cross-tenant agent hierarchy assignment is strictly prohibited",
    );
  }
  if (!isValidTierEdge(parent.agentTier, agentTier)) {
    throw new HierarchyValidationError(
      "INVALID_TIER_EDGE",
      `${agentTier} cannot report to ${parent.agentTier} (must follow COMPANY_DIRECT -> MASTER_AGENT -> SUPER_AGENT -> AGENT)`,
    );
  }

  // Walk upward from proposedParentId to ensure agentId never appears (cycle guard).
  const visited = new Set<string>([agentId]);
  let cursor: string | null = proposedParentId;
  while (cursor !== null) {
    if (visited.has(cursor)) {
      throw new HierarchyValidationError(
        "CYCLE_DETECTED",
        `Assigning ${proposedParentId} as parent of ${agentId} creates a hierarchy cycle`,
      );
    }
    visited.add(cursor);
    const node = byId.get(cursor);
    cursor = node?.parentAgentId ?? null;
  }
}

/** Collect all descendant agent IDs in the same tenant (used for scoped tree views). */
export function collectDownlineAgentIds(rootAgentId: string, existingNodes: readonly AgentNode[]): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const node of existingNodes) {
    if (!node.parentAgentId) continue;
    const list = childrenByParent.get(node.parentAgentId) ?? [];
    list.push(node.id);
    childrenByParent.set(node.parentAgentId, list);
  }
  const result: string[] = [];
  const queue: string[] = [rootAgentId];
  const seen = new Set<string>([rootAgentId]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const childId of childrenByParent.get(current) ?? []) {
      if (seen.has(childId)) continue;
      seen.add(childId);
      result.push(childId);
      queue.push(childId);
    }
  }
  return result;
}
