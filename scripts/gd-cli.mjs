#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const entry = resolve(here, '../dist-server/server/cli.js')

if (!existsSync(entry)) {
  process.stderr.write(
    'Error: dist-server/server/cli.js not found. Run `pnpm build` first.\n',
  )
  process.exit(1)
}

const { runCli } = await import(pathToFileURL(entry).href)
const code = await runCli(process.argv.slice(2))
process.exitCode = code
