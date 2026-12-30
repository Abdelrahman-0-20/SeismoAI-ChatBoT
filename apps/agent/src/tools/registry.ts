export type ToolDef = { name: string; description: string; sensitive: boolean };

// Milestone A: read-only. No tools are registered; definitely no sensitive tools.
// Least-privilege matrix is enforced by construction: absent tool = cannot be called.
export class ToolRegistry {
  private tools = new Map<string, ToolDef>();
  register(tool: ToolDef): void { this.tools.set(tool.name, tool); }
  list(): ToolDef[] { return [...this.tools.values()]; }
  sensitiveTools(): ToolDef[] { return this.list().filter((t) => t.sensitive); }
}

export function defaultRegistry(): ToolRegistry { return new ToolRegistry(); }
