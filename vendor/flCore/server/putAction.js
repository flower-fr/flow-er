const { assert, throwBadRequestError } = require("../../../core/api-utils")
const util = require("util")

const { dataToStore } = require("./model/dataToStore")
const { entitiesToStore } = require("./model/entitiesToStore")
const { storeEntities } = require("./post/storeEntities")
const { auditCells } = require("./post/auditCells")
const { getAllowedProperties, filterRowsByAllowedProperties } = require("./aclHandler")

/**
 * PUT core/v1/:entity/:id — full-replacement (sync) update of a main row plus
 * add/remove synchronization of one or more link (association) tables.
 *
 * Body:
 * {
 *   "row":   { ...main entity fields... },                    // optional
 *   "links": {
 *     "<linkEntity>": { "fk": "period_id", "key": "group_id", "values": [38, 42] }
 *   }
 * }
 *
 * For each link table, the active rows whose fk = id are diffed against values:
 * missing links are inserted, extra links are soft-deleted (visibility='deleted').
 * All SQL goes through the core/model sql-client (select / insert / delete).
 */
const putAction = async ({ req }, context, { sql, logger }) => {
    const entity = assert.notEmpty(req.params, "entity")
    const id = assert.notEmpty(req.params, "id")

    try {
        await sql.beginTransaction()

        const body = req.body || {}
        const result = { links: {} }

        // 1) Main row update (same pipeline as POST, id forced from the URL)
        if (body.row && Object.keys(body.row).length > 0) {
            const model = context.config[`${entity}/model`]
            const allowedProperties = getAllowedProperties(entity, "post", context)
            const filtered = filterRowsByAllowedProperties([{ ...body.row, id }], allowedProperties)
            let { rowsToStore, rowsToReject } = dataToStore(model, filtered)
            if (rowsToReject.length > 0) {
                await sql.rollback()
                return JSON.stringify({ "status": "ko", "errors": rowsToReject })
            }
            rowsToStore = entitiesToStore(entity, model, rowsToStore)
            await storeEntities(context, entity, rowsToStore, model, sql)
            await auditCells(context, rowsToStore, sql)
        }

        // 2) Link tables synchronization (add + remove)
        for (const [linkEntity, spec] of Object.entries(body.links || {})) {
            const linkModel = context.config[`${linkEntity}/model`]
            if (!linkModel) throw throwBadRequestError(`unknown link entity ${linkEntity}`)
            const table = linkModel.entities[linkEntity].table
            const fk = assert.notEmpty(spec, "fk")
            const key = assert.notEmpty(spec, "key")
            const values = (spec.values || []).map((v) => String(v))

            // Current active links for this row (visibility filter applied by selectWhere)
            const existing = await sql.execute({
                context, type: "select", entity: linkEntity, columns: ["id", key], where: { [fk]: [String(id)] },
            })
            const existingRows = (existing && existing.rows) || existing || []
            const existingById = {}
            for (const r of existingRows) existingById[String(r.id)] = String(r[key])

            const toAdd = values.filter((v) => !Object.values(existingById).includes(v))
            const toRemove = Object.entries(existingById)
                .filter(([, v]) => !values.includes(v))
                .map(([rowId]) => rowId)

            for (const v of toAdd) {
                await sql.execute({ context, type: "insert", entity: linkEntity, data: { [fk]: id, [key]: v } })
            }
            if (toRemove.length > 0) {
                await sql.execute({ context, type: "delete", entity: linkEntity, ids: toRemove, user: context.user })
            }
            result.links[linkEntity] = { added: toAdd, removed: toRemove, table }
            logger && logger.debug(util.inspect({ linkEntity, added: toAdd, removed: toRemove }))
        }

        await sql.commit()
        return JSON.stringify({ "status": "ok", result })
    }
    catch (err) {
        logger && logger.debug(util.inspect(err))
        await sql.rollback()
        throw throwBadRequestError()
    }
}

module.exports = {
    putAction
}
