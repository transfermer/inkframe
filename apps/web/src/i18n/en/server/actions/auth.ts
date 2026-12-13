/** UI strings for src/server/actions/auth (English — the source of truth for the shape). */
const en = {
  passkey: "Passkey",
  tooManyAttemptsTry: (a: unknown) => `Too many attempts, try again in ${a} ${Number(a) === 1 ? "minute" : "minutes"}`,
  verificationTimedOutPlease: "Verification timed out, please try again",
  setupTokenNotConfigured: "SETUP_TOKEN is not configured on the server (at least 12 characters)",
  setupHasAlreadyBeen: "Setup has already been completed",
  incorrectSetupToken: "Incorrect SETUP_TOKEN",
  invalidGithubUsername: "Invalid GitHub username",
  verificationFailed: "Verification failed",
  passkeyVerificationFailed: "Passkey verification failed",
  passkeyNotFound: "Passkey not found",
  accountDisabled2: "Account disabled",
  passkeySign: "Passkey sign-in",
  onlySignMethodLink: "This is your only sign-in method — link GitHub or add another passkey first",
};

export default en;
