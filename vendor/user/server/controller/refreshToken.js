const moment = require("moment")
const util = require("util")

const { checkToken, createToken } = require("../../../../core/tools/security")
const { createAccessToken } = require("./utils/createAccessToken")

// Rotation automatique du refresh token 1h avant son expiration (évite l'éjection
// en pleine session de travail) : nouveau jeton + nouvelle échéance en base + cookie.
const REFRESH_ROTATE_BEFORE_MS = 3600000

const rotateRefreshTokenIfNeeded = async ({ req, res }, context, config, sql, logger) =>
{
    const token = req.cookies.refresh
    if (!token) return
    try {
        const { status, payload } = await checkToken(token, config.jwtRefreshSecret)
        if (status !== "ok" || !payload || !payload.exp || !payload.id) return
        const remainingMs = payload.exp * 1000 - Date.now()
        if (remainingMs >= REFRESH_ROTATE_BEFORE_MS) return

        const newToken = createToken({ id: payload.id }, config.jwtRefreshSecret, config.jwtRefreshExpirationTime)
        const expiresAt = moment().add(config.jwtRefreshExpirationTime).format("YYYY-MM-DD HH:mm:ss")
        await sql.execute({
            context, type: "update", entity: "user", ids: [payload.id],
            data: { refresh_token_expires_at: expiresAt },
        })
        res.cookie("refresh", newToken, {
            httpOnly: true,
            secure: true,
            sameSite: "strict",
            path: "/",
            maxAge: config.jwtRefreshExpirationTime,
        })
        logger && logger.debug(`[refresh] rotated (remaining was ${Math.round(remainingMs / 60000)} min)`)
    }
    catch (error) {
        // La rotation ne doit jamais casser la requête
        logger && logger.warn(`[refresh] rotation failed: ${error.message}`)
    }
}

const refreshToken = async ({ req, res }, context, config, sql, logger) =>
{
    const token = req.cookies.refresh
    if (!token) {
        logger && logger.debug("No refresh token found in cookies")
        return false
    }

    try {
        const { status, payload } = await checkToken(token, config.jwtRefreshSecret)
        logger && logger.debug(util.inspect({ token, status, payload }))
        
        if (status === "invalid") {
            logger && logger.debug("Invalid refresh token")
            return false
        }
        else if (status === "expired") {
            logger && logger.debug("Expired refresh token")
            return false
        }
        else if (status === "ok") {
            if (payload.status === "expired") {
                logger && logger.debug("Expired password")
                return false
            }

            // Check the validity in database of the refresh token
            const user = (await sql.execute({ context, type: "select", entity: "user", columns: ["id", "refresh_token_expires_at"], where: { id: payload.id } }))[0]
            if (user.refresh_token_expires_at < moment().format("YYYY-MM-DD HH:mm:ss")) {
                logger && logger.debug("Token expired in database")
                return false
            }

            return await createAccessToken(context, config, { id: payload.id }, sql)
        }
        else {
            return false
        }
    }
    catch (error) {
        console.log({ error })
        return false
    }
}

module.exports = {
    refreshToken,
    rotateRefreshTokenIfNeeded
}