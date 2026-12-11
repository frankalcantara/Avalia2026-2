#!/usr/bin/env node
/**
 * .github/scripts/avaliar-pr.mjs
 * Pipeline Seguro de Pré-Inspeção de Pull Requests para frankalcantara/Avalia2026-2
 *
 * Executa sob `on: pull_request` com token SOMENTE LEITURA e ZERO secrets:
 * - Etapa 1: Lê os arquivos do PR via GitHub API, valida isolamento na pasta <CHAVE>/
 *            e consulta o endpoint público `/api/projetos2026/validar`.
 *            - Pull Requests de Teste (T26-...): marcados para rejeição e fechamento.
 *            - Pull Requests Oficiais (P26-...) e de Exame (E26-...): mantidos abertos.
 * - Etapa 2: Inspeciona a subpasta localmente com `validar-local.mjs` e gera o checklist preliminar.
 * - Saída: Grava `pr-diagnostics/report.json` (consumido pelo workflow privilegiado `workflow_run`
 *          para postar comentários/labels e fechar T26 sem jamais executar código do fork)
 *          e publica o resumo no `$GITHUB_STEP_SUMMARY`.
 */

import fs from "node:fs";
import path from "node:path";
import { inspecionarSubpasta } from "../../validar-local.mjs";

const API_BASE = (process.env.PROJETOS_API_BASE || "https://frank-active-reader.frank-alcantara.workers.dev").replace(/\/+$/, "");
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const REPO = process.env.GITHUB_REPOSITORY || "frankalcantara/Avalia2026-2";
const PR_NUMBER = Number(process.env.PR_NUMBER || 0);
const PR_HEAD_SHA = String(process.env.PR_HEAD_SHA || "").trim();
const WRITE_GITHUB = String(process.env.WRITE_GITHUB || "false").trim().toLowerCase() === "true";
const OUTPUT_REPORT_PATH = String(process.env.OUTPUT_REPORT_PATH || "").trim();
const STEP_SUMMARY_PATH = String(process.env.GITHUB_STEP_SUMMARY || "").trim();

const KEY_REGEX = /^(P26|E26|T26)-(2A|2B|2C|2D|3A|3B)-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

const report = {
  schemaVersion: 1,
  prNumber: PR_NUMBER,
  headSha: PR_HEAD_SHA,
  ok: true,
  chave: "",
  isTest: false,
  isExame: false,
  closePr: false,
  comments: [],
  labels: [],
  generatedAt: new Date().toISOString(),
};

async function githubApi(endpoint, options = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `https://api.github.com${endpoint}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function comentarNoPr(markdown) {
  report.comments.push(markdown);
  if (!WRITE_GITHUB || !GITHUB_TOKEN || !PR_NUMBER) {
    console.log("\n--- DIAGNÓSTICO DO PR ---\n" + markdown);
    return;
  }
  await githubApi(`/repos/${REPO}/issues/${PR_NUMBER}/comments`, {
    method: "POST",
    body: JSON.stringify({ body: markdown }),
  });
}

async function adicionarLabelsNoPr(labels) {
  for (const label of labels) {
    if (label && !report.labels.includes(label)) {
      report.labels.push(label);
    }
  }
  if (!WRITE_GITHUB || !GITHUB_TOKEN || !PR_NUMBER || !labels.length) return;
  await githubApi(`/repos/${REPO}/issues/${PR_NUMBER}/labels`, {
    method: "POST",
    body: JSON.stringify({ labels }),
  });
}

async function fecharPr() {
  report.closePr = true;
  if (!WRITE_GITHUB || !GITHUB_TOKEN || !PR_NUMBER) {
    console.log(`[Report] PR #${PR_NUMBER} marcado para fechamento (sem merge).`);
    return true;
  }
  const { ok, status, data } = await githubApi(`/repos/${REPO}/pulls/${PR_NUMBER}`, {
    method: "PATCH",
    body: JSON.stringify({ state: "closed" }),
  });
  if (!ok) {
    console.warn(`Falha ao fechar o PR #${PR_NUMBER} (HTTP ${status}):`, JSON.stringify(data));
    return false;
  }
  console.log(`✓ Pull Request #${PR_NUMBER} fechado (sem merge).`);
  return true;
}

