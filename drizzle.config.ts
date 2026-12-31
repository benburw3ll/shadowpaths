// `pnpm db:generate` writes the next numbered migration from the table declarations. Read what it
// wrote before you commit it. Migrations only go forward (docs/adr/0001, decision 9).
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/worker/db/schema/index.ts',
  out: './migrations',
})
