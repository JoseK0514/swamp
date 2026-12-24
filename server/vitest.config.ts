import { defineConfig } from 'vitest/config'

// The files share one database, so they run one after the other.
export default defineConfig({ test: { include: ['server/*.check.ts'], globalSetup: 'server/test-db.ts', fileParallelism: false } })
