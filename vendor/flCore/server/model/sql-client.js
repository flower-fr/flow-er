const mysql2 = require("mysql2/promise")
const util = require("util")

const { selectVectors } = require("./sql-client/selectVectors")
const { sqlDelete } = require("./sql-client/sqlDelete")
const { sqlInsert } = require("./sql-client/sqlInsert")
const { sqlUpdate } = require("./sql-client/sqlUpdate")
const { sqlUpdateCase } = require("./sql-client/sqlUpdateCase")
const { sqlSelect } = require("./sql-client/sqlSelect")

const createSqlClient = async ({ config, logger, dbName }) => 
{
    const db = mysql2.createPool({
        connectionLimit: 100,
        /* Cycle de vie des connexions : évite de distribuer une connexion tuée par le serveur
           (wait_timeout) → "Can't add new command when connection is in close state". */
        maxIdle: 20,              /* connexions idle max conservées dans le pool */
        idleTimeout: 60000,       /* une connexion idle est fermée par le pool après 60 s */
        enableKeepAlive: true,    /* TCP keepalive : détecte les connexions mortes */
        keepAliveInitialDelay: 10000,
        waitForConnections: true,
        queueLimit: 0,
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        database : (dbName) ? dbName : config.database,
        dateStrings: true
    })
    /* Échec rapide sur les verrous : à faire UNE fois côté MySQL (s'applique aux nouvelles connexions) :
       SET GLOBAL innodb_lock_wait_timeout = 5;  (évite les attentes de 50 s → 502 côté proxy) */
    const closure = {
        db,
        connection: db
    } 
    return {
        dbName,
        getConnection: getConnection({ logger, closure }),
        beginTransaction: beginTransaction({ logger, closure }),
        execute: execute({ logger, closure }),
        commit: commit({ logger, closure }),
        rollback: rollback({ logger, closure }),
        releaseConnection: releaseConnection({ logger, closure })
    }
}

const beginTransaction = ({ logger, closure }) => async () => 
{
    closure.connection = await closure.db.getConnection()
    closure.connection.beginTransaction()
    logger && logger.debug("Transaction initiated")
}

const commit = ({ logger, closure }) => async () =>
{
    await closure.connection.commit()
    /* rend la connexion au pool : sinon chaque transaction fuit une connexion et le pool se vide */
    if (closure.connection !== closure.db) { closure.connection.release(); closure.connection = closure.db }
    logger && logger.debug("Transaction committed")
}

const getConnection = ({ logger, closure }) => async () => 
{
    closure.connection = await closure.connection.getConnection()
    logger && logger.debug("Connection to db obtained")
}
            
const execute = ({ logger, closure }) => async (options) =>
{
    const { context, type, entity } = options
    // if (!context) throw new Error("missing context")
    if (!type) throw new Error("missing type")
    if (!entity) throw new Error("missing entity")
    logger && logger.debug(`request ${ type } executed on entity ${ entity }`)
    try {
        return await sql(options, closure.connection, logger)
    }
    catch (err) {
        /* Connexion du pool morte (close state / connexion perdue) : on retombe sur le pool
           et on rejoue UNE fois. Uniquement hors transaction (closure.connection === pool). */
        if (closure.connection === closure.db && /close state|CONNECTION_LOST|ECONNRESET|PROTOCOL_CONNECTION_LOST/.test(err.message || "")) {
            logger && logger.warn("connexion pool morte, retry: " + err.message)
            return await sql(options, closure.db, logger)
        }
        throw err
    }
}

const releaseConnection = ({ logger, closure }) => async () => 
{
    await closure.connection.release()
    closure.connection = closure.db
    logger && logger.debug("Connection released")
}
    
const rollback = ({ logger, closure }) => async () =>
{
    await closure.connection.rollback()
    /* rend la connexion au pool même en cas d'erreur */
    if (closure.connection !== closure.db) { closure.connection.release(); closure.connection = closure.db }
    logger && logger.debug("Transaction rolled back")
}

const sql = async ({ model, type, entity, columns, where, tags, order, limit, vectors, args, ids, data, column, pairs, params, user, context, debug }, connection, logger) =>
{
    if (!model) model = context.config[`${ entity }/model`]

    if (type === "select") {
        
        return await sqlSelect({ entity, columns, where, tags, order, limit, user, context, debug }, model, connection, logger)

    } else if (type === "vectors") {
        
        return await selectVectors({ vectors, args, user, context, debug }, model, connection, logger)

    } else if (type === "insert") {

        return sqlInsert({ entity, data, params, user, context, debug }, model, connection, logger)

    } else if (type === "update") {

        return sqlUpdate({ entity, ids, data, user, context, debug }, model, connection, logger)

    } else if (type === "updateCase") {

        return sqlUpdateCase({ entity, column, pairs, user, context, debug }, model, connection, logger)

    } else if (type === "delete") {

        return sqlDelete({ entity, ids, user, context, debug }, model, connection, logger)
    }
}

module.exports = {
    createSqlClient
}