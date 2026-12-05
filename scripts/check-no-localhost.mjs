import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = process.cwd()
const sourceDirectories = ['app', 'components', 'lib', 'hooks', 'src']
const violations = []

function isTestPath(filePath) {
  return /(?:^|[\\/])tests?(?:[\\/]|$)/i.test(filePath)
}

function stripCodeComments(source) {
  let output = ''
  let quote = null
  let escaped = false
  let blockComment = false
  let lineComment = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]

    if (lineComment) {
      if (char === '\n') {
        output += '\n'
        lineComment = false
      }
      continue
    }

    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        index += 1
      } else if (char === '\n') {
        output += '\n'
      }
      continue
    }

    if (quote) {
      output += char
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === quote) {
        quote = null
      }
      continue
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char
      output += char
      continue
    }

    if (char === '/' && next === '*') {
      blockComment = true
      index += 1
      continue
    }

    if (
      char === '/' &&
      next === '/' &&
      (index === 0 ||
        (source[index - 1] !== ':' && source[index - 1] !== '\\'))
    ) {
      lineComment = true
      index += 1
      continue
    }

    output += char
  }

  return output
}

function stripEnvComments(source) {
  return source
    .split(/\r?\n/)
    .map((line) => {
      let quote = null
      let escaped = false

      for (let index = 0; index < line.length; index += 1) {
        const char = line[index]
        if (quote) {
          if (escaped) {
            escaped = false
          } else if (char === '\\') {
            escaped = true
          } else if (char === quote) {
            quote = null
          }
        } else if (char === '"' || char === "'") {
          quote = char
        } else if (char === '#') {
          return line.slice(0, index)
        }
      }

      return line
    })
    .join('\n')
}

function reportMatches(filePath, content, { envFile = false } = {}) {
  const searchable = envFile
    ? stripEnvComments(content)
    : stripCodeComments(content)

  for (const [index, line] of searchable.split(/\r?\n/).entries()) {
    if (/localhost|127\.0\.0\.1/i.test(line)) {
      violations.push(`${filePath}:${index + 1}`)
    }
  }
}

function scanDirectory(directory) {
  if (!existsSync(directory)) return

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = join(directory, entry.name)
    const relativePath = relative(root, absolutePath)
    if (isTestPath(relativePath)) continue

    if (entry.isDirectory()) {
      scanDirectory(absolutePath)
    } else {
      const content = readFileSync(absolutePath, 'utf8')
      if (!content.includes('\0')) reportMatches(relativePath, content)
    }
  }
}

for (const directory of sourceDirectories) {
  scanDirectory(resolve(root, directory))
}

const trackedFiles = execFileSync('git', ['ls-files', '-z'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean)

for (const filePath of trackedFiles) {
  if (
    /(?:^|[\\/])\.env(?:\.[^\\/]*)?$/i.test(filePath) &&
    !isTestPath(filePath) &&
    existsSync(resolve(root, filePath))
  ) {
    reportMatches(filePath, readFileSync(resolve(root, filePath), 'utf8'), {
      envFile: true,
    })
  }
}

if (violations.length > 0) {
  console.error(violations.join('\n'))
  process.exitCode = 1
} else {
  console.log('No localhost or 127.0.0.1 references found.')
}
