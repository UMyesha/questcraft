import { requireDatabaseUrl } from "../support/env";

/**
 * Integration runs need a real database. The loader is shared with the
 * Playwright runner, which plants a campaign the same way.
 */
requireDatabaseUrl();
