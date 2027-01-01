// Bounded semver range evaluator and validator for engines.dsh.
// Zero external dependencies so build.mjs and scripts/verify-dist.mjs work in any checkout.

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const COMPARATOR_RE = /^(>=|<=|>|<|=)?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export function parseSemver(version) {
  const match = SEMVER_RE.exec(String(version).trim())
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.').map(id => (/^\d+$/.test(id) ? Number(id) : id)) : [],
  }
}

function comparePre(a, b) {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1
  if (b.length === 0) return -1
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (i >= a.length) return -1
    if (i >= b.length) return 1
    const left = a[i], right = b[i]
    if (left === right) continue
    if (typeof left === 'number' && typeof right === 'number') return left - right
    if (typeof left === 'number') return -1
    if (typeof right === 'number') return 1
    return left < right ? -1 : 1
  }
  return 0
}

export function compareSemver(a, b) {
  const pa = typeof a === 'string' ? parseSemver(a) : a
  const pb = typeof b === 'string' ? parseSemver(b) : b
  if (!pa || !pb) throw new Error(`Invalid semver comparison: ${a} vs ${b}`)
  if (pa.major !== pb.major) return pa.major - pb.major
  if (pa.minor !== pb.minor) return pa.minor - pb.minor
  if (pa.patch !== pb.patch) return pa.patch - pb.patch
  return comparePre(pa.pre, pb.pre)
}

function matchesComparatorSet(ver, tokens) {
  const comparators = tokens.map(token => {
    const match = COMPARATOR_RE.exec(token)
    if (!match) return null
    const op = match[1] ?? '='
    const parsed = parseSemver(match[2])
    return parsed ? { op, ver: parsed } : null
  })
  if (comparators.some(c => c === null)) return false
  for (const c of comparators) {
    const cmp = compareSemver(ver, c.ver)
    if (c.op === '=' && cmp !== 0) return false
    if (c.op === '>=' && cmp < 0) return false
    if (c.op === '<=' && cmp > 0) return false
    if (c.op === '>' && cmp <= 0) return false
    if (c.op === '<' && cmp >= 0) return false
  }
  // SemVer / node-semver prerelease rule: a prerelease version only matches a comparator set
  // if at least one comparator in that set has a prerelease tag on the exact same [major, minor, patch].
  if (ver.pre.length > 0) {
    const allowed = comparators.some(c =>
      c.ver.pre.length > 0
      && c.ver.major === ver.major
      && c.ver.minor === ver.minor
      && c.ver.patch === ver.patch)
    if (!allowed) return false
  }
  return true
}

export function satisfiesDshRange(version, range) {
  const ver = parseSemver(version)
  if (!ver || typeof range !== 'string' || range.trim() === '') return false
  const branches = range.trim().split(/\s*\|\|\s*/)
  return branches.some(branch => {
    const tokens = branch.trim().split(/\s+/).filter(Boolean)
    return tokens.length > 0 && matchesComparatorSet(ver, tokens)
  })
}

export function validateBoundedDshRange(range) {
  if (typeof range !== 'string' || range.trim() === '') {
    return 'package.json engines.dsh must be a non-empty bounded semver range'
  }
  const branches = range.trim().split(/\s*\|\|\s*/)
  for (const branch of branches) {
    const tokens = branch.trim().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return 'engines.dsh contains an empty || branch'
    const parsed = tokens.map(t => COMPARATOR_RE.exec(t))
    if (parsed.some(m => !m)) return `engines.dsh contains unsupported comparator syntax: ${branch}`
    const ops = parsed.map(m => m[1] ?? '=')
    const isExact = ops.length === 1 && ops[0] === '='
    const hasLower = ops.some(op => op === '>=' || op === '>')
    const hasUpper = ops.some(op => op === '<' || op === '<=')
    if (!isExact && !(hasLower && hasUpper)) {
      return `engines.dsh branch must be exact or bounded with both lower and upper bounds: ${branch}`
    }
  }
  if (!satisfiesDshRange('0.3.0-rc.4', range)) return 'engines.dsh must retain 0.3.0-rc.4 compatibility'
  if (!satisfiesDshRange('0.4.0-rc.2', range)) return 'engines.dsh must support 0.4.0-rc.2'
  for (const excluded of ['0.3.0-rc.3', '0.3.1', '0.4.0-rc.1', '0.4.1-alpha.1', '0.4.1']) {
    if (satisfiesDshRange(excluded, range)) return `engines.dsh must exclude ${excluded}`
  }
  return null
}
