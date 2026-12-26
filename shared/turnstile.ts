export const checks = ['login', 'register', 'reset', 'suggestion'] as const;
export type Check = typeof checks[number];
export type VerificationPolicy = { configured: boolean; enabled: Check[] };

export function validChecks(list: unknown): list is Check[] {
  return Array.isArray(list) && list.length <= checks.length &&
    list.every(v => checks.includes(v)) && new Set(list).size === list.length;
}

export function checkFor(action: string): Check {
  if (action === 'register' || action === 'suggestion' || action === 'reset') return action;
  return 'login';
}
