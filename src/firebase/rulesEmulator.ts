import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Timestamp } from 'firebase/firestore';

const require = createRequire(import.meta.url);
const rawSecurityRulesModule = require('@firebase/eslint-plugin-security-rules') as {
  default?: {
    parser: {
      parseForESLint: (
        code: string,
        options?: Record<string, unknown>
      ) => {
        services: {
          tree: AntlrNode;
        };
      };
    };
  };
  parser?: {
    parseForESLint: (
      code: string,
      options?: Record<string, unknown>
    ) => {
      services: {
        tree: AntlrNode;
      };
    };
  };
};
const securityRulesParser =
  rawSecurityRulesModule.default?.parser ?? rawSecurityRulesModule.parser!;

interface AntlrNode {
  constructor: { name: string };
  children?: AntlrNode[];
  symbol?: { text: string };
  getText(): string;
}

export class EmulatorTimestamp extends Timestamp {
  constructor(seconds: number, nanoseconds = 0) {
    super(seconds, nanoseconds);
  }
}

export interface EmulatorAuthContext {
  uid: string | null;
  token: {
    email?: string | null;
    email_verified?: boolean | null;
    firebase?: {
      sign_in_provider?: string | null;
    };
  };
}

export interface EmulatorQueryConstraint {
  field: string;
  op: '==' | 'in';
  value: unknown;
}

export type RulesOperation = 'get' | 'list' | 'create' | 'update' | 'delete';

export interface EvaluateRequestInput {
  operation: RulesOperation;
  path: string;
  auth: EmulatorAuthContext | null;
  time?: EmulatorTimestamp;
  requestData?: Record<string, unknown>;
  queryConstraints?: EmulatorQueryConstraint[];
}

interface ParsedFunctionDecl {
  name: string;
  params: string[];
  bodyExpr: AntlrNode;
}

interface ParsedPermissionDecl {
  operations: string[];
  conditionExpr: AntlrNode;
}

interface ParsedMatchBlock {
  patternSegments: string[];
  functions: Map<string, ParsedFunctionDecl>;
  permissions: ParsedPermissionDecl[];
  nestedMatches: ParsedMatchBlock[];
}

class RulesEvaluationSymbol {
  readonly kind = 'RulesSet';
  readonly values: Set<string>;

  constructor(values: Iterable<string>) {
    this.values = new Set(values);
  }

  hasOnly(allowed: unknown): boolean {
    const allowedArr = Array.isArray(allowed)
      ? allowed.map(String)
      : allowed instanceof RulesEvaluationSymbol
        ? Array.from(allowed.values)
        : [];
    const allowedSet = new Set(allowedArr);
    for (const key of this.values) {
      if (!allowedSet.has(key)) return false;
    }
    return true;
  }

  hasAll(required: unknown): boolean {
    const reqArr = Array.isArray(required)
      ? required.map(String)
      : required instanceof RulesEvaluationSymbol
        ? Array.from(required.values)
        : [];
    for (const key of reqArr) {
      if (!this.values.has(key)) return false;
    }
    return true;
  }
}

class RulesMapDiff {
  private readonly affected: RulesEvaluationSymbol;

  constructor(incomingObj: Record<string, unknown>, existingObj: Record<string, unknown>) {
    const keys = new Set<string>([...Object.keys(incomingObj), ...Object.keys(existingObj)]);
    const changed: string[] = [];
    for (const key of keys) {
      if (!valuesEqual(incomingObj[key], existingObj[key])) {
        changed.push(key);
      }
    }
    this.affected = new RulesEvaluationSymbol(changed);
  }

  affectedKeys(): RulesEvaluationSymbol {
    return this.affected;
  }
}

class UnconstrainedResourceVariableError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`Unconstrained resource field in list query: ${field}`);
    this.field = field;
  }
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Timestamp && b instanceof Timestamp) {
    return a.isEqual(b);
  }
  return a === b;
}

function unquoteStringLiteral(raw: string): string {
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
    const inner = raw.slice(1, -1);
    return inner.replace(/\\(.)/g, '$1');
  }
  return raw;
}

function getNodeType(node: AntlrNode): string {
  return node.constructor?.name ?? 'Unknown';
}

function isTerminal(node: AntlrNode): boolean {
  return !node.children || node.children.length === 0;
}