function flushReport() {
  if (OUTPUT_REPORT_PATH) {
    const absPath = path.resolve(process.cwd(), OUTPUT_REPORT_PATH);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`✓ Relatório gravado em ${OUTPUT_REPORT_PATH}`);
  }
  if (STEP_SUMMARY_PATH && report.comments.length > 0) {
    try {
      fs.appendFileSync(STEP_SUMMARY_PATH, report.comments.join("\n\n---\n\n") + "\n", "utf8");
    } catch (err) {
      console.warn("Aviso ao gravar GITHUB_STEP_SUMMARY:", err.message);
    }
  }
}

async function recusarPullRequestDeTeste({ chave, student, motivo }) {
  const nome = student?.nomeCompleto ? `**${student.nomeCompleto}**` : "estudante";
  report.isTest = true;
  report.chave = chave;
  await comentarNoPr(
    [
      `## ❌ Pull Request de Teste Rejeitado e Fechado`,
      ``,
      `Olá, ${nome}! Este repositório **não aceita Pull Requests de teste (\`T26-...\`)**.`,
      ``,
      `- **Pasta/Chave detectada:** \`${chave}\``,
      `- **Motivo:** ${motivo}`,
      `- **Ação automática:** Pull Request fechado, sem merge e sem avaliação.`,
      ``,
      `O Projeto 0 é apenas um treino local/de deploy: **não abra Pull Request com a chave de teste** (\`T26-...\`).`,
      `Para o Exame / Recuperação, utilize a sua Chave de Exame (\`E26-...\`) obtida em \`https://frankalcantara.com/projetos2026/exame\` e abra um Pull Request contendo **apenas** a pasta \`E26-.../\`.`,
      ``,
      `> Nenhum Pull Request do Exame é avaliado ou mesclado antes de **10/12/2026 às 23:59 (horário de Brasília)**.`,
    ].join("\n")
  );
  await adicionarLabelsNoPr([
    "status:teste-bloqueado",
    ...(student?.turma ? [`turma:${student.turma}`] : []),
  ]);
  await fecharPr();
}

async function listarArquivosDoPr() {
  const files = [];
  let page = 1;
  while (page <= 10) {
    const { ok, data } = await githubApi(`/repos/${REPO}/pulls/${PR_NUMBER}/files?per_page=100&page=${page}`);
    if (!ok || !Array.isArray(data) || data.length === 0) break;
    for (const item of data) {
      files.push(item.filename);
    }
    if (data.length < 100) break;
    page++;
  }
  return files;
}

