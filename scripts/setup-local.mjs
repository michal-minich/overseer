import { constants } from 'node:fs'
import { access, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const workingDirectory = process.cwd()
const examplePath = resolve(workingDirectory, '.env.example')
const localEnvPath = resolve(workingDirectory, '.env.local')

await assertFileExists(examplePath, '.env.example')

if (await fileExists(localEnvPath)) {
  console.log('[setup:local] .env.local already exists; leaving it unchanged.')
} else {
  await copyFile(examplePath, localEnvPath)
  console.log('[setup:local] created .env.local from .env.example')
}

console.log('[setup:local] next steps:')
console.log('  1. Review .env.local and adjust only what you need.')
console.log('  2. Run `codex login` if you want the default Codex-backed runtime.')
console.log('  3. Start Overseer with `npm run dev:full`.')
console.log('  4. On first launch, set your local password in the UI if `.env.local` does not already define one.')

async function fileExists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function assertFileExists(path, label) {
  if (await fileExists(path)) {
    return
  }

  console.error(`[setup:local] missing ${label} at ${path}`)
  process.exit(1)
}
