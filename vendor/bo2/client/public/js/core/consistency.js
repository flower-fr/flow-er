/**
 * consistency — planning conflict detection for list views with
 * params.consistency in their list config (port of bo V1 consistencyEngine).
 *
 * params.consistency.rules.conflictResources defines, per resource type:
 *   fields    -> row fields identifying the resource (ex. ["teacher_id"])
 *   highlight -> list columns to mark in red on conflicting rows (ex. ["teacher_name"])
 *
 * Rows sharing a resource key are compared as time intervals
 * (start_date + start_time + duration); overlapping pairs are conflicts.
 */

function toInterval(row, overlay = {}) {
    // rules.overlay.time (ex. "time_slot" datetime) takes precedence over start_date+start_time
    const timeField = overlay.time
    const start = timeField && row[timeField]
        ? new Date(String(row[timeField]).replace(" ", "T"))
        : new Date(`${row.start_date}T${row.start_time}`)
    const durField = overlay.duration || "duration"
    const end = new Date(start.getTime() + Number(row[durField]) * 60000)
    return { id: row.id, start, end }
}

function detectResourceConflicts(rows, fields, overlay) {
    const conflicts = []
    const grouped = new Map()

    // Group rows by resource key and convert them to intervals
    for (const row of rows) {
        if (fields.some((f) => row[f] == null || row[f] === "" || row[f] === 0)) continue
        const resourceKey = fields.map((f) => row[f]).join("_")
        if (!grouped.has(resourceKey)) grouped.set(resourceKey, [])
        grouped.get(resourceKey).push(toInterval(row, overlay))
    }

    // For each resource group, check overlaps (intervals sorted by start)
    for (const [, intervals] of grouped) {
        intervals.sort((a, b) => a.start - b.start)
        for (let i = 0; i < intervals.length; i++) {
            for (let j = i + 1; j < intervals.length; j++) {
                if (intervals[j].start >= intervals[i].end) break
                conflicts.push({ idA: intervals[i].id, idB: intervals[j].id })
            }
        }
    }
    return conflicts
}

function addConflict(issuesById, id, resourceType, conflictingId) {
    if (!issuesById.has(id)) issuesById.set(id, {})
    const issues = issuesById.get(id)
    if (!issues[resourceType]) issues[resourceType] = []
    issues[resourceType].push(conflictingId)
}

/**
 * Computes conflict issues over the given rows.
 * @param {Object} params
 * @param {Array<Object>} params.rows - Rows (need start_date, start_time, duration + resource fields)
 * @param {Object} params.rules - Consistency rules (rules.conflictResources)
 * @returns {Map<number, Object>} row id -> { [resourceType]: conflictingIds[] }
 */
export function computeConsistencyIssues({ rows, rules }) {
    const issuesById = new Map()
    for (const [resourceType, resource] of Object.entries((rules && rules.conflictResources) || {})) {
        const conflicts = detectResourceConflicts(rows, resource.fields || [], (rules && rules.overlay) || {})
        for (const { idA, idB } of conflicts) {
            addConflict(issuesById, idA, resourceType, idB)
            addConflict(issuesById, idB, resourceType, idA)
        }
    }
    return issuesById
}

/**
 * Whether a cell of the given row/column must be highlighted as a conflict.
 * @param {Map} issuesById - Result of computeConsistencyIssues
 * @param {*} rowId - Row id
 * @param {Object} consistency - params.consistency config
 * @param {string} key - Column key
 * @returns {boolean}
 */
export function isConflictCell(issuesById, rowId, consistency, key) {
    const issues = issuesById.get(rowId)
    if (!issues) return false
    const conflictResources = (consistency && consistency.rules && consistency.rules.conflictResources) || {}
    return Object.keys(issues).some((type) => (conflictResources[type] || {}).highlight && conflictResources[type].highlight.includes(key))
}
