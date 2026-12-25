/**
 * Everyone is the demo user. For tests and local demos only: besides the two flags, it is
 * refused as soon as real sign-in or the real table is configured, so a flag left over in
 * a deployment can't open other people's projects.
 */
export const authBypass = () =>
  process.env.KLARITY_AUTH_DISABLED === "1" &&
  process.env.KLARITY_FIXTURES === "1" &&
  !process.env.AMPLIFY_BACKEND_URL &&
  !process.env.KLARITY_TABLE;
