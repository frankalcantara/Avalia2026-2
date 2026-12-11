#!/usr/bin/env node
/**
 * .github/scripts/publicar-diagnostico-pr.mjs
 * Executa sob `on: workflow_run` (sem checkout de código do fork, sem secrets externos).
 * Lê apenas o JSON produzido pelo workflow read-only `Avaliador Automático de Projetos 2026`,
 * valida integridade contra a API do GitHub e publica comentários/labels (ou fecha PR T26).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const REPO = process.env.GITHUB_REPOSITORY || "frankalcantara/Avalia2026-2";
const REPORT_PATH = process.env.REPORT_PATH || "pr-diagnostics/report.json";
const WORKFLOW_RUN_HEAD_SHA = String(process.env.WORKFLOW_RUN_HEAD_SHA || "").trim();

const ALLOWED_LABEL_PATTERNS = [
  /^turma:(?:2A|2B|2C|3A)$/,
  /^modalidade:exame$/,
  /^status:aguardando-avaliacao$/,
  /^status:teste-bloqueado$/,
];

const TEST_KEY_REGEX = /^T26-(?:2A|2B|2C|2D|3A|3B)-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const MAX_COMMENTS = 2;
const MAX_COMMENT_LENGTH = 16000;

export function filterAllowedLabels(labels) {
  if (!Array.isArray(labels)) return [];
  const out = [];
  for (const raw of labels) {
    const label = String(raw || "").trim();
    if (ALLOWED_LABEL_PATTERNS.some((re) => re.test(label)) && !out.includes(label)) {
      out.push(label);
    }
  }
  return out;
}

export function validateReportPayload(rawReport, expectedHeadSha = "") {
  if (!rawReport || typeof rawReport !== "object") {
    return { valid: false, reason: "report_not_object" };
  }
  const prNumber = Number(rawReport.prNumber);
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    return { valid: false, reason: "invalid_pr_number" };
  }
  const reportHeadSha = String(rawReport.headSha || "").trim();
  if (expectedHeadSha && reportHeadSha && reportHeadSha !== expectedHeadSha) {
    return { valid: false, reason: "head_sha_mismatch" };
  }
  const comments = Array.isArray(rawReport.comments)
    ? rawReport.comments
        .filter((c) => typeof c === "string" && c.trim().length > 0)
        .slice(0, MAX_COMMENTS)
        .map((c) => c.slice(0, MAX_COMMENT_LENGTH))
    : [];
  const labels = filterAllowedLabels(rawReport.labels);
  return {
    valid: true,
    prNumber,
    headSha: reportHeadSha,
    comments,
    labels,
    closePr: Boolean(rawReport.closePr),
  };
}

async function githubApi(endpoint, options = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `https://api.github.com${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function confirmarPrEhTesteT26(prNumber) {
  const files = [];
  let page = 1;
  while (page <= 10) {
    const { ok, data } = await githubApi(`/repos/${REPO}/pulls/${prNumber}/files?per_page=100&page=${page}`);
    if (!ok || !Array.isArray(data) || data.length === 0) break;
    for (const item of data) files.push(item.filename);
    if (data.length < 100) break;
    page++;
  }
  if (files.length === 0) return false;
  const topFolders = new Set();
  for (const file of files) {
    const parts = file.split("/");
    if (parts.length < 2) return false;
    topFolders.add(parts[0].toUpperCase());
  }
  if (topFolders.size !== 1) return false;
  const onlyFolder = Array.from(topFolders)[0];
  return TEST_KEY_REGEX.test(onlyFolder);
}

async function main() {
  if (!GITHUB_TOKEN) {
    console.error("GITHUB_TOKEN ausente.");
    process.exit(1);
  }
  const absReport = path.resolve(process.cwd(), REPORT_PATH);
  if (!fs.existsSync(absReport)) {
    console.log(`Nenhum artifact encontrado em ${REPORT_PATH}. Nada a publicar.`);
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absReport, "utf8"));
  } catch (err) {
    console.error("Falha ao ler JSON do artifact:", err.message);
    process.exit(1);
  }

  const check = validateReportPayload(parsed, WORKFLOW_RUN_HEAD_SHA);
  if (!check.valid) {
    console.error(`Artifact rejeitado por segurança: ${check.reason}`);
    process.exit(1);
  }

  // Confirma contra a API do GitHub que o PR existe e pertence exatamente ao head_sha deste workflow_run
  const { ok: prOk, status: prStatus, data: prData } = await githubApi(`/repos/${REPO}/pulls/${check.prNumber}`);
  if (!prOk || !prData?.number) {
    console.error(`Não foi possível consultar PR #${check.prNumber} (HTTP ${prStatus}).`);
    process.exit(1);
  }
  if (WORKFLOW_RUN_HEAD_SHA && prData.head?.sha && prData.head.sha !== WORKFLOW_RUN_HEAD_SHA) {
    console.log(
      `[PR #${check.prNumber}] head.sha mudou (${prData.head.sha.slice(0, 7)} != ${WORKFLOW_RUN_HEAD_SHA.slice(0, 7)}). Ignorando diagnóstico obsoleto.`
    );
    return;
  }

  for (const body of check.comments) {
    const res = await githubApi(`/repos/${REPO}/issues/${check.prNumber}/comments`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
    if (!res.ok) {
      console.warn(`[PR #${check.prNumber}] Falha ao postar comentário (HTTP ${res.status}):`, JSON.stringify(res.data));
    }
  }

  if (check.labels.length > 0) {
    const res = await githubApi(`/repos/${REPO}/issues/${check.prNumber}/labels`, {
      method: "POST",
      body: JSON.stringify({ labels: check.labels }),
    });
    if (!res.ok) {
      console.warn(`[PR #${check.prNumber}] Falha ao aplicar labels (HTTP ${res.status}):`, JSON.stringify(res.data));
    }
  }

  if (check.closePr) {
    const isVerifiedT26 = await confirmarPrEhTesteT26(check.prNumber);
    if (!isVerifiedT26) {
      console.warn(`[PR #${check.prNumber}] Fechamento ignorado: pasta T26 não confirmada pela API.`);
    } else {
      const res = await githubApi(`/repos/${REPO}/pulls/${check.prNumber}`, {
        method: "PATCH",
        body: JSON.stringify({ state: "closed" }),
      });
      if (res.ok) {
        console.log(`[PR #${check.prNumber}] ✓ PR de teste (T26) fechado automaticamente.`);
      } else {
        console.warn(`[PR #${check.prNumber}] Falha ao fechar PR de teste (HTTP ${res.status}):`, JSON.stringify(res.data));
      }
    }
  }

  console.log(`[PR #${check.prNumber}] ✓ Diagnóstico publicado (${check.comments.length} comentário(s), ${check.labels.length} label(s)).`);
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isDirectExecution) {
  main();
}