function extractFunctionDecl(node: AntlrNode): ParsedFunctionDecl {
  const children = node.children ?? [];
  const idNode = children.find((c) => getNodeType(c) === 'LocalFunctionIdContext');
  const sigNode = children.find((c) => getNodeType(c) === 'FunctionSignatureContext');
  const bodyNode = children.find((c) => getNodeType(c) === 'FunctionBodyContext');
  const name = idNode ? idNode.getText() : '';
  const params: string[] = [];
  const paramListNode = (sigNode?.children ?? []).find(
    (c) => getNodeType(c) === 'ParamListContext'
  );
  for (const ch of paramListNode?.children ?? []) {
    if (getNodeType(ch) === 'LocalVariableIdContext') {
      params.push(ch.getText());
    }
  }
  const returnStmtNode = (bodyNode?.children ?? []).find(
    (c) => getNodeType(c) === 'ReturnStatementContext'
  );
  const returnExpr = (returnStmtNode?.children ?? []).find((c) => !isTerminal(c));
  if (!returnExpr) {
    throw new Error(`Function ${name} is missing a return expression`);
  }
  return { name, params, bodyExpr: returnExpr };
}

function extractPermissionDecl(node: AntlrNode): ParsedPermissionDecl {
  const children = node.children ?? [];
  const opIdNode = children.find((c) => getNodeType(c) === 'OperationIdContext');
  const permBodyNode = children.find((c) => getNodeType(c) === 'PermissionBodyContext');
  const operations: string[] = [];
  for (const ch of opIdNode?.children ?? []) {
    if (getNodeType(ch) === 'IdContext') {
      const opText = ch.getText();
      if (opText === 'read') {
        operations.push('get', 'list');
      } else if (opText === 'write') {
        operations.push('create', 'update', 'delete');
      } else {
        operations.push(opText);
      }
    }
  }
  const exprNode = (permBodyNode?.children ?? []).find((c) => !isTerminal(c));
  if (!exprNode) {
    throw new Error(`Permission declaration missing expression: ${node.getText()}`);
  }
  return { operations, conditionExpr: exprNode };
}

