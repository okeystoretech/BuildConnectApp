"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader } from "@/components/ui/image-uploader";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { openReportSession } from "@/lib/reports/actions";
import { useUploadProgress, uploadPhaseLabel } from "@/lib/use-upload-progress";
import { MAX_REPORT_ATTACHMENTS } from "@/types/report";

/**
 * O que a rota `/api/uploads` devolve para a denúncia — o mesmo objeto que a
 * Server Action devolvia, só que atravessando JSON.
 */
interface AnonymousReportPayload {
  ok: boolean;
  code?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
}

export interface AnonymousReportModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Formulário público de denúncia anônima.
 *
 * Vive na tela de LOGIN, antes da autenticação: pedir para entrar já
 * identificaria quem denuncia. Nada aqui — nem no que é enviado ao servidor —
 * carrega a identidade de quem preenche.
 *
 * Três campos: a quem se destina, o relato e até cinco evidências. O
 * destinatário é texto livre — assim a denúncia alcança quem não está
 * cadastrado, e nenhuma consulta ao quadro de colaboradores fica exposta a
 * quem não fez login.
 */
export function AnonymousReportModal({ open, onClose }: AnonymousReportModalProps) {
  const [target, setTarget] = useState("");

  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<readonly File[]>([]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const upload = useUploadProgress<AnonymousReportPayload>();
  const [sentCode, setSentCode] = useState<string | null>(null);

  // Bilhete assinado da sessão de preenchimento (ver lib/reports/ticket.ts).
  // Emitido quando o modal abre. Não identifica quem preenche.
  const ticket = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let ativo = true;
    void openReportSession().then((r) => {
      if (ativo) ticket.current = r.ticket;
    });
    return () => {
      ativo = false;
    };
  }, [open]);

  function reset() {
    setTarget("");
    setDescription("");
    setFiles([]);
    setErrors({});
    setFormError(null);
    setSentCode(null);
    setSubmitting(false);
  }

  function handleClose() {
    if (submitting) return;
    reset();
    onClose();
  }

  async function handleSubmit() {
    const next: Record<string, string> = {};
    if (target.trim().length < 3) next.targetName = "Informe a quem a denúncia se destina.";
    if (description.trim().length < 20) {
      next.description = "Descreva o ocorrido com pelo menos 20 caracteres.";
    }
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    const data = new FormData();
    data.set("targetName", target.trim());
    data.set("description", description);
    data.set("ticket", ticket.current ?? "");
    for (const file of files) data.append("attachments", file);

    const sent = await upload.send("denuncia", data);
    setSubmitting(false);

    if (!sent.ok) {
      const payload = sent.data;
      if (payload?.fieldErrors) setErrors(payload.fieldErrors);
      setFormError(sent.error ?? "Não foi possível registrar a denúncia.");
      return;
    }
    setSentCode(sent.data?.code ?? null);
  }

  return (
    <Modal open={open} onClose={handleClose} dismissible={!submitting} className="max-w-lg">
      <div className="scrollbar-slim max-h-[85vh] overflow-y-auto p-6">
        <header className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-foreground">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Denúncia anônima
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Recebida diretamente pelo DHO. Não registramos quem enviou.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar"
            className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {sentCode ? (
          // Confirmação: o código é a única referência que o denunciante leva.
          <div className="space-y-4 py-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
            <div>
              <p className="text-base font-semibold text-foreground">Denúncia registrada</p>
              <p className="mt-1 text-sm text-muted">
                O DHO recebeu o relato e vai tratá-lo na Central de Denúncias.
              </p>
            </div>
            <p className="mx-auto w-fit rounded-lg border border-border bg-surface-2 px-4 py-2 font-mono text-sm text-foreground">
              {sentCode}
            </p>
            <p className="text-[11px] leading-relaxed text-muted">
              Guarde este código se quiser mencioná-lo depois. Como o envio é anônimo, não há
              como recuperá-lo por aqui.
            </p>
            <Button className="w-full" onClick={handleClose}>
              Fechar
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex gap-2.5 rounded-lg border border-primary/25 bg-primary/[0.06] p-3">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
              <p className="text-xs leading-relaxed text-foreground">
                Nenhum dado seu é solicitado ou gravado: não pedimos login, nome ou contato. O
                DHO recebe apenas o destinatário, o relato e as evidências anexadas.
              </p>
            </div>

            {/* Destinatário — texto livre. */}
            <div>
              <Label htmlFor="report-target">A quem a denúncia se destina *</Label>
              <Input
                id="report-target"
                value={target}
                maxLength={120}
                autoComplete="off"
                placeholder="Nome da pessoa, do setor ou da liderança"
                onChange={(e) => {
                  setTarget(e.target.value);
                  if (errors.targetName) setErrors((prev) => ({ ...prev, targetName: "" }));
                }}
                className={cn(errors.targetName && "border-danger")}
                aria-invalid={Boolean(errors.targetName)}
              />
              {errors.targetName && (
                <p className="mt-1.5 text-xs text-danger">{errors.targetName}</p>
              )}
            </div>

            {/* Relato */}
            <div>
              <Label htmlFor="report-description">Descrição do ocorrido *</Label>
              <Textarea
                id="report-description"
                value={description}
                rows={6}
                maxLength={5000}
                placeholder="Conte o que aconteceu: quando, onde e quem estava envolvido."
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) setErrors((prev) => ({ ...prev, description: "" }));
                }}
                aria-invalid={Boolean(errors.description)}
              />
              {errors.description && (
                <p className="mt-1.5 text-xs text-danger">{errors.description}</p>
              )}
            </div>

            {/* Evidências */}
            <ImageUploader
              files={files}
              onChange={setFiles}
              max={MAX_REPORT_ATTACHMENTS}
              label="Evidências (opcional)"
            />

            {formError && (
              <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
                {formError}
              </p>
            )}

            {/* Anexos de denúncia são imagens, e o envio pode demorar em rede
                ruim. Os 100% marcam os bytes entregues; o rótulo vira
                "Processando…" enquanto o servidor trata e grava. */}
            {submitting && (
              <div>
                <Progress
                  value={upload.phase === "processing" ? 100 : upload.percent}
                  tone="primary"
                  label="Progresso do envio"
                />
                <p className="mt-1.5 text-xs text-muted">
                  {uploadPhaseLabel(upload.phase, upload.percent)}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="secondary"
                onClick={handleClose}
                disabled={submitting}
                className="h-11"
              >
                Cancelar
              </Button>
              <Button onClick={handleSubmit} disabled={submitting} className="h-11">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? uploadPhaseLabel(upload.phase, upload.percent) : "Enviar denúncia"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
