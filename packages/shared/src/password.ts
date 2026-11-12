/**
 * Friendly password-strength hint for sign-up/reset forms. This is guidance only — the real
 * protections are the minimum length and Supabase's leaked-password check on the server.
 */
export type PasswordStrength = 'too_short' | 'weak' | 'okay' | 'strong';

const COMMON = new Set([
  'password123',
  'password1234',
  '1234567890',
  'qwertyuiop',
  'iloveyou12',
  'letmein123',
  'welcome123',
  'pawpilot123',
]);

export function passwordStrength(pw: string, minLength = 10): PasswordStrength {
  if (pw.length < minLength) return 'too_short';
  if (COMMON.has(pw.toLowerCase()) || /^(.)\1+$/.test(pw)) return 'weak';
  let classes = 0;
  if (/[a-z]/.test(pw)) classes++;
  if (/[A-Z]/.test(pw)) classes++;
  if (/[0-9]/.test(pw)) classes++;
  if (/[^A-Za-z0-9]/.test(pw)) classes++;
  if (pw.length >= 16 || (pw.length >= 12 && classes >= 3)) return 'strong';
  if (classes >= 2) return 'okay';
  return 'weak';
}

export const PASSWORD_STRENGTH_LABEL: Record<PasswordStrength, string> = {
  too_short: 'Too short',
  weak: 'Weak — try a longer phrase',
  okay: 'Okay',
  strong: 'Strong',
};
