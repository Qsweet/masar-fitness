/** Only the lab runtime role may access the private staging database. */
export function isPreviewDatabase(db: URL): boolean {
  if (!["postgresql:", "postgres:"].includes(db.protocol)) return false;
  if (db.search || db.hash) return false;
  if (db.hostname === "postgres") {
    return db.port === "5432" && db.username === "app_staging" && db.pathname === "/masar_staging";
  }
  return (
    (db.hostname === "127.0.0.1" || db.hostname === "db") &&
    (db.pathname === "/masar_preview" || db.pathname === "/masar_dev")
  );
}
