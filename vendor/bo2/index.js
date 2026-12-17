const express = require("express")
const { noCacheMiddleware, notFoundMiddleware, handleCorsMiddleware } = require("../../core/api-utils")
const { executeService } = require("../../core/api-utils")

const register = async ({ context, config, logger, app }) => {

    app.use(`${config.prefix}/*`, noCacheMiddleware)
    // Force no-store after noCacheMiddleware so the browser never caches bo2 assets (dev mode)
    app.use(`${config.prefix}/*`, (req, res, next) => {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        res.setHeader("Pragma", "no-cache")
        res.setHeader("Expires", "0")
        next()
    })
    app.use(`${config.prefix}/*`, handleCorsMiddleware)

    app.use(config.prefix, express.static("vendor/bo2/client/public/", {
        setHeaders: (res) => {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            res.setHeader("Pragma", "no-cache")
            res.setHeader("Expires", "0")
        },
    }))

    // const execute = executeService(context.clone(), config, logger)

    // fallback : send 404
    app.use(`${config.prefix}/`, notFoundMiddleware)
}

module.exports = {
    register
}
