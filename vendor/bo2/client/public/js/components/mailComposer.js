/**
 * mailComposer — rich mail composer (subject + formatted content + attachment),
 * shown in a modal. Used:
 *   - unitarily from a card action (widget "bo2/mail")
 *   - grouped from a group tab (tab.mail: true)
 * Sends multipart FormData to POST /core/v1/smtp (smtpActionV2: rows JSON with
 * per-row { email, subject, body }, optional "attachment" file).
 */

import { h } from "../core/dom.js?v=110"
import { openModal } from "./modal.js?v=110"
import { toast } from "./toast.js?v=110"

/** Rows -> mail payload rows (identity fields + shared subject/body). */
export function mailRows(rows, { subject, body }) {
    return rows.map((r) => ({
        id: r.id,
        email: r.email,
        n_first: r.n_first,
        n_last: r.n_last,
        subject,
        body,
    }))
}

/** POST /core/v1/smtp with multipart formData. Returns true when accepted. */
export async function sendMail(rows, values) {
    const fd = new FormData()
    fd.append("rows", JSON.stringify(mailRows(rows, values)))
    if (values.file) fd.append("attachment", values.file, values.file.name)
    const res = await fetch("/core/v1/smtp", { method: "POST", credentials: "include", body: fd })
    return res.ok
}

/**
 * Builds the rich mail form body.
 * @returns {{ body: HTMLElement, getValues: () => { subject, body, file } }}
 */
export function buildMailForm(t) {
    const subjectInput = h("input", {
        type: "text", class: "form-control", id: "field-mail-subject",
        placeholder: t("subject", "Objet"), style: "width:100%;",
    })

    // Rich text editor: toolbar (bold / italic / underline / list) + contenteditable
    const editor = h("div", {
        id: "field-mail-body",
        contenteditable: "true",
        class: "form-control bo-mail-editor",
        style: "width:100%;min-height:160px;overflow-y:auto;background:#fff;",
    })
    const exec = (cmd) => { editor.focus(); document.execCommand(cmd, false, null) }
    const toolbar = h("div", { class: "bo-mail-toolbar", style: "display:flex;gap:.25rem;margin-bottom:.35rem;" }, [
        h("button", { type: "button", class: "btn btn-outline-secondary btn-sm", textContent: "B", title: t("bold", "Gras"), style: "font-weight:700;", onClick: () => exec("bold") }),
        h("button", { type: "button", class: "btn btn-outline-secondary btn-sm", textContent: "I", title: t("italic", "Italique"), style: "font-style:italic;", onClick: () => exec("italic") }),
        h("button", { type: "button", class: "btn btn-outline-secondary btn-sm", textContent: "U", title: t("underline", "Souligné"), style: "text-decoration:underline;", onClick: () => exec("underline") }),
        h("button", { type: "button", class: "btn btn-outline-secondary btn-sm", textContent: "• " + t("list", "Liste"), onClick: () => exec("insertUnorderedList") }),
    ])

    const fileInput = h("input", { type: "file", id: "field-mail-attachment", class: "form-control form-control-sm", style: "width:100%;" })

    const body = h("div", { style: "display:grid;gap:.6rem;" }, [
        h("div", { class: "form-outline" }, [
            subjectInput,
            h("label", { class: "form-label fl-static", for: "field-mail-subject", textContent: t("subject", "Objet") }),
        ]),
        h("div", {}, [toolbar, editor]),
        h("div", {}, [
            fileInput,
            h("label", { class: "form-label", for: "field-mail-attachment", textContent: t("attachment", "Pièce jointe") }),
        ]),
    ])

    const getValues = () => ({
        subject: subjectInput.value.trim(),
        body: editor.innerHTML,
        file: fileInput.files && fileInput.files[0] ? fileInput.files[0] : null,
    })
    return { body, getValues }
}

/**
 * Opens the rich mail modal for a set of rows (grouped action).
 * @param {Object} cfg
 * @param {Function} cfg.t - Translation
 * @param {Array} cfg.rows - Recipient rows (id, email, ...)
 * @param {string} [cfg.title] - Modal title
 */
export function openMailModal({ t, rows, title }) {
    const { body, getValues } = buildMailForm(t)
    let sending = false
    let sendBtn = null
    const modal = openModal({
        title: title || `${t("mail", "Envoyer un e-mail")} (${rows.length})`,
        body,
        modalClass: "bo-form-modal",
        backdropClass: "bo-form-backdrop",
        actions: [
            { label: t("cancel", "Annuler"), class: "btn-outline-secondary" },
            {
                label: `${t("send", "Envoyer")} (${rows.length})`, class: "btn-warning", closeOnClick: false,
                onClick: async (_e, close) => {
                    if (sending) return
                    const values = getValues()
                    if (!values.subject || !values.body.replace(/<[^>]+>/g, "").trim()) {
                        toast(t("mailIncomplete", "Objet et contenu requis"), "error")
                        return
                    }
                    sending = true
                    if (sendBtn) sendBtn.disabled = true
                    try {
                        const ok = await sendMail(rows, values)
                        if (ok) {
                            toast(t("mailSent", "E-mail(s) envoyé(s)"), "success")
                            close()
                        } else {
                            toast(t("mailError", "Échec de l'envoi"), "error")
                        }
                    } catch (e) {
                        toast(`${t("error", "Erreur")}: ${e.message}`, "error")
                    } finally {
                        sending = false
                        if (sendBtn) sendBtn.disabled = false
                    }
                },
            },
        ],
    })
    // footer buttons are appended last in the modal body: the last one is "Envoyer"
    sendBtn = Array.from(modal.el.querySelectorAll("button")).pop() || null
    return modal
}

/**
 * Card widget factory (widget "bo2/mail"): single recipient = the card row.
 */
export default function mailWidget({ row = {}, t }) {
    const { body, getValues } = buildMailForm(t)
    return {
        title: t("mail", "Envoyer un e-mail"),
        body,
        submitLabel: t("send", "Envoyer"),
        getValues,
        onSubmit: async (values) => {
            if (!values.subject || !values.body.replace(/<[^>]+>/g, "").trim()) {
                toast(t("mailIncomplete", "Objet et contenu requis"), "error")
                return false
            }
            const ok = await sendMail([row], values)
            toast(ok ? t("mailSent", "E-mail envoyé") : t("mailError", "Échec de l'envoi"), ok ? "success" : "error")
            return ok
        },
    }
}
