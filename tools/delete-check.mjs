#!/usr/bin/env node
// (cr-11, cycle 12) No test deletes a path built from '..'. One did: `rmSync(join(dir, '..'))`,
// where `dir` was still '' because the disk was full, so '..' was the working copy, and it was
// emptied. Keep the folder that was made (`const made = mkdtempSync(...)`) and delete that.
//
// Usage: node tools/delete-check.mjs [root]. Exits 1 and prints one line per finding. Part of
// `npm run test:checks`, so it runs before any test does. It reads each test file by itself:
// a path is followed through the file's variables, not through a function's parameters, another
// file or a shell command.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const SKIP_DIRS = new Set(['node_modules', '.git', '.wrangler', 'dist', 'out', 'data'])
const DELETES = new Set(['rm', 'rmSync', 'rmdir', 'rmdirSync', 'unlink', 'unlinkSync'])
// The calls whose result is a path made of their arguments. What another call returns (a new
// folder from mkdtemp, the output of a program) is not built from them.
const BUILDS = new Set(['join', 'resolve', 'normalize', 'dirname', 'relative', 'String'])
const UP = /(^|[/\\])\.\.([/\\]|$)/
const isTest = (p) => /(^|\/)(test|e2e)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p)

const calleeName = ({ expression: e }) =>
  ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ''

/** Whether `node` is made from '..', or from a name in `tainted`. */
function fromUp(node, tainted) {
  if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) return UP.test(node.text)
  if (ts.isIdentifier(node)) return tainted.has(node.text)
  if (ts.isCallExpression(node))
    return BUILDS.has(calleeName(node)) && node.arguments.some((a) => fromUp(a, tainted))
  // `new URL('../x', import.meta.url)` starts at the file itself: it cannot be empty.
  if (ts.isNewExpression(node)) return false
  if (ts.isFunctionLike(node)) return false
  // `a.b` is made from `a`; the name `b` is no variable.
  if (ts.isPropertyAccessExpression(node)) return fromUp(node.expression, tainted)
  return ts.forEachChild(node, (child) => fromUp(child, tainted) || undefined) ?? false
}

/** The lines of `source` that delete a path built from '..'. */
export function deletesAbove(source, fileName = 'file.ts') {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true)
  const names = new Set(DELETES)
  const bindings = [] // [name, the expression it is given]
  const calls = []
  const bind = (target, value) => {
    if (!value) return
    if (ts.isIdentifier(target)) bindings.push([target.text, value])
    else if (ts.isObjectBindingPattern(target) || ts.isArrayBindingPattern(target))
      for (const element of target.elements)
        if (ts.isBindingElement(element)) bind(element.name, value)
  }
  const visit = (node) => {
    if (ts.isImportSpecifier(node) && DELETES.has(node.propertyName?.text ?? ''))
      names.add(node.name.text)
    else if (ts.isVariableDeclaration(node)) bind(node.name, node.initializer)
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken)
      bind(node.left, node.right)
    else if (ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer))
      for (const d of node.initializer.declarations) bind(d.name, node.expression)
    else if (ts.isCallExpression(node)) {
      calls.push(node)
      const { expression: e } = node
      // `list.push(x)` gives x to the list.
      if (ts.isPropertyAccessExpression(e) && e.name.text === 'push')
        for (const argument of node.arguments) bind(e.expression, argument)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)

  const tainted = new Set()
  for (let before = -1; before !== tainted.size;) {
    before = tainted.size
    for (const [name, value] of bindings) if (fromUp(value, tainted)) tainted.add(name)
  }
  return calls
    .filter((c) => names.has(calleeName(c)) && c.arguments[0] && fromUp(c.arguments[0], tainted))
    .map((c) => file.getLineAndCharacterOfPosition(c.getStart()).line + 1)
}

function testFiles(root, dir = root) {
  const found = []
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name)
    if (item.isDirectory()) {
      if (!SKIP_DIRS.has(item.name)) found.push(...testFiles(root, path))
    } else if (/\.[cm]?[jt]sx?$/.test(item.name)) {
      const name = relative(root, path).split(sep).join('/')
      if (isTest(name)) found.push(name)
    }
  }
  return found
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.argv[2] ?? process.cwd()
  const files = testFiles(root)
  const findings = files.flatMap((name) =>
    deletesAbove(readFileSync(join(root, name), 'utf8'), name).map(
      (line) => `${name}:${line}: a test deletes a path built from '..'`,
    ),
  )
  for (const finding of findings) process.stderr.write(`${finding}\n`)
  process.stdout.write(`delete-check: ${files.length} test files, ${findings.length} findings\n`)
  if (findings.length !== 0 || files.length === 0) process.exitCode = 1
}
