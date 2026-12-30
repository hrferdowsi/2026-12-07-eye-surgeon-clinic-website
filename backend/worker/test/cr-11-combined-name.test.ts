// cr-11-T53: the old combined name of a booking or request (`name`) is written for one release
// and read by nothing but the fallback for a row without the split name. This test reads the
// Worker's source and fails on a new reader. Test data only.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts'))
  .map((f) => join(SRC, f))

/** The fallback in the two forms the source uses: `x.first_name || x.name`, and `x.name` in the
 *  first branch of `x.first_name === '' ? … : …`, or handed to a function there. */
function isFallback(read: ts.PropertyAccessExpression): boolean {
  const owner = read.expression.getText()
  for (let node: ts.Node = read; !ts.isSourceFile(node); node = node.parent) {
    const up = node.parent
    if (
      ts.isBinaryExpression(up) &&
      up.operatorToken.kind === ts.SyntaxKind.BarBarToken &&
      up.right === node &&
      up.left.getText() === `${owner}.first_name`
    ) {
      return true
    }
    if (
      ts.isConditionalExpression(up) &&
      up.whenTrue === node &&
      up.condition.getText() === `${owner}.first_name === ''`
    ) {
      return true
    }
  }
  return false
}

/** Where `name` of a row that also has `first_name` (a booking or a request) is read. */
function readers(program: ts.Program): string[] {
  const checker = program.getTypeChecker()
  const isRow = (node: ts.Node): boolean => {
    const type = checker.getTypeAtLocation(node).getNonNullableType()
    return type.getProperty('name') !== undefined && type.getProperty('first_name') !== undefined
  }
  const found: string[] = []
  for (const source of program.getSourceFiles()) {
    if (!files.includes(source.fileName)) continue
    const at = (node: ts.Node) =>
      `${relative(SRC, source.fileName)}: ${node.getText().replace(/\s+/g, ' ')}`
    const visit = (node: ts.Node): void => {
      if (
        ts.isPropertyAccessExpression(node) &&
        node.name.text === 'name' &&
        isRow(node.expression) &&
        !isFallback(node)
      ) {
        found.push(at(node))
      }
      if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        node.argumentExpression.text === 'name' &&
        isRow(node.expression)
      ) {
        found.push(at(node))
      }
      if (
        ts.isObjectBindingPattern(node) &&
        node.elements.some((e) => (e.propertyName ?? e.name).getText() === 'name') &&
        isRow(node)
      ) {
        found.push(at(node))
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return found
}

/** The column in a condition or an expression of SQL. A list of columns, and `SET name = …`,
 *  write or carry it; they are not matched. */
const COLUMN = String.raw`(?<![.\w])(?:(?:b|r|booking|request)\.)?name(?!\w)`
const SQL_READ = new RegExp(
  String.raw`(?:\b(?:WHERE|WHEN|THEN|ELSE|AND|OR|ON|BY|HAVING)\s+|\b\w+\(\s*)${COLUMN}` +
    String.raw`|${COLUMN}\s*(?:<>|!=|\|\||LIKE\b|GLOB\b|IN\b)`,
)

function sqlReaders(path: string, text: string): string[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    // The literal text only: what a template substitutes is code, which is visited by itself.
    const sql = ts.isStringLiteralLike(node)
      ? node.text
      : ts.isTemplateExpression(node)
        ? [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ? ')
        : null
    const match = sql === null ? null : SQL_READ.exec(sql)
    if (match !== null) found.push(`${relative(SRC, path)}: ${match[0]}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** records/match.ts is being changed beside this task (cycle 9): its line goes with it. */
const NOT_YET: string[] = ['records/match.ts: b.name']

describe('cr-11-T53: the old combined name of a booking or request', () => {
  it('is read by nothing but the fallback', () => {
    const config = fileURLToPath(new URL('../tsconfig.json', import.meta.url))
    const parsed = ts.getParsedCommandLineOfConfigFile(
      config,
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: () => undefined,
      },
    )
    if (parsed === undefined) throw new Error('tsconfig not read')
    const program = ts.createProgram(parsed.fileNames, parsed.options)
    expect(readers(program).filter((r) => !NOT_YET.includes(r))).toEqual([])
  }, 60_000)

  it('is in no condition or expression of any SQL', () => {
    expect(files.flatMap((f) => sqlReaders(f, readFileSync(f, 'utf8')))).toEqual([])
  })

  it('the SQL rule finds the readers it is for', () => {
    for (const sql of [
      'CASE WHEN name = ?2 THEN 1 END',
      'SELECT id FROM booking WHERE b.name = ?1',
      'SELECT lower(name) FROM request',
      'SELECT id FROM booking ORDER BY name',
      "SELECT name || ' ' FROM booking",
    ]) {
      expect(sqlReaders(join(SRC, 'x.ts'), JSON.stringify(sql)), sql).toHaveLength(1)
    }
    for (const sql of [
      'UPDATE booking SET name = ?2, phone = ?3',
      'INSERT INTO booking (reference, name, phone) VALUES (?1, ?2, ?3)',
      'SELECT first_name, name_key, name, phone FROM booking WHERE p.name_key IN (s.name)',
    ]) {
      expect(sqlReaders(join(SRC, 'x.ts'), JSON.stringify(sql)), sql).toEqual([])
    }
  })
})
