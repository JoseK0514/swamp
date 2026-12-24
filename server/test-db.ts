import type { TestProject } from 'vitest/node'
import { startPostgres } from './postgres.ts'

declare module 'vitest' {
  interface ProvidedContext { url: string }
}

/** Gives the database checks an empty Postgres and removes it afterwards. */
export default async function setup(project: TestProject) {
  const { url, stop } = await startPostgres()
  project.provide('url', url)
  return stop
}
