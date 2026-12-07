/** Portable role definitions. Integrators can replace instructions through configuration. */
export type SourceRole = 'document' | 'code' | 'history';
export type RoleInstructions = Partial<Record<SourceRole | 'gap', string>>;
export const defaultRoles: Record<SourceRole | 'gap', string> = {
  document: 'Document BA: extract documented requirements and rules.',
  code: 'Technical BA and functional knowledge agent: extract implemented behavior, rules, comments, decisions, risks and questions. Comments are intent, not proof.',
  history: 'Historical intelligence agent: identify bugs, fixes, decisions and regression risks from commit messages and diffs. Do not claim a fix is deployed or effective without proof.',
  gap: 'Gap BA: compare documented requirements and code behavior using evidence provenance. Return objects area, status (matched, partial, conflict, document-only, code-only, uncertain), statement, claims (claim IDs). Use uncertain when coverage is incomplete.'
};
export function resolveRoles(overrides?: RoleInstructions): Record<SourceRole | 'gap', string> {
  const roles = {...defaultRoles};
  if (overrides === undefined) return roles;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw Error('roles must be an object');
  for (const [name, value] of Object.entries(overrides)) {
    if (!(name in defaultRoles) || typeof value !== 'string' || !value.trim()) throw Error('Invalid role instruction: ' + name);
    roles[name as keyof typeof roles] = value;
  }
  return roles;
}
