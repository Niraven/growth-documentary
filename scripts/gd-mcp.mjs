#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const entry = resolve(here, '../dist-server/server/mcp.js')

if (!existsSync(entry)) {
  process.stderr.write(
    'Error: dist-server/server/mcp.js not found. Run `pnpm build` first.\n',
  )
  process.exit(1)
}

const { startMcpServer } = await import(pathToFileURL(entry).href)
startMcpServer()