function splitMatchPathSegments(pathDeclNode: AntlrNode): string[] {
  const raw = pathDeclNode.getText().trim();
  return raw
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractMatchBlock(node: AntlrNode): ParsedMatchBlock {
  const children = node.children ?? [];
  const pathNode = children.find((c) => getNodeType(c) === 'PathDeclContext');
  const patternSegments = pathNode ? splitMatchPathSegments(pathNode) : [];
  const functions = new Map<string, ParsedFunctionDecl>();
  const permissions: ParsedPermissionDecl[] = [];
  const nestedMatches: ParsedMatchBlock[] = [];

  for (const ch of children) {
    if (getNodeType(ch) === 'MatchStatementContext') {
      for (const inner of ch.children ?? []) {
        const t = getNodeType(inner);
        if (t === 'FunctionDeclarationContext') {
          const fn = extractFunctionDecl(inner);
          functions.set(fn.name, fn);
        } else if (t === 'PermissionDeclarationContext') {
          permissions.push(extractPermissionDecl(inner));
        } else if (t === 'MatchRuleDeclarationContext') {
          nestedMatches.push(extractMatchBlock(inner));
        }
      }
    }
  }

  return {
    patternSegments,
    functions,
    permissions,
    nestedMatches,
  };
}

function parseRulesRootMatches(tree: AntlrNode): ParsedMatchBlock[] {
  const matches: ParsedMatchBlock[] = [];
  function walk(node: AntlrNode) {
    if (getNodeType(node) === 'MatchRuleDeclarationContext') {
      matches.push(extractMatchBlock(node));
      return;
    }
    for (const ch of node.children ?? []) {
      walk(ch);
    }
  }
  walk(tree);
  return matches;
}

function matchPathPattern(
  patternSegments: string[],
  targetSegments: string[]
): { matched: boolean; consumed: number; params: Record<string, string> } {
  const params: Record<string, string> = {};
  let pIdx = 0;
  let tIdx = 0;

  while (pIdx < patternSegments.length) {
    const seg = patternSegments[pIdx];
    const wildcardMulti = seg.match(/^\{([a-zA-Z0-9_]+)=\*\*\}$/);
    if (wildcardMulti) {
      params[wildcardMulti[1]] = targetSegments.slice(tIdx).join('/');
      return { matched: true, consumed: targetSegments.length, params };
    }
    if (tIdx >= targetSegments.length) {
      return { matched: false, consumed: 0, params: {} };
    }
    const wildcardSingle = seg.match(/^\{([a-zA-Z0-9_]+)\}$/);
    if (wildcardSingle) {
      params[wildcardSingle[1]] = targetSegments[tIdx];
      pIdx += 1;
      tIdx += 1;
    } else if (seg === targetSegments[tIdx]) {
      pIdx += 1;
      tIdx += 1;
    } else {
      return { matched: false, consumed: 0, params: {} };
    }
  }

  return { matched: true, consumed: tIdx, params };
}

interface MatchEvaluationCandidate {
  permission: ParsedPermissionDecl;
  functions: Map<string, ParsedFunctionDecl>;
  pathParams: Record<string, string>;
}

function collectMatchingPermissions(
  blocks: ParsedMatchBlock[],
  targetSegments: string[],
  operation: RulesOperation,
  inheritedFunctions: Map<string, ParsedFunctionDecl>,
  inheritedParams: Record<string, string>,
  out: MatchEvaluationCandidate[]
) {
  for (const block of blocks) {
    const res = matchPathPattern(block.patternSegments, targetSegments);
    if (!res.matched) continue;

    const mergedFunctions = new Map<string, ParsedFunctionDecl>(inheritedFunctions);
    for (const [k, v] of block.functions.entries()) {
      mergedFunctions.set(k, v);
    }
    const mergedParams = { ...inheritedParams, ...res.params };

    if (res.consumed === targetSegments.length) {
      for (const perm of block.permissions) {
        if (perm.operations.includes(operation)) {
          out.push({
            permission: perm,
            functions: mergedFunctions,
            pathParams: mergedParams,
          });
        }
      }
    } else {
      const remaining = targetSegments.slice(res.consumed);
      collectMatchingPermissions(
        block.nestedMatches,
        remaining,
        operation,
        mergedFunctions,
        mergedParams,
        out
      );
    }
  }
}

const parsedRulesAstCache = new Map<string, ParsedMatchBlock[]>();

export const MAX_FIRESTORE_RULE_EXPRESSIONS = 1000;

class ExpressionLimitExceededError extends Error {
  readonly count: number;

  constructor(count: number) {
    super(
      `Unable to evaluate the expression as the maximum of ${MAX_FIRESTORE_RULE_EXPRESSIONS} expressions to evaluate has been reached.`
    );
    this.count = count;
  }
}

export class FirestoreRulesEmulator {
  private readonly rootMatches: ParsedMatchBlock[];
  private readonly store = new Map<string, Record<string, unknown>>();
  private activeExprCount = 0;

  constructor(rulesSourceText: string) {
    let cached = parsedRulesAstCache.get(rulesSourceText);
    if (!cached) {
      const parsed = securityRulesParser.parseForESLint(rulesSourceText);
      cached = parseRulesRootMatches(parsed.services.tree);
      parsedRulesAstCache.set(rulesSourceText, cached);
    }
    this.rootMatches = cached;
  }

  static fromRulesFile(rulesFilePath = 'firestore.rules'): FirestoreRulesEmulator {
    const source = fs.readFileSync(rulesFilePath, 'utf8');
    return new FirestoreRulesEmulator(source);
  }

  clearDatabase(): void {
    this.store.clear();
  }

  seedDocument(docPath: string, data: Record<string, unknown>): void {
    this.store.set(this.normalizeRelativeDocPath(docPath), { ...data });
  }

  getDocument(docPath: string): Record<string, unknown> | undefined {
    return this.store.get(this.normalizeRelativeDocPath(docPath));
  }

  private normalizeRelativeDocPath(docPath: string): string {
    const trimmed = docPath.trim().replace(/^\/+/, '').replace(/\/+$/, '');
    const prefix = 'databases/(default)/documents/';
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length);
    }
    const altPrefix = 'databases/default/documents/';
    if (trimmed.startsWith(altPrefix)) {
      return trimmed.slice(altPrefix.length);
    }
    return trimmed;
  }

  evaluate(input: EvaluateRequestInput): {
    allowed: boolean;
    expressionCount: number;
    reason?: string;
  } {
    const relPath = this.normalizeRelativeDocPath(input.path);
    const relSegments = relPath.split('/').filter(Boolean);
    if (input.operation === 'list' && relSegments.length % 2 === 1) {
      relSegments.push('__query_doc__');
    }
    const fullSegments = ['databases', '(default)', 'documents', ...relSegments];

    const candidates: MatchEvaluationCandidate[] = [];
    collectMatchingPermissions(
      this.rootMatches,
      fullSegments,
      input.operation,
      new Map(),
      {},
      candidates
    );

    if (candidates.length === 0) {
      return { allowed: false, expressionCount: 0, reason: 'No matching rule found' };
    }

    const now = input.time ?? new EmulatorTimestamp(1_735_000_000, 0);

    if (input.operation === 'list') {
      const constraints = input.queryConstraints ?? [];
      const constraintData: Record<string, unknown> = {};
      for (const c of constraints) {
        if (c.op === '==') {
          constraintData[c.field] = c.value;
        }
      }
      const queryResourceProxy = new Proxy(constraintData, {
        get(target, prop: string) {
          if (Object.prototype.hasOwnProperty.call(target, prop)) {
            return target[prop];
          }
          throw new UnconstrainedResourceVariableError(prop);
        },
      });

      let lastReason = 'List permission denied';
      let maxExprCount = 0;
      for (const cand of candidates) {
        this.activeExprCount = 0;
        try {
          const ok = this.evalCandidate(cand, input, now, { data: queryResourceProxy });
          maxExprCount = Math.max(maxExprCount, this.activeExprCount);
          if (ok) {
            return { allowed: true, expressionCount: this.activeExprCount };
          }
        } catch (err) {
          maxExprCount = Math.max(maxExprCount, this.activeExprCount);
          if (
            err instanceof UnconstrainedResourceVariableError ||
            err instanceof ExpressionLimitExceededError ||
            err instanceof Error
          ) {
            lastReason = err.message;
          }
        }
      }
      return { allowed: false, expressionCount: maxExprCount, reason: lastReason };
    }

    const existingDoc = this.store.get(relPath);
    const existingResource = existingDoc ? { data: existingDoc } : null;
    let lastReason = 'Permission denied by security rules';
    let maxExprCount = 0;

    for (const cand of candidates) {
      this.activeExprCount = 0;
      try {
        const ok = this.evalCandidate(cand, input, now, existingResource);
        maxExprCount = Math.max(maxExprCount, this.activeExprCount);
        if (ok) {
          if (input.operation === 'create' || input.operation === 'update') {
            if (input.requestData) {
              this.store.set(relPath, { ...input.requestData });
            }
          } else if (input.operation === 'delete') {
            this.store.delete(relPath);
          }
          return { allowed: true, expressionCount: this.activeExprCount };
        }
      } catch (err) {
        maxExprCount = Math.max(maxExprCount, this.activeExprCount);
        if (err instanceof ExpressionLimitExceededError) {
          lastReason = err.message;
        }
      }
    }

    return { allowed: false, expressionCount: maxExprCount, reason: lastReason };
  }

  private evalCandidate(
    candidate: MatchEvaluationCandidate,
    input: EvaluateRequestInput,
    now: EmulatorTimestamp,
    existingResource: { data: Record<string, unknown> } | null
  ): boolean {
    const scope: Record<string, unknown> = {
      ...candidate.pathParams,
      request: {
        auth: input.auth
          ? {
              uid: input.auth.uid,
              token: {
                email: input.auth.token?.email ?? null,
                email_verified: input.auth.token?.email_verified ?? false,
                firebase: {
                  sign_in_provider: input.auth.token?.firebase?.sign_in_provider ?? 'password',
                },
              },
            }
          : null,
        time: now,
        resource: input.requestData ? { data: input.requestData } : null,
      },
      resource: existingResource,
    };

    const result = this.evalExpr(candidate.permission.conditionExpr, scope, candidate.functions);
    return result === true;
  }

  private resolvePathTemplate(pathNode: AntlrNode, scope: Record<string, unknown>): string {
    const raw = pathNode.getText();
    const replaced = raw.replace(/\$\(([a-zA-Z0-9_]+)\)/g, (_, varName: string) => {
      const val = scope[varName];
      return val !== undefined && val !== null ? String(val) : '';
    });
    return this.normalizeRelativeDocPath(replaced);
  }

  private extractExpressionListArgs(
    parentNode: AntlrNode,
    scope: Record<string, unknown>,
    functions: Map<string, ParsedFunctionDecl>
  ): unknown[] {
    const exprListNode = (parentNode.children ?? []).find(
      (c) => getNodeType(c) === 'ExpressionListContext'
    );
    if (!exprListNode) return [];
    const argValues: unknown[] = [];
    for (const argCh of exprListNode.children ?? []) {
      if (!isTerminal(argCh)) {
        argValues.push(this.evalExpr(argCh, scope, functions));
      }
    }
    return argValues;
  }

  private evalExpr(
    node: AntlrNode,
    scope: Record<string, unknown>,
    functions: Map<string, ParsedFunctionDecl>
  ): unknown {
    const type = getNodeType(node);
    const children = node.children ?? [];

    if (
      type !== 'PrimaryExpressionContext' &&
      type !== 'PrimarySimpleExpressionContext' &&
      type !== 'LiteralExpressionContext' &&
      type !== 'LiteralPrimaryExpressionContext' &&
      type !== 'ParensSimpleExpressionContext'
    ) {
      this.activeExprCount += 1;
      if (this.activeExprCount > MAX_FIRESTORE_RULE_EXPRESSIONS) {
        throw new ExpressionLimitExceededError(this.activeExprCount);
      }
    }

    switch (type) {
      case 'ParensSimpleExpressionContext': {
        return this.evalExpr(children[1], scope, functions);
      }
      case 'LogicalAndExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        if (left !== true) return false;
        const right = this.evalExpr(children[2], scope, functions);
        return right === true;
      }
      case 'LogicalOrExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        if (left === true) return true;
        const right = this.evalExpr(children[2], scope, functions);
        return right === true;
      }
      case 'UnaryNotExpressionContext': {
        const inner = this.evalExpr(children[1], scope, functions);
        return !inner;
      }
      case 'UnaryAdditiveExpressionContext':
      case 'UnaryMinusExpressionContext': {
        const op = children[0].getText();
        const inner = this.evalExpr(children[1], scope, functions);
        if (typeof inner !== 'number') return NaN;
        return op === '-' ? -inner : inner;
      }
      case 'EqualityExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        const op = children[1].getText();
        const right = this.evalExpr(children[2], scope, functions);
        const eq = valuesEqual(left, right);
        return op === '==' ? eq : !eq;
      }
      case 'RelationalExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        const op = children[1].getText();
        const right = this.evalExpr(children[2], scope, functions);
        if (typeof left !== 'number' || typeof right !== 'number') return false;
        if (op === '>=') return left >= right;
        if (op === '<=') return left <= right;
        if (op === '>') return left > right;
        if (op === '<') return left < right;
        return false;
      }
      case 'ExprInExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        const right = this.evalExpr(children[children.length - 1], scope, functions);
        const negated = children.some((c) => c.getText() === '!');
        let found = false;
        if (Array.isArray(right)) {
          found = right.some((item) => valuesEqual(item, left));
        } else if (right instanceof RulesEvaluationSymbol) {
          found = right.values.has(String(left));
        } else if (typeof right === 'object' && right !== null) {
          found = Object.prototype.hasOwnProperty.call(right, String(left));
        }
        return negated ? !found : found;
      }
      case 'ExprIsTypeIdExpressionContext': {
        const left = this.evalExpr(children[0], scope, functions);
        const typeId = children[children.length - 1].getText();
        const negated = children.some((c) => c.getText() === '!');
        const matchesType = this.checkTypeId(left, typeId);
        return negated ? !matchesType : matchesType;
      }
      case 'PrimaryExpressionContext':
      case 'PrimarySimpleExpressionContext':
      case 'LiteralExpressionContext':
      case 'LiteralPrimaryExpressionContext': {
        return this.evalExpr(children[0], scope, functions);
      }
      case 'LiteralContext': {
        const raw = node.getText();
        if (raw === 'true') return true;
        if (raw === 'false') return false;
        if (raw === 'null') return null;
        if (
          (raw.startsWith("'") && raw.endsWith("'")) ||
          (raw.startsWith('"') && raw.endsWith('"'))
        ) {
          return unquoteStringLiteral(raw);
        }
        return Number(raw);
      }
      case 'VariableSimpleExpressionContext':
      case 'IdentifierPrimaryExpressionContext': {
        const name = node.getText();
        if (Object.prototype.hasOwnProperty.call(scope, name)) {
          return scope[name];
        }
        return undefined;
      }
      case 'ListSimpleExpressionContext': {
        return this.extractExpressionListArgs(node, scope, functions);
      }
      case 'PathSimpleExpressionContext': {
        return this.resolvePathTemplate(children[0], scope);
      }
      case 'FunctionCallSimpleExpressionContext': {
        const fnName = children[0].getText();
        const argValues = this.extractExpressionListArgs(node, scope, functions);
        return this.invokeGlobalOrCustomFunction(fnName, argValues, scope, functions);
      }
      case 'MemberLookupSimpleExpressionContext': {
        const target = this.evalExpr(children[0], scope, functions);
        const memberName = children[2].getText();
        if (target === null || target === undefined || typeof target !== 'object') {
          throw new Error(`Cannot read property '${memberName}' of ${String(target)}`);
        }
        return (target as Record<string, unknown>)[memberName];
      }
      case 'IdMemberFunctionCallSimpleExpressionContext': {
        const baseName = children[0].getText();
        const target = scope[baseName];
        const methodName = children[2].getText();
        const argValues = this.extractExpressionListArgs(node, scope, functions);
        return this.invokeMemberFunction(target, methodName, argValues);
      }
      case 'MemberFunctionCallSimpleExpressionContext': {
        const target = this.evalExpr(children[0], scope, functions);
        const methodName = children[2].getText();
        const argValues = this.extractExpressionListArgs(node, scope, functions);
        return this.invokeMemberFunction(target, methodName, argValues);
      }
      default: {
        if (children.length === 1) {
          return this.evalExpr(children[0], scope, functions);
        }
        throw new Error(`Unsupported AST node type: ${type} (${node.getText()})`);
      }
    }
  }

  private checkTypeId(value: unknown, typeId: string): boolean {
    switch (typeId) {
      case 'string':
        return typeof value === 'string';
      case 'bool':
        return typeof value === 'boolean';
      case 'int':
        return typeof value === 'number' && Number.isInteger(value);
      case 'float':
      case 'number':
        return typeof value === 'number' && Number.isFinite(value);
      case 'timestamp':
        return value instanceof Timestamp;
      case 'list':
        return Array.isArray(value);
      case 'map':
        return (
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value) &&
          !(value instanceof Timestamp)
        );
      default:
        return false;
    }
  }

  private invokeGlobalOrCustomFunction(
    fnName: string,
    args: unknown[],
    scope: Record<string, unknown>,
    functions: Map<string, ParsedFunctionDecl>
  ): unknown {
    if (fnName === 'exists') {
      const pathStr = String(args[0] ?? '');
      return this.store.has(this.normalizeRelativeDocPath(pathStr));
    }
    if (fnName === 'get') {
      const pathStr = String(args[0] ?? '');
      const docData = this.store.get(this.normalizeRelativeDocPath(pathStr));
      if (!docData) {
        return null;
      }
      return { data: docData };
    }

    const customFn = functions.get(fnName);
    if (!customFn) {
      throw new Error(`Unknown function in rules: ${fnName}`);
    }

    const localScope: Record<string, unknown> = { ...scope };
    for (let i = 0; i < customFn.params.length; i++) {
      localScope[customFn.params[i]] = args[i];
    }
    return this.evalExpr(customFn.bodyExpr, localScope, functions);
  }

  private invokeMemberFunction(
    target: unknown,
    methodName: string,
    argValues: unknown[]
  ): unknown {
    if (typeof target === 'string') {
      if (methodName === 'size') {
        return target.length;
      }
      if (methodName === 'matches') {
        const pattern = String(argValues[0] ?? '');
        const re = new RegExp(pattern);
        return re.test(target);
      }
    }

    if (Array.isArray(target)) {
      if (methodName === 'size') {
        return target.length;
      }
      if (methodName === 'hasAll') {
        const set = new RulesEvaluationSymbol(target.map(String));
        return set.hasAll(argValues[0]);
      }
      if (methodName === 'hasOnly') {
        const set = new RulesEvaluationSymbol(target.map(String));
        return set.hasOnly(argValues[0]);
      }
    }

    if (target instanceof RulesEvaluationSymbol) {
      if (methodName === 'hasAll') {
        return target.hasAll(argValues[0]);
      }
      if (methodName === 'hasOnly') {
        return target.hasOnly(argValues[0]);
      }
      if (methodName === 'size') {
        return target.values.size;
      }
    }

    if (target instanceof RulesMapDiff) {
      if (methodName === 'affectedKeys') {
        return target.affectedKeys();
      }
    }

    if (typeof target === 'object' && target !== null && !Array.isArray(target)) {
      const obj = target as Record<string, unknown>;
      if (methodName === 'keys') {
        return new RulesEvaluationSymbol(Object.keys(obj));
      }
      if (methodName === 'size') {
        return Object.keys(obj).length;
      }
      if (methodName === 'diff') {
        const other = (argValues[0] ?? {}) as Record<string, unknown>;
        return new RulesMapDiff(obj, other);
      }
    }

    throw new Error(`Unsupported member method '${methodName}' on ${String(target)}`);
  }
}
