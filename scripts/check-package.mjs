/** Static checks for the installable bundle. Run by `npm run check` and tests. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REQUIRED_LOCALES = ['en', 'zh']
const REQUIRED_SLOTS = ['sidebar.footer.action', 'shell.overlay', 'conversation.session.header.utilities']
const PACKAGE_NAME = 'dsh-paper-trans'

async function exists(file) {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

export async function checkPackage(root) {
  const issues = []
  const manifestPath = path.join(root, 'package.json')
  let manifest
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
  } catch (error) {
    return [`package.json is missing or invalid: ${error instanceof Error ? error.message : String(error)}`]
  }

  if (manifest.name !== PACKAGE_NAME) issues.push(`package name must be ${PACKAGE_NAME}`)
  if (manifest.type !== 'module') issues.push('package type must be module')
  if (manifest.private === true) issues.push('package must not be private for publication')
  if (manifest.dsh?.bundle?.patch !== './cordis.patch.yml') issues.push('dsh.bundle.patch must be ./cordis.patch.yml')
  if (manifest.dsh?.client?.platform !== 'web') issues.push('dsh.client.platform must be web')
  if (manifest.dsh?.client?.immediately !== true) issues.push('dsh.client.immediately must be true')
  for (const dependency of [
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-sidebar',
  ]) {
    if (!Array.isArray(manifest.dsh?.client?.inject) || !manifest.dsh.client.inject.includes(dependency)) {
      issues.push(`dsh.client.inject must include ${dependency}`)
    }
  }
  if (typeof manifest.engines?.dsh !== 'string' || !manifest.engines.dsh.startsWith('^0.3.0-rc.2')) {
    issues.push('engines.dsh must start at the verified running version ^0.3.0-rc.2')
  }

  for (const [key, target] of Object.entries(manifest.exports ?? {})) {
    if (key === './locale/*.json' || key === './package.json') continue
    const file = path.join(root, target)
    if (!(await exists(file))) issues.push(`export ${key} points to missing ${target}`)
  }
  for (const required of ['index.js', 'host', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md']) {
    if (!Array.isArray(manifest.files) || !manifest.files.includes(required)) {
      issues.push(`files must include ${required}`)
    }
  }
  for (const required of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'docs']) {
    if (!(await exists(path.join(root, required)))) issues.push(`missing runtime document: ${required}`)
  }

  const patch = await fs.readFile(path.join(root, 'cordis.patch.yml'), 'utf8').catch(() => '')
  if (!patch.includes('id: paper-reader') || !patch.includes(`name: '${PACKAGE_NAME}'`)) {
    issues.push(`cordis.patch.yml must insert the ${PACKAGE_NAME} row`)
  }
  if (!patch.includes('visionProvider: auto')) issues.push('cordis.patch.yml must default visionProvider to auto')

  for (const locale of REQUIRED_LOCALES) {
    const file = path.join(root, 'locale', `${locale}.json`)
    try {
      const raw = await fs.readFile(file, 'utf8')
      if (raw.charCodeAt(0) === 0xFEFF) issues.push(`locale/${locale}.json must not start with a BOM`)
      const parsed = JSON.parse(raw)
      if (typeof parsed.meta?.title !== 'string' || parsed.meta.title.trim() === '') {
        issues.push(`locale/${locale}.json needs meta.title`)
      }
      if (typeof parsed.meta?.description !== 'string' || parsed.meta.description.length < 80) {
        issues.push(`locale/${locale}.json needs an explanatory meta.description`)
      }
      if (parsed.meta?.detail !== undefined) issues.push(`locale/${locale}.json must not declare a missing detail document`)
    } catch (error) {
      issues.push(`locale/${locale}.json is invalid: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const iconPath = path.join(root, 'icon.svg')
  try {
    const stat = await fs.stat(iconPath)
    const svg = await fs.readFile(iconPath, 'utf8')
    if (stat.size > 256 * 1024) issues.push('icon.svg exceeds 256 KiB')
    if (!/^<svg\b/.test(svg) || !/viewBox="0 0 36 36"/.test(svg)) issues.push('icon.svg must be a 36x36 viewBox SVG')
    for (const forbidden of ['<script', '<style', '<image', '<foreignObject', '<text', 'onload=', 'onclick=']) {
      if (svg.includes(forbidden)) issues.push(`icon.svg contains forbidden ${forbidden}`)
    }
  } catch (error) {
    issues.push(`icon.svg is unreadable: ${error instanceof Error ? error.message : String(error)}`)
  }

  const clientPath = path.join(root, 'client.js')
  try {
    const client = await fs.readFile(clientPath, 'utf8')
    if (!client.includes('window.__ModuleLoader__.load(')) issues.push('client.js is not a DSH module-loader artifact')
    if (!client.includes(`id: "${PACKAGE_NAME}"`)) issues.push('client.js does not register the package id')
    if (!client.includes(REQUIRED_SLOTS[0]) || !client.includes(REQUIRED_SLOTS[1])) {
      issues.push('client.js must register both sidebar.footer.action and shell.overlay')
    }
    if (client.includes('react/jsx-runtime')) issues.push('client.js must not require react/jsx-runtime')
  } catch (error) {
    issues.push(`client.js is unreadable: ${error instanceof Error ? error.message : String(error)}`)
  }

  const source = await fs.readFile(path.join(root, 'src', 'client', 'index.jsx'), 'utf8').catch(() => '')
  for (const slot of REQUIRED_SLOTS) {
    if (!source.includes(`'${slot}'`)) issues.push(`src/client/index.jsx must register ${slot}`)
  }

  return issues
}

const invokedPath = process.argv[1] === undefined ? undefined : path.resolve(process.argv[1])
if (invokedPath !== undefined && invokedPath === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const issues = await checkPackage(root)
  if (issues.length > 0) {
    console.error(`package check failed:\n- ${issues.join('\n- ')}`)
    process.exitCode = 1
  } else {
    console.log('package check passed: manifest, patch, locales, icon, client bundle, docs')
  }
}
