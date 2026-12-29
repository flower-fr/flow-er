/**
 * computeScope — computes the cartesian product of all iterator values from
 * the bo2 add/search panel, producing one entry per row to create.
 *
 * Ported from bo V1 (vendor/bo/client/utils/computeScope.js) and adapted to
 * the bo2 widget structure: values are read from the FL-UI widget hosts
 * (_flVector, _flMulti, _flAutocomplete, _dateFrame, native inputs) instead
 * of raw form elements.
 *
 * @param {string[]} keys - Iterator property keys (from addModel.iterators)
 * @param {Object} properties - Merged property definitions (addSearchFieldDefs)
 * @param {HTMLElement} panel - The add/search panel DOM element
 * @param {Object} calendars - Calendar templates map (from addModel.data.calendar,
 *   keyed by place id: { [placeId]: { calendar: { "*": {...}, "YYYY-MM": {...} } } })
 * @returns {Object[]} Array of row entries, each a map of propertyKey -> value.
 *   Date iterator values are ISO YYYY-MM-DD strings.
 */

import computeCalendar from "./computeCalendar.js?v=2"

// Converts "JJ/MM/AAAA" to "AAAA-MM-JJ", or null if the format is invalid
const toISODate = (raw) => {
    const m = String(raw ?? "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
    if (!m) return null
    return `${m[3]}-${m[2]}-${m[1]}`
}

/**
 * Reads the selected values of an iterator field from its bo2 widget host.
 * @param {HTMLElement} host - The field host element (#field-<key>)
 * @param {Object} def - Property definition
 * @returns {Array} Selected values (ids for vectors, numbers for selects)
 */
function readIteratorValues(host, def) {
    if (!host) return []

    // Multi-select vector (flMultiSelect with _flVectorIds label->id map)
    if (host._flVector) {
        const labels = host._flVector.value || []
        if (host._flVectorIds) {
            return labels.map((l) => {
                const id = host._flVectorIds[l]
                return id != null ? (isNaN(Number(id)) ? id : Number(id)) : (isNaN(Number(l)) ? l : Number(l))
            })
        }
        return labels.map((v) => (isNaN(Number(v)) ? v : Number(v)))
    }

    // Multi-select on static modalities (flMultiSelect with _flMulti)
    if (host._flMulti) {
        const labels = host._flMulti.value || []
        // Map labels back to modality keys when modalities are defined
        if (def.modalities) {
            return labels.map((label) => {
                const found = Object.keys(def.modalities).find((k) => def.modalities[k].label === label)
                const v = found != null ? found : label
                return isNaN(Number(v)) ? v : Number(v)
            })
        }
        return labels.map((v) => (isNaN(Number(v)) ? v : Number(v)))
    }

    // Single autocomplete
    if (host._flAutocomplete) {
        const v = host._flAutocomplete.value
        if (v == null || v === "") return []
        return [isNaN(Number(v)) ? v : Number(v)]
    }

    // Native select (single or multiple)
    if (host.tagName === "SELECT") {
        if (host.multiple) {
            return [...host.selectedOptions].map((o) => o.value.trim()).filter(Boolean)
                .map((v) => (isNaN(Number(v)) ? v : Number(v)))
        }
        const v = host.value
        if (!v) return []
        return [isNaN(Number(v)) ? v : Number(v)]
    }

    // Plain input: split "1,2" style values
    return String(host.value ?? "").split(",")
        .map((v) => v.trim())
        .filter(Boolean)
        .map((v) => (isNaN(Number(v)) ? v : Number(v)))
}

/**
 * Resolves the calendar template for a date iterator, based on the selected
 * place_id (campus). The calendars map is keyed by place id; when several
 * places are selected, the first one's calendar is used (V1 behavior: the
 * calendar was read once from data.calendar[1]).
 * @param {Object} calendars - { [placeId]: { calendar: {...} } }
 * @param {Object} scopeValues - Already-collected iterator values (to find place_id)
 * @returns {Object|null} Calendar template map
 */
function resolveCalendar(calendars, placeIds) {
    if (!calendars) return null
    // Try each selected place id in order; fall back to the first available
    for (const pid of placeIds || []) {
        const entry = calendars[pid] || calendars[String(pid)]
        if (entry && entry.calendar) return entry.calendar
    }
    // Fallback: first entry in the map
    const first = Object.values(calendars)[0]
    return first && first.calendar ? first.calendar : null
}

export default function computeScope(keys, properties, panel, calendars) {
    if (!keys || !keys.length) return []

    const field = (name) => panel.querySelector(`#field-${name}`)

    // Collect place_ids first (needed to resolve the right calendar template)
    const placeIds = []
    for (const key of keys) {
        if (key === "place_id" || properties[key]?.entity === "place") {
            const host = field(key)
            placeIds.push(...readIteratorValues(host, properties[key] || {}))
        }
    }
    const calendarTemplate = resolveCalendar(calendars, placeIds)

    // 1. One vector of { key, value } entries per iterator
    const entries = keys
        .map((key) => {
            const def = properties[key] || {}

            if (def.type === "date") {
                const host = field(key)
                if (!host || !host._dateFrame) return null // no date+frame widget -> neutral
                const start = toISODate(host._dateFrame.date)
                if (!start) return null // empty date -> neutral iterator

                const frame = host._dateFrame.frame || def.defaultFrame || "day"
                // Weekdays: bo2 stores labels ["Lu","Ma",...] -> convert to 0-6 (0=Sunday)
                const dayLabels = host._dateFrame.days || []
                const WEEKDAY_LABELS = ["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"] // monday = 0
                const weekDays = dayLabels.map((label) => {
                    const idx = WEEKDAY_LABELS.indexOf(label)
                    return idx >= 0 ? (idx + 1) % 7 : -1 // convert monday=0 to JS getDay() (0=Sunday)
                }).filter((d) => d >= 0)

                const dates = computeCalendar(start, frame, calendarTemplate, weekDays)
                if (!dates.length) return null // no date generated -> neutral
                return dates.map((date) => ({ key, value: date }))
            }

            const values = readIteratorValues(field(key), def)
            if (!values.length) return null // empty -> neutral iterator
            return values.map((value) => ({ key, value }))
        })
        .filter(Boolean)

    // Date iterators first (ordering of result keys, matches V1)
    const ordered = [
        ...entries.filter((v) => properties[v[0].key]?.type === "date"),
        ...entries.filter((v) => properties[v[0].key]?.type !== "date"),
    ]

    // 2. Cartesian product
    return ordered.length
        ? ordered.reduce(
            (acc, vector) => acc.flatMap((combo) =>
                vector.map((item) => ({ ...combo, [item.key]: item.value }))
            ),
            [{}]
        )
        : []
}
