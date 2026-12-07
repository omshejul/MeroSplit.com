import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const project = fileURLToPath(new URL('../', import.meta.url));
const sourceRoot = join(project, 'src');
const baselineFile = new URL('../qa/raw-style-baseline.json', import.meta.url);
const lengthProperty = /^(?:padding\w*|margin\w*|gap|fontSize|lineHeight|width|height)$/;
const radiusProperty = /^border(?:(?:Top|Bottom|Start|End)(?:Left|Right|Start|End))?Radius$/;
const styleName = /(?:^styles?$|Styles?$)/;
const styleAttribute = /^(?:style|\w+Style)$/;

function name(node: ts.Node | undefined): string {
  if (node && ts.isComputedPropertyName(node)) return name(node.expression);
  return node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : '';
}

export function findRawStyles(source: ts.SourceFile): number[] {
  const hits = new Set<number>();
  const visited = new Set<ts.Node>();
  const bindings = new Map<string, ts.VariableDeclaration[]>();
  walk(source, node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const declarations = bindings.get(node.name.text) ?? [];
      declarations.push(node);
      bindings.set(node.name.text, declarations);
    }
  });

  function scanValue(value: ts.Node, signed = 1) {
    if (ts.isNumericLiteral(value)) {
      const number = Number(value.text) * signed;
      if (number !== 0 && number !== 1) hits.add(value.getStart(source));
    } else if (ts.isConditionalExpression(value)) {
      scanValue(value.whenTrue);
      scanValue(value.whenFalse);
    } else if (ts.isPrefixUnaryExpression(value) && (value.operator === ts.SyntaxKind.MinusToken || value.operator === ts.SyntaxKind.PlusToken)) {
      scanValue(value.operand, value.operator === ts.SyntaxKind.MinusToken ? -signed : signed);
    } else if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
      scanValue(value.expression, signed);
    } else if (ts.isBinaryExpression(value)) {
      const operator = value.operatorToken.kind;
      if (operator !== ts.SyntaxKind.AmpersandAmpersandToken) scanValue(value.left);
      scanValue(value.right);
    } else if (ts.isCallExpression(value)) {
      for (const argument of value.arguments) scanValue(argument);
    }
  }

  function scanStyle(node: ts.Node) {
    if (visited.has(node) || ts.isTypeNode(node)) return;
    visited.add(node);
    if (ts.isPropertyAssignment(node) && (lengthProperty.test(name(node.name)) || radiusProperty.test(name(node.name)))) {
      scanValue(node.initializer);
    } else if (ts.isIdentifier(node)) {
      const declarations = bindings.get(node.text);
      if (declarations?.length === 1 && declarations[0].initializer) scanStyle(declarations[0].initializer);
    } else if (ts.isConditionalExpression(node)) {
      scanStyle(node.whenTrue);
      scanStyle(node.whenFalse);
    } else if (ts.isPropertyAccessExpression(node)) {
      scanStyle(node.expression);
    } else if (ts.isPropertyAssignment(node)) {
      scanStyle(node.initializer);
    } else {
      ts.forEachChild(node, scanStyle);
    }
  }

  walk(source, node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && name(node.expression.expression) === 'StyleSheet' && node.expression.name.text === 'create') {
      for (const argument of node.arguments) scanStyle(argument);
    } else if (ts.isJsxAttribute(node) && styleAttribute.test(name(node.name)) && node.initializer) {
      scanStyle(node.initializer);
    } else if (ts.isPropertyAssignment(node) && styleAttribute.test(name(node.name))) {
      scanStyle(node.initializer);
    } else if (ts.isVariableDeclaration(node) && node.initializer
        && (styleName.test(name(node.name)) || /^(?:ViewStyle|TextStyle|ImageStyle|StyleProp)\b/.test(node.type?.getText(source) ?? ''))) {
      scanStyle(node.initializer);
    }
  });

  return [...hits].sort((a, b) => a - b);
}

function walk(node: ts.Node, visit: (node: ts.Node) => void) {
  visit(node);
  ts.forEachChild(node, child => walk(child, visit));
}

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.[jt]sx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) && entry.name !== 'theme.ts' ? [path] : [];
  });
}

export function countRawStyles() {
  const counts: Record<string, number> = {};
  for (const file of [join(project, 'App.tsx'), ...files(sourceRoot).sort()]) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const count = findRawStyles(source).length;
    if (count) counts[relative(project, file)] = count;
  }
  return counts;
}

export function readBaseline(): Record<string, number> {
  return JSON.parse(readFileSync(baselineFile, 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3 || process.argv[2] !== '--update') throw new Error('Pass --update to lower the baseline.');
  const lock = new URL('.raw-style-update/', baselineFile);
  mkdirSync(lock);
  try {
    const old = readBaseline();
    const actual = countRawStyles();
    const reduced = Object.fromEntries(Object.keys(old).sort().flatMap(file => {
      const count = Math.min(old[file], actual[file] ?? 0);
      return count ? [[file, count]] : [];
    }));
    const next = new URL('baseline.json', lock);
    writeFileSync(next, JSON.stringify(reduced, null, 2) + '\n');
    renameSync(next, baselineFile);
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
