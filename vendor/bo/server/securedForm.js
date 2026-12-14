const { createToken } = require("../../../core/tools/security")
const { createSqlClient } = require("../../flCore/server/model/sql-client")
const { createMailClient } = require("../../utils/mail-client")

/**
 * POST /bo/securedForm
 * Body: { rows: [{ id }], link: "mes-cours/inscription/:id" }
 * Génère pour chaque ligne un jeton sécurisé (valable 4 jours) et envoie par mail
 * le lien du formulaire pré-renseigné à l'élève (email du cours_student lié).
 */
const securedForm = async ({ req }, { context, logger }) =>
{
    const body = req.body || {}
    const rows = Array.isArray(body.rows) ? body.rows : []
    const linkTemplate = body.link || "mes-cours/inscription/:id"

    const bo = context.settings.server.middlewares.bo
    const mesCours = context.settings.server.middlewares.mesCours
    const sql = await createSqlClient({ config: mesCours.db, logger, dbName: mesCours.db.dbName })
    // Même procédure que core/v1/smtp : client mail du bloc bo, testMail lu dans
    // la config smtp — si renseigné, tous les mails sont redirigés vers cette adresse.
    const mail = createMailClient({ config: bo.smtp, logger })
    const testMail = bo.smtp && bo.smtp.testMail
    const secret = mesCours.jwtSecuredFormSecret
    const expiresIn = Number(mesCours.jwtSecuredFormExpirationTime) || 4 * 86400000
    const baseUrl = (bo.baseUrl || mesCours.selfUrl || "").replace(/\/$/, "")

    let sent = 0
    const errors = []
    for (const row of rows) {
        const id = row.id
        try {
            const subs = await sql.execute({
                context,
                type: "select",
                entity: "cours_subscription",
                columns: ["id", "student_id", "email", "n_first", "n_last", "program_name", "place_name"],
                where: { id }
            })
            if (!subs.length) { errors.push(`subscription ${id} introuvable`); continue }
            const sub = subs[0]
            const email = sub.email
            if (!email) { errors.push(`subscription ${id} sans email`); continue }

            const token = createToken({ subscription_id: id, email }, secret, expiresIn)
            const link = `${baseUrl}/${linkTemplate.replace(":id", token)}`
            const prenom = sub.n_first || ""
            await mail.sendMail({
                to: (testMail) ? testMail : email,
                subject: "Votre formulaire d'inscription ISD",
                type: "html",
                content: `Bonjour ${prenom},<br><br>` +
                    "Vous pouvez compléter votre dossier d'inscription en suivant ce lien sécurisé (valable 4 jours) :<br>" +
                    `<a href="${link}">${link}</a><br><br>` +
                    `Programme : ${sub.program_name || "-"} — Campus : ${sub.place_name || "-"}<br><br>` +
                    "Institut Supérieur du Droit",
            })
            sent++
        } catch (e) {
            errors.push(`${id}: ${e.message}`)
        }
    }
    logger && logger.info(`[securedForm] sent=${sent} errors=${errors.length}`)
    return { status: "ok", sent, errors }
}

module.exports = securedForm
