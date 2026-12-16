"use server";

import { z } from "zod";
import { unlink } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { processAndStoreImages, ImageProcessingError } from "@/lib/storage/images";
import { consume, clientIp } from "@/lib/rate-limit";
import { issueTicket, readTicket } from "@/lib/reports/ticket";
import { MAX_REPORT_ATTACHMENTS } from "@/types/report";

/**
 * Tetos das duas actions públicas.
 *
 * O envio limita enxurrada de denúncia falsa e o consumo de disco da VPS por
 * quem não fez login; o bilhete limita quantos formulários um mesmo IP abre.
 */
const SUBMIT_WINDOW_MS = 60 * 60 * 1000;
const MAX_SUBMITS_PER_IP = 5;
const TICKET_WINDOW_MS = 60 * 60 * 1000;
const MAX_TICKETS_PER_IP = 6;

/**
 * Abre uma sessão de preenchimento e devolve o bilhete assinado.
 *
 * Chamada quando o modal abre. Não identifica ninguém (id aleatório, nada
 * gravado): serve para o envio exigir um formulário realmente aberto.
 */
export async function openReportSession(): Promise<{ ticket: string | null }> {
  const limit = await consume(
    "report-session:" + (await clientIp()),
    MAX_TICKETS_PER_IP,
    TICKET_WINDOW_MS,
  );
  if (!limit.ok) return { ticket: null };
  return { ticket: issueTicket() };
}

/**
 * Canal PÚBLICO da Central de Denúncias.
 *
 * As actions deste arquivo rodam SEM sessão — são chamadas da tela de login,
 * antes de qualquer autenticação. Isso é o requisito, não um descuido:
 * obrigar o denunciante a entrar na plataforma já o identificaria.
 *
 * Em troca do anonimato, a superfície é deliberadamente estreita:
 *  - o destinatário é texto livre, guardado como veio (nenhuma consulta ao
 *    quadro de colaboradores responde a quem não fez login);
 *  - o relato tem teto de tamanho e as evidências passam pelo mesmo
 *    tratamento de imagem do resto do sistema (sharp → .webp em disco),
 *    limitadas a 5;
 *  - nada é devolvido ao cliente além do código gerado.
 *
 * A LEITURA das denúncias não está aqui: é exclusiva do DHO
 * (lib/reports/admin-actions.ts, atrás de `reports.manage`).
 */

const reportSchema = z.object({
  // Texto livre: quem denuncia escreve o nome como sabe. O teto existe
  // porque a rota é pública — ninguém despeja um romance neste campo.
  targetName: z
    .string()
    .trim()
    .min(3, "Informe a quem a denúncia se destina.")
    .max(120, "Nome muito longo."),
  description: z
    .string()
    .trim()
    .min(20, "Descreva o ocorrido com pelo menos 20 caracteres.")
    .max(5000, "Relato muito longo."),
});

export interface SubmitReportResult {
  ok: boolean;
  code?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
}

/**
 * Próximo código da denúncia (DEN-001, DEN-002, ...).
 *
 * Sai do maior número já emitido, não da contagem de linhas — e como denúncia
 * nunca é excluída, as duas contas coincidem hoje; a primeira continua correta
 * se isso mudar.
 */
async function nextReportCode(): Promise<string> {
  const rows = await prisma.report.findMany({ select: { code: true } });

  let highest = 0;
  for (const row of rows as Array<{ code: string }>) {
    const value = Number.parseInt(row.code.slice("DEN-".length), 10);
    if (Number.isFinite(value) && value > highest) highest = value;
  }
  return `DEN-${String(highest + 1).padStart(3, "0")}`;
}

/**
 * Registro de uma denúncia anônima.
 *
 * Mesma espinha da abertura de chamado: valida, trata as imagens com sharp
 * FORA da transação e grava denúncia + evidências atomicamente. Se o banco
 * falhar, os arquivos recém-gravados são removidos do disco — nenhum órfão
 * fica na VPS.
 */
export async function submitAnonymousReport(formData: FormData): Promise<SubmitReportResult> {
  // Envio também exige o bilhete: fecha o caminho de despejar denúncias por
  // script sem nem abrir o formulário.
  if (!readTicket(String(formData.get("ticket") ?? ""))) {
    return {
      ok: false,
      error: "Sessão do formulário expirada. Feche e abra a denúncia novamente.",
    };
  }

  const limit = await consume(
    "report-submit:" + (await clientIp()),
    MAX_SUBMITS_PER_IP,
    SUBMIT_WINDOW_MS,
  );
  if (!limit.ok) {
    return {
      ok: false,
      error: "Muitos envios seguidos. Tente novamente mais tarde.",
    };
  }

  const parsed = reportSchema.safeParse({
    targetName: formData.get("targetName"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, error: "Revise os campos destacados.", fieldErrors };
  }
  const data = parsed.data;

  const rawImages = formData
    .getAll("attachments")
    .filter((value): value is File => value instanceof File && value.size > 0);

  if (rawImages.length > MAX_REPORT_ATTACHMENTS) {
    return { ok: false, error: `Máximo de ${MAX_REPORT_ATTACHMENTS} evidências.` };
  }

  let stored: Awaited<ReturnType<typeof processAndStoreImages>> = [];
  try {
    stored = await processAndStoreImages(rawImages, "denuncias");
  } catch (error) {
    if (error instanceof ImageProcessingError) return { ok: false, error: error.message };
    console.error("[submitAnonymousReport] imagens:", error);
    return { ok: false, error: "Falha ao processar as evidências. Tente novamente." };
  }

  try {
    const code = await nextReportCode();

    const report = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.report.create({
        data: {
          code,
          // `targetUserId` fica nulo: o destinatário não é mais uma linha de
          // User. As denúncias antigas mantêm o vínculo que já tinham.
          targetName: data.targetName,
          description: data.description,
        },
      });

      if (stored.length > 0) {
        await tx.reportAttachment.createMany({
          data: stored.map((image, index) => ({
            reportId: created.id,
            filePath: image.publicPath,
            order: index,
          })),
        });
      }

      return created;
    });

    revalidatePath("/setores/rh");
    return { ok: true, code: report.code };
  } catch (error) {
    await Promise.allSettled(stored.map((image) => unlink(image.absolutePath)));
    console.error("[submitAnonymousReport] db:", error);
    return { ok: false, error: "Não foi possível registrar a denúncia. Tente novamente." };
  }
}
