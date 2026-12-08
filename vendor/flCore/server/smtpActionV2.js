const { throwBadRequestError } = require("../../../core/api-utils")
const util = require("util")

const smtpActionV2 = async ({ req }, context, { smtp, testMail, logger }) =>
{
    const form = req.body

    const file = req.file && req.file.buffer
    const fileRow = {}
    if (file) {
        fileRow.data = file
        fileRow.name = req.file.originalname
        fileRow.mime = req.file.mimetype
    }

    let rows
    try {
        rows = JSON.parse(form.rows)
    }
    catch (err) {
        throw throwBadRequestError()
    }

    // Respond immediately, then send the mails sequentially in the background.
    // Parallel sends trigger SMTP rate limiting (ex. Gmail 421 4.3.0); sequential
    // background sends keep the HTTP request fast without hammering the provider.
    const sendAll = async () => {
        for (const row of rows) {
            logger && logger.debug(util.inspect({ row }))
            const data = {
                type: "html",
                to: (testMail) ? testMail : row.email,
                subject: row.subject,
                content: String(row.body || "").split("\n").join("<br>")
            }
            if (file) {
                data.attachments = { filename: fileRow.name, content: fileRow.data }
            }
            await smtp.sendMail(data)
        }
    }
    sendAll().catch((err) => {
        logger && logger.error(`[smtpActionV2] background send failed: ${err.message}`)
        console.error("[smtpActionV2] background send failed:", err)
    })

    return JSON.stringify({ status: "ok", queued: rows.length })
}

module.exports = {
    smtpActionV2
}