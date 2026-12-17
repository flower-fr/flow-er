const util = require("util")

const { checkToken } = require("../../../../core/tools/security")
const { refreshToken, rotateRefreshTokenIfNeeded } = require("./refreshToken")

// Appel API (fetch/XHR) -> 401 JSON au lieu d'une redirection 302 que fetch suivrait
// silencieusement (la SPA croirait recevoir une réponse 200 HTML)
const wantsJson = (req) => /json/i.test(req.headers.accept || "") || !!req.xhr || req.headers["x-requested-with"] === "XMLHttpRequest"
const redirectLogin = (req, res) => (wantsJson(req) ? res.status(401).json({ error: "unauthorized" }) : res.redirect("/user/login"))

const sessionCookieMiddleware = (config, context, sql, logger) => async (req, res, next) => {

    let session = req.cookies["session"], token

    if (!session) {
        session = req.query.jwt
        if (!session) {
            return handleAccessToken({ req, res, next }, context, config, sql, logger)
        }
        token = session
    } else { // Deprecated
        const [schema, t] = session.split(" ")
        if (!t || schema !== "Bearer") {
            return redirectLogin(req, res)
        }
        token = t
    }

    try {
        const { status, payload } = await checkToken(token, config.apiKey)
        if (status === "invalid") {
            return redirectLogin(req, res)
        }
        else if (status === "expired") {
            return redirectLogin(req, res)
        }
        else if (status === "ok") {
            if (payload.status === "expired") {
                return res.redirect("/user/change-password")
            }
            if (context) context.user = payload
            await rotateRefreshTokenIfNeeded({ req, res }, context, config, sql, logger)
            next()
        }
        else {
            return redirectLogin(req, res)
        }
    }
    catch (error) {
        return redirectLogin(req, res)
    }
}

const handleAccessToken = async ({ req, res, next }, context, config, sql, logger) => {
    let token = req.cookies["access"]
    if (!token) {
        token = await renewAccessToken({ req, res }, context, config, sql, logger)
        if (!token) {
            return redirectLogin(req, res)
        }
    }

    try {
        let { status, payload } = await checkToken(token, config.apiKey)
        if (status === "invalid") {
            return redirectLogin(req, res)
        }
        else if (status === "expired") {
            token = await renewAccessToken({ req, res }, context, config, sql, logger)
            if (!token) {
                return redirectLogin(req, res)
            }
            ({ status, payload } = await checkToken(token, config.apiKey))
        }
        if (status === "ok") {
            if (payload.status === "expired") {
                return res.redirect("/user/change-password")
            }
            if (context) context.user = payload
            await rotateRefreshTokenIfNeeded({ req, res }, context, config, sql, logger)
            next()
        }
        else {
            return redirectLogin(req, res)
        }
    }
    catch (error) {
        return redirectLogin(req, res)
    }
}

const renewAccessToken = async ({ req, res }, context, config, sql, logger) => {
    const newToken = await refreshToken({ req, res }, context, config, sql, logger)
    
    if (!newToken) return null

    res.cookie("access", newToken, {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: config.jwtExpirationTimeMs,
    })
    return newToken
}

module.exports = {
    sessionCookieMiddleware
}