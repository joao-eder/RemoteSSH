import type { Group } from "../../../shared/types";

export function resolveGroupPaths(groups: Group[]): Map<string, string> {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const resolved = new Map<string, string>();
  const visiting = new Set<string>();
  const visit = (group: Group): string => {
    const cached = resolved.get(group.id);
    if (cached) return cached;
    if (visiting.has(group.id)) return group.name;
    visiting.add(group.id);
    const parent = group.parentId ? byId.get(group.parentId) : undefined;
    const path = parent ? `${visit(parent)}/${group.name}` : group.name;
    visiting.delete(group.id);
    resolved.set(group.id, path);
    return path;
  };
  groups.forEach(visit);
  return resolved;
}

export function collectGroupPaths(groups: Group[], hostPaths: (string | undefined)[]): string[] {
  const paths = new Set(resolveGroupPaths(groups).values());
  for (const hostPath of hostPaths) {
    if (!hostPath) continue;
    const parts = hostPath.split("/").filter(Boolean);
    parts.forEach((_, index) => paths.add(parts.slice(0, index + 1).join("/")));
  }
  return [...paths].sort((a, b) => a.localeCompare(b));
}

export function parentGroupPath(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

export function groupName(path: string): string {
  return path.split("/").at(-1) ?? path;
}
