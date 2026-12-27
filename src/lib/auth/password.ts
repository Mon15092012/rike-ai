export interface PasswordCheck {
  minLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
}

export function checkPassword(password: string): PasswordCheck {
  return {
    minLength: password.length >= 8,
    hasLetter: /[A-Za-z]/.test(password),
    hasNumber: /\d/.test(password),
  };
}

export function isPasswordStrong(password: string): boolean {
  const check = checkPassword(password);
  return check.minLength && check.hasLetter && check.hasNumber;
}

export function passwordStrengthScore(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  const check = checkPassword(password);
  const passed = [check.minLength, check.hasLetter, check.hasNumber].filter(Boolean).length;
  if (passed <= 1) return 1;
  if (passed === 2) return 2;
  return 3;
}
