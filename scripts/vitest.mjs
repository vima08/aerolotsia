// VS Code on Windows may open a terminal in `c:\...` instead of `C:\...`. Vitest then
// loads itself twice under two spellings of the path and fails before running any test.
// Starting it from the canonical path avoids that.
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'

const root = realpathSync.native(join(import.meta.dirname, '..'))
const cli = join(root, 'node_modules', 'vitest', 'vitest.mjs')
const { status } = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
})
process.exit(status ?? 1)