async function main() {
  if (!PR_NUMBER) {
    console.error("PR_NUMBER ausente.");
    process.exit(1);
  }

  let exitCode = 0;

  try {
    // 1. Verificar os arquivos alterados pelo Pull Request
    const changedFiles = await listarArquivosDoPr();
    if (changedFiles.length === 0) {
      report.ok = false;
      await comentarNoPr("❌ **Pull Request Rejeitado:** Nenhum arquivo foi encontrado neste Pull Request.");
      exitCode = 1;
      return;
    }

    const topFolders = new Set();
    const rootFilesTouched = [];

    for (const file of changedFiles) {
      const parts = file.split("/");
      if (parts.length < 2) {
        rootFilesTouched.push(file);
      } else {
        topFolders.add(parts[0].toUpperCase());
      }
    }

    if (rootFilesTouched.length > 0 || topFolders.size !== 1) {
      report.ok = false;
      await comentarNoPr(
        [
          `## ❌ Pull Request Inválido — Violação de Isolamento de Subpasta`,
          ``,
          `Seu Pull Request deve adicionar ou modificar arquivos **exclusivamente dentro da pasta nomeada com a sua Chave Única** (\`E26-.../\` no Exame ou \`P26-.../\`).`,
          ``,
          `- **Pastas de topo detectadas:** ${Array.from(topFolders).map((f) => `\`${f}/\``).join(", ") || "nenhuma"}`,
          ...(rootFilesTouched.length > 0
            ? [`- **Arquivos fora da sua pasta que não podem ser alterados:** ${rootFilesTouched.map((f) => `\`${f}\``).join(", ")}`]
            : []),
          ``,
          `⚠️ **Atenção:** alterar arquivos fora da sua pasta anula a entrega (nota zerada). Execute \`node iniciar.mjs SUA-CHAVE\` e faça \`git add SUA-CHAVE/\` para enviar apenas a sua pasta.`,
        ].join("\n")
      );
      exitCode = 1;
      return;
    }

    const chave = Array.from(topFolders)[0];
    report.chave = chave;
    if (!KEY_REGEX.test(chave)) {
      report.ok = false;
      await comentarNoPr(
        `## ❌ Formato de Pasta Inválido (\`${chave}/\`)\n\nA pasta deve ter exatamente o nome da sua Chave de Exame/Recuperação (\`E26-TURMA-XXXX-XXXX-XXXX-XXXX\`) ou da sua Chave Oficial (\`P26-TURMA-XXXX-XXXX-XXXX-XXXX\`).`
      );
      exitCode = 1;
      return;
    }

    // 1.1. Bloqueio imediato de qualquer entrega de teste (T26-...)
    if (chave.startsWith("T26-")) {
      console.log(`✗ Pull Request de teste detectado (${chave}). Rejeitando e fechando...`);
      await recusarPullRequestDeTeste({
        chave,
        motivo: "Entregas com chave de teste (T26-...) não são aceitas neste repositório.",
      });
      exitCode = 0;
      return;
    }

    // 2. Validar a Chave no Endpoint Público do Worker (frankalcantara.com/api/projetos2026/validar)
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Avalia2026-Evaluator/2.0 (GitHubActions)",
    };

    const validarUrl = `${API_BASE}/api/projetos2026/validar?chave=${encodeURIComponent(chave)}`;
    console.log(`[Validar] Consultando: ${validarUrl}`);
    const valRes = await fetch(validarUrl, {
      method: "GET",
      headers,
    });
    const valText = await valRes.text();
    let valData = {};
    try {
      valData = JSON.parse(valText);
    } catch (err) {
      console.error(`[Validar] Erro no parse JSON (HTTP ${valRes.status}):`, valText.slice(0, 300));
    }
    console.log(`[Validar] HTTP ${valRes.status} -> valid: ${valData.valid}, student: ${valData.student?.nomeCompleto || "N/A"}`);

    if (!valRes.ok || !valData.valid) {
      report.ok = false;
      const portalUrl = chave.startsWith("E26-")
        ? "https://frankalcantara.com/projetos2026/exame"
        : "https://frankalcantara.com/projetos2026";
      await comentarNoPr(
        [
          `## ❌ Não Foi Possível Identificar o Aluno ou Validar a Chave (\`${chave}\`)`,
          ``,
          `- **Motivo:** ${valData.message || valData.error || "Chave não localizada no sistema de sorteio."}`,
          ``,
          `Verifique se você copiou a chave corretamente em \`${portalUrl}\` e se já confirmou o e-mail de recebimento.`,
        ].join("\n")
      );
      exitCode = 1;
      return;
    }

    const { student, project, isTest } = valData;
    const isExame = Boolean(valData.isExame || chave.startsWith("E26-"));
    report.isExame = isExame;

    // 2.1. Bloqueio defensivo: a API também pode classificar a entrega como teste
    if (isTest) {
      console.log(`✗ A API classificou ${chave} como Projeto 0 (teste). Rejeitando e fechando...`);
      await recusarPullRequestDeTeste({
        chave,
        student,
        motivo: "A API classificou esta entrega como Projeto 0 (teste, sem nota).",
      });
      exitCode = 0;
      return;
    }

    // 3. Aluno e Projeto identificados com sucesso — merge NUNCA é automático
    console.log(`✓ Aluno identificado: ${student.nomeCompleto} (RA: ${student.ra}, Turma: ${student.turma})`);
    console.log(`✓ ${isExame ? "Exame/Recuperação E26" : "Projeto Oficial P26"}: Pull Request #${PR_NUMBER} mantido ABERTO.`);

    await comentarNoPr(
      [
        `## ✅ Etapa 1 Concluída: Aluno Identificado e Entrega Registrada com Sucesso!`,
        ``,
        `- **Estudante:** ${student.nomeCompleto}`,
        `- **RA (Matrícula):** \`${student.ra}\``,
        `- **Turma:** \`${student.turma}\``,
        `- **Chave Validada:** \`${chave}\` (${isExame ? "🔄 **Exame / Recuperação — Nota de 0,0 a 10,0 · Prazo: 10/12/2026 às 23:59 (horário de Brasília)**" : "🏆 **Projeto Oficial Sorteado — Rubrica de 100 pontos**"})`,
        `- **Projeto Correspondente:** **#${project.id} — ${project.title}**`,
        `- **Status do Pull Request:** Aberto e Registrado ✅ (${isExame ? "nenhum trabalho é corrigido ou mesclado antes de 10/12/2026 às 23:59; você pode atualizar ou reenviar quantas vezes quiser até o prazo limite, e apenas o último envio válido dentro do prazo é considerado" : "nenhum merge é feito automaticamente; a avaliação e o merge são executados após o encerramento do prazo"})`,
      ].join("\n")
    );

    // 4. Etapa 2: Inspecionar a subpasta do aluno
    let targetFolder = chave;
    if (!fs.existsSync(path.resolve(process.cwd(), chave))) {
      const entries = fs.readdirSync(process.cwd());
      const match = entries.find((e) => e.toUpperCase() === chave.toUpperCase());
      if (match) targetFolder = match;
    }
    const folderPath = path.resolve(process.cwd(), targetFolder);
    const { checks, cloudflareUrl } = await inspecionarSubpasta(folderPath, chave, { checkLiveUrl: true });

    const chaveLocalizada = checks.cloudflareHasHashInFooter;
    const rodapeDiagnostico = chaveLocalizada
      ? checks.footerHasHash
        ? "Chave localizada no rodapé"
        : "Chave localizada no HTML"
      : checks.hasFooterElement
        ? "Rodapé presente, mas faltam informações: Chave Única não localizada"
        : "Elemento footer não localizado";

    const checklistMarkdown = [
      `## 📋 Diagnóstico Preliminar de Entrega — Projeto #${project.id} (\`${chave}\`)`,
      ``,
      `Olá, **${student.nomeCompleto}**! Seu Pull Request foi registrado e inspecionado com sucesso.`,
      ``,
      `### Status dos Pré-Requisitos Técnicos`,
      `| Item Verificado | Status | Diagnóstico |`,
      `| :--- | :---: | :--- |`,
      `| **1. Deploy Online no Cloudflare** | ${checks.cloudflareOnline ? "✅ OK" : "⚠️ PENDENTE"} | ${checks.cloudflareOnline ? `Online em ${cloudflareUrl}` : "Não foi possível conectar à URL da Cloudflare informada no README"} |`,
      `| **2. Serverless (Functions + D1 + Discord OAuth2)** | ${checks.hasCloudflareFunctions && checks.hasD1BindingOrSql ? "✅ OK" : "⚠️ PENDENTE"} | Functions: ${checks.hasCloudflareFunctions ? "Sim" : "Não"} · D1: ${checks.hasD1BindingOrSql ? "Sim" : "Não"} · Discord OAuth2: ${checks.hasDiscordOAuth ? "Sim" : "Não"} |`,
      `| **3. Frontend HTML5/CSS3/JS Vanilla** | ${checks.hasVanillaFrontend && !checks.hasProhibitedFrameworks ? "✅ OK" : "⚠️ ATENÇÃO"} | ${checks.hasProhibitedFrameworks ? "Frameworks proibidos detectados" : "HTML/CSS/JS puro"} |`,
      `| **4. Engenharia de Agentes (Mín. 3 Agentes + Teste + Skills)** | ${checks.hasAgentsDoc && checks.agentsCountDetected >= 3 && checks.hasTestingAgent && checks.skillsCount >= 1 ? "✅ OK" : "⚠️ PENDENTE"} | Agentes: ${checks.agentsCountDetected} · Agente de Teste: ${checks.hasTestingAgent ? "Sim" : "Não"} · Skills: ${checks.skillsCount} |`,
      `| **5. Licença MIT + Chave no README e Rodapé** | ${checks.hasMitLicense && checks.hasReadmeWithHash && chaveLocalizada ? "✅ OK" : "⚠️ PENDENTE"} | MIT: ${checks.hasMitLicense ? "Sim" : "Não"} · README: ${checks.hasReadmeWithHash ? "Sim" : "Não"} · Rodapé: ${rodapeDiagnostico} |`,
      ``,
      isExame
        ? `💡 **Observação (Exame / Recuperação):** Seu Pull Request permanece **ABERTO** e **não será corrigido antes do prazo limite (10/12/2026 às 23:59, horário de Brasília)**. Você pode enviar melhorias ou novos envios quantas vezes quiser até o prazo limite — cada novo envio válido substitui o anterior e apenas o último envio válido dentro do prazo será avaliado na escala de **0,0 a 10,0** (rubrica de 100 pontos).`
        : `💡 **Observação:** Seu Pull Request permanece **ABERTO**. Você pode continuar realizando commits e melhorias até o prazo limite — apenas o último envio válido dentro do prazo será avaliado na data de encerramento das entregas.`,
    ].join("\n");

    await comentarNoPr(checklistMarkdown);
    await adicionarLabelsNoPr([
      `turma:${student.turma}`,
      ...(isExame ? ["modalidade:exame"] : []),
      "status:aguardando-avaliacao",
    ]);
  } finally {
    flushReport();
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

main();
