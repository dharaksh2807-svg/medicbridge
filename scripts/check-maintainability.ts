import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

interface FunctionMetric {
  file: string;
  name: string;
  line: number;
  lines: number;
  complexity: number;
  nesting: number;
}

const decisionKinds = new Set([
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
]);
const logicalOperators = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

function isDecision(node: ts.Node): boolean {
  return (
    decisionKinds.has(node.kind) ||
    (ts.isBinaryExpression(node) &&
      logicalOperators.has(node.operatorToken.kind))
  );
}

function measureFunction(
  node: ts.FunctionLikeDeclaration,
  source: ts.SourceFile,
  file: string,
): FunctionMetric {
  let decisions = 0;
  let depth = 0;
  let nesting = 0;
  function visit(child: ts.Node) {
    if (ts.isFunctionLike(child)) return;
    const decision = isDecision(child);
    if (decision) {
      decisions++;
      depth++;
      nesting = Math.max(nesting, depth);
    }
    ts.forEachChild(child, visit);
    if (decision) depth--;
  }
  if (node.body) visit(node.body);
  const line =
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const lastLine = source.getLineAndCharacterOfPosition(node.end).line + 1;
  const name =
    node.name?.getText(source) ??
    (ts.isVariableDeclaration(node.parent)
      ? node.parent.name.getText(source)
      : "<callback>");
  return {
    file,
    name,
    line,
    lines: lastLine - line + 1,
    complexity: decisions + 1,
    nesting,
  };
}

function moduleSpecifiers(node: ts.Node): string[] {
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    return [node.moduleSpecifier.text];
  }
  if (
    ts.isImportTypeNode(node) &&
    ts.isLiteralTypeNode(node.argument) &&
    ts.isStringLiteral(node.argument.literal)
  ) {
    return [node.argument.literal.text];
  }
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword &&
    node.arguments[0] &&
    ts.isStringLiteral(node.arguments[0])
  ) {
    return [node.arguments[0].text];
  }
  return [];
}

function resolveInternal(
  file: string,
  specifier: string,
  sources: Map<string, string>,
): string | undefined {
  const base = specifier.startsWith("@/")
    ? `src/${specifier.slice(2)}`
    : specifier.startsWith(".")
      ? path.posix.normalize(
          path.posix.join(path.posix.dirname(file), specifier),
        )
      : undefined;
  if (!base) return undefined;
  return [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ].find((candidate) => sources.has(candidate));
}

function findCycles(graph: Map<string, Set<string>>): string[][] {
  const done = new Set<string>();
  const active = new Set<string>();
  const found = new Map<string, string[]>();
  function visit(file: string, ancestors: string[]) {
    if (active.has(file)) {
      const cycle = ancestors.slice(ancestors.indexOf(file));
      found.set([...cycle].sort().join("|"), cycle);
      return;
    }
    if (done.has(file)) return;
    active.add(file);
    for (const dependency of graph.get(file) ?? [])
      visit(dependency, [...ancestors, file]);
    active.delete(file);
    done.add(file);
  }
  for (const file of graph.keys()) visit(file, []);
  return [...found.values()];
}

function violatesBoundary(file: string, dependency: string): boolean {
  if (file.startsWith("src/contracts/")) {
    return /^(src\/components\/|src\/server\/|src\/app\/)/.test(dependency);
  }
  if (file.startsWith("src/domain/")) {
    return /^(src\/components\/|src\/server\/|src\/app\/)/.test(dependency);
  }
  if (file.startsWith("src/server/"))
    return dependency.startsWith("src/components/");
  return false;
}

/** Report structural metrics. Only cycles and reversed architectural dependencies fail CI. */
export function analyzeSources(sources: Map<string, string>) {
  const functions: FunctionMetric[] = [];
  const bodies = new Map<string, FunctionMetric[]>();
  const graph = new Map<string, Set<string>>();
  const boundaryViolations: Array<{ file: string; dependency: string }> = [];
  let assertions = 0;
  let nonNullAssertions = 0;
  let doubleAssertions = 0;
  for (const [file, text] of sources) {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const dependencies = new Set<string>();
    function visit(node: ts.Node) {
      if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node))
        assertions++;
      if (ts.isNonNullExpression(node)) nonNullAssertions++;
      if (ts.isAsExpression(node) && ts.isAsExpression(node.expression))
        doubleAssertions++;
      for (const specifier of moduleSpecifiers(node)) {
        const dependency = resolveInternal(file, specifier, sources);
        if (dependency) dependencies.add(dependency);
      }
      if (ts.isFunctionLike(node) && "body" in node && node.body) {
        const metric = measureFunction(node, source, file);
        functions.push(metric);
        const body = node.body.getText(source).replace(/\s+/g, " ").trim();
        // Tiny accessors are omitted from duplication diagnostics.
        if (body.length >= 150)
          bodies.set(body, [...(bodies.get(body) ?? []), metric]);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    graph.set(file, dependencies);
    for (const dependency of dependencies) {
      if (violatesBoundary(file, dependency))
        boundaryViolations.push({ file, dependency });
    }
  }
  return {
    sourceFiles: sources.size,
    assertions,
    nonNullAssertions,
    doubleAssertions,
    totalFunctionComplexity: functions.reduce(
      (sum, item) => sum + item.complexity,
      0,
    ),
    functions: functions.sort((a, b) => b.complexity - a.complexity),
    duplicateBodyGroups: [...bodies.values()].filter(
      (group) => group.length > 1,
    ),
    cycles: findCycles(graph),
    boundaryViolations,
  };
}

function readSources(ref?: string): Map<string, string> {
  let files: string[];
  if (ref)
    files = execFileSync(
      "git",
      ["ls-tree", "-r", "--name-only", ref, "--", "src"],
      { encoding: "utf8" },
    )
      .trim()
      .split("\n");
  else
    files = readdirSync("src", { recursive: true }).map(
      (file) => `src/${file}`,
    );
  const sources = new Map<string, string>();
  for (const file of files.sort()) {
    if (
      !/\.tsx?$/.test(file) ||
      file.endsWith(".d.ts") ||
      file.startsWith("src/generated/")
    )
      continue;
    sources.set(
      file,
      ref
        ? execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" })
        : readFileSync(file, "utf8"),
    );
  }
  return sources;
}

function main() {
  const refIndex = process.argv.indexOf("--ref");
  const ref = refIndex >= 0 ? process.argv[refIndex + 1] : undefined;
  if (refIndex >= 0 && !ref) throw new Error("--ref requires a Git revision.");
  const report = analyzeSources(readSources(ref));
  if (process.argv.includes("--json"))
    console.log(JSON.stringify(report, null, 2));
  else {
    console.log(
      `${report.sourceFiles} source files, ${report.functions.length} functions, ${report.assertions} assertions.`,
    );
    console.log(
      `${report.cycles.length} dependency cycles, ${report.boundaryViolations.length} architectural violations, ${report.duplicateBodyGroups.length} exact duplicate body groups.`,
    );
    for (const violation of report.boundaryViolations)
      console.error(`${violation.file} -> ${violation.dependency}`);
    for (const cycle of report.cycles)
      console.error(`Cycle: ${cycle.join(" -> ")}`);
  }
  if (report.cycles.length || report.boundaryViolations.length)
    process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  main();
