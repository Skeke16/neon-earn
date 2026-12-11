// Removes the `sslmode` parameter from a PostgreSQL connection string.
//
// node-postgres lets the connection string override the `ssl` option, and for sslmode=require/prefer/
// verify-ca it prints a SECURITY WARNING on every start. Our pools always pass an explicit `ssl` option
// (certificate verification on, or off only for local CI with PGSSLMODE=disable), so the parameter is
// redundant. Dropping it keeps the same verify-full behaviour without the warning or the surprise of
// the URL silently changing the TLS policy.
export function withoutSslMode(connectionString) {
  if (typeof connectionString !== 'string') return connectionString;
  return connectionString.replace(/([?&])sslmode=[^&#]*(&?)/i, (_match, separator, trailingAmpersand) => (trailingAmpersand ? separator : ''));
}
