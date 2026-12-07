#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

export function loadBranchProtectionPolicy(
  policyPath = path.join(REPO_ROOT, '.github/branch-protection.json')
) {
  const raw = fs.readFileSync(policyPath, 'utf8');
  return JSON.parse(raw);
}

export function validateBranchProtectionPolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== 'object') {
    return { valid: false, errors: ['Policy must be a JSON object.'] };
  }
  if (policy.branch !== 'main') {
    errors.push('Target branch must be "main".');
  }
  const protection = policy.protection;
  if (!protection || typeof protection !== 'object') {
    return { valid: false, errors: ['Missing "protection" object.'] };
  }

  const checks = protection.required_status_checks;
  if (!checks || typeof checks !== 'object') {
    errors.push('Missing "required_status_checks" configuration.');
  } else {
    if (checks.strict !== true) {
      errors.push('required_status_checks.strict must be true.');
    }
    if (!Array.isArray(checks.contexts) || !checks.contexts.includes('build')) {
      errors.push('required_status_checks.contexts must include "build".');
    }
  }

  if (protection.enforce_admins !== true) {
    errors.push('enforce_admins must be true.');
  }
  if (protection.allow_force_pushes !== false) {
    errors.push('allow_force_pushes must be false.');
  }
  if (protection.allow_deletions !== false) {
    errors.push('allow_deletions must be false.');
  }
  if (protection.required_conversation_resolution !== true) {
    errors.push('required_conversation_resolution must be true.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateCiWorkflowForPullRequests(
  workflowPath = path.join(REPO_ROOT, '.github/workflows/ci.yml')
) {
  const errors = [];
  if (!fs.existsSync(workflowPath)) {
    return { valid: false, errors: [`Missing CI workflow file at ${workflowPath}`] };
  }
  const content = fs.readFileSync(workflowPath, 'utf8');

  const requiredSnippets = [
    { pattern: /^\s*pull_request:\s*$/m, label: 'pull_request trigger' },
    { pattern: /^\s*push:\s*$/m, label: 'push trigger' },
    { pattern: /^\s*build:\s*$/m, label: 'build job identifier' },
    { pattern: /bun install --frozen-lockfile/, label: 'frozen lockfile dependency install' },
    { pattern: /bun run typecheck/, label: 'typecheck step' },
    { pattern: /bun run lint/, label: 'lint step' },
    { pattern: /bun run test/, label: 'unit & integration test step' },
    { pattern: /bun run build/, label: 'production build step' },
  ];

  for (const req of requiredSnippets) {
    if (!req.pattern.test(content)) {
      errors.push(`CI workflow is missing required ${req.label}.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

async function applyBranchProtection({ repo, branch, token, protection }) {
  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error(`Invalid repository slug: "${repo}". Expected "owner/repo".`);
  }
  const apiUrl = `https://api.github.com/repos/${repo}/branches/${encodeURIComponent(branch)}/protection`;
  const response = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Crownline-Chess-Branch-Protection',
    },
    body: JSON.stringify(protection),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(
      `GitHub API returned HTTP ${response.status} when applying branch protection to ${repo}@${branch}: ${bodyText}`
    );
  }
  return await response.json();
}

async function main() {
  const args = process.argv.slice(2);
  const modeVerify = args.includes('--verify') || args.length === 0;
  const modeApply = args.includes('--apply');

  const policy = loadBranchProtectionPolicy();
  const policyValidation = validateBranchProtectionPolicy(policy);
  const workflowValidation = validateCiWorkflowForPullRequests();

  if (!policyValidation.valid || !workflowValidation.valid) {
    for (const err of [...policyValidation.errors, ...workflowValidation.errors]) {
      console.error(`::error::${err}`);
    }
    process.exit(1);
  }

  if (modeVerify) {
    console.log(
      `Verified Pull Request CI workflow (.github/workflows/ci.yml) and branch protection policy (.github/branch-protection.json) for branch "${policy.branch}" with required status checks: ${policy.protection.required_status_checks.contexts.join(', ')}.`
    );
  }

  if (modeApply) {
    const repoIdx = args.indexOf('--repo');
    const branchIdx = args.indexOf('--branch');
    const repo =
      (repoIdx !== -1 && args[repoIdx + 1]) || process.env.GITHUB_REPOSITORY || '';
    const branch =
      (branchIdx !== -1 && args[branchIdx + 1]) || policy.branch || 'main';
    const token =
      process.env.BRANCH_PROTECTION_TOKEN ||
      process.env.ADMIN_GITHUB_TOKEN ||
      process.env.GH_TOKEN ||
      '';

    if (!token) {
      console.warn(
        '::warning::BRANCH_PROTECTION_TOKEN is not set; skipping remote GitHub API branch protection update.'
      );
      return;
    }

    await applyBranchProtection({
      repo,
      branch,
      token,
      protection: policy.protection,
    });
    console.log(`Successfully applied branch protection rules to ${repo}@${branch}.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
