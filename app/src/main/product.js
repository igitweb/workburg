// Product settings: where suggestions go and how the license is checked.
// Each value can be overridden with an environment variable for testing.
import os from 'node:os';
import { app } from 'electron';

export const PRODUCT = {
  // Public repository that receives suggestions as GitHub issues.
  feedbackRepo: process.env.OFFICE_FEEDBACK_REPO ?? 'kaayro/office-feedback',
  trialDays: Number(process.env.OFFICE_TRIAL_DAYS ?? 14),
  // License provider (see license.js): 'none' until the sales channel is decided.
  licenseProvider: process.env.OFFICE_LICENSE_PROVIDER ?? 'none',
  buyUrl: process.env.OFFICE_BUY_URL ?? null,
  // Guided sign-in: when Claude has no session, onboarding offers to run the
  // official `claude auth login`. ⚠️ Confirm with Anthropic that a third-party
  // app may start this login before selling Office; turn it off with
  // OFFICE_GUIDED_LOGIN=0 (the user then signs in with Claude Code themselves).
  guidedLogin: process.env.OFFICE_GUIDED_LOGIN !== '0',
};

export function systemInfo() {
  return { version: app.getVersion(), platform: process.platform, arch: process.arch, osRelease: os.release() };
}

const KINDS = { idea: '💡 Idea', bug: '🐞 Error', other: '💬 Otra' };
const LABELS = { idea: 'idea', bug: 'bug', other: 'feedback' };

// Builds the "new issue" URL. Only what the user typed goes in it, plus the
// app version and OS when they ticked that box. The user sends it from GitHub.
export function feedbackUrl({ kind, title, body, includeSystem }) {
  const cleanKind = KINDS[kind] ? kind : 'other';
  const info = systemInfo();
  const text = [
    String(body ?? '').trim().slice(0, 4000),
    '',
    includeSystem ? `---\nOffice ${info.version} · ${info.platform} ${info.arch} (${info.osRelease})` : '',
    '_Enviado desde el botón de sugerencias de Office._',
  ]
    .filter((line, i) => line !== '' || i === 1)
    .join('\n');
  const params = new URLSearchParams({ title: `${KINDS[cleanKind]}: ${String(title ?? '').trim().slice(0, 120)}`, body: text, labels: LABELS[cleanKind] });
  return `https://github.com/${PRODUCT.feedbackRepo}/issues/new?${params}`;
}
