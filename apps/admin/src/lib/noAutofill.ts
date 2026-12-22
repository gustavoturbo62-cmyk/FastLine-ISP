/**
 * Standard attributes that discourage browsers and password managers
 * (Chrome/Edge, Safari, 1Password, Bitwarden, LastPass, Dashlane)
 * from auto-filling administrative form fields.
 */
export const NO_AUTOFILL_INPUT_PROPS = {
  autoComplete: 'off',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/**
 * Stronger attributes for secret/password/API-key fields created by admins
 * so browsers do not inject the current user's saved login password.
 */
export const NO_AUTOFILL_SECRET_PROPS = {
  autoComplete: 'new-password',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;
