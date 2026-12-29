/**
 * computeCalendar — generates the list of ISO dates (YYYY-MM-DD) matching a
 * date+frame selection, driven by the place calendar template.
 *
 * Ported from bo V1 (vendor/bo/client/utils/computeCalendar.js) with fixes:
 * - openWeekDays defaults to all 7 days when not declared (V1 crashed here)
 * - Works without a calendar template (place.calendar NULL in DB): falls back
 *   to a full-year template with all days open and no offDays, so mass-add
 *   remains functional even without calendar configuration.
 *
 * @param {string} date - Reference date, ISO YYYY-MM-DD or DD/MM/YYYY
 * @param {string} frame - "day" | "week" | "month" | "year"
 * @param {Object|null} specifier - Calendar template map keyed by "YYYY-MM" or "*"
 *   (from place.calendar JSON column). Each template: { start: "MM-DD",
 *   end: "MM-DD", offDays: ["MM-DD"], openWeekDays: [0-6] }
 * @param {Array<number>} weekDays - Selected weekdays (0=Sunday..6=Saturday).
 *   Empty array means "all open days".
 * @returns {string[]} ISO dates within the frame, filtered by weekDays and
 *   excluding the template's offDays.
 */

// "JJ/MM/AAAA" -> "AAAA-MM-JJ", or null if invalid
const toISODate = (raw) => {
    const m = String(raw ?? "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
    if (!m) return null
    return `${m[3]}-${m[2]}-${m[1]}`
}

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

// Monday-first start/end of week
function startOfWeek(d) {
    const dow = (d.getDay() + 6) % 7 // monday = 0
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow)
}
function endOfWeek(d) {
    const s = startOfWeek(d)
    return new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6)
}

// Fallback template when place.calendar is NULL or has no "*" key
const FALLBACK_TEMPLATE = {
    start: "01-01",
    end: "12-31",
    offDays: [],
    openWeekDays: [0, 1, 2, 3, 4, 5, 6],
}

export default function computeCalendar(date, frame, specifier, weekDays) {
    const isoDate = toISODate(date) || date
    if (!isoDate) return []

    const refYear = parseInt(isoDate.substr(0, 4), 10)
    const refMonth = parseInt(isoDate.substr(5, 2), 10)

    // --- Select the applicable template ---
    let defaultTemplate = null
    let yearTemplate = null
    let academicStartYear = refYear   // year in which the academic year starts
    let academicEndYear = refYear     // year in which the academic year ends

    if (specifier && typeof specifier === "object") {
        for (const [key, tmpl] of Object.entries(specifier)) {
            if (key === "*") {
                defaultTemplate = tmpl
            } else {
                // Key format: "YYYY-MM" (academic year starting at that month)
                const tYear = parseInt(key.substr(0, 4), 10)
                const tMonth = parseInt(key.substr(5, 2), 10)
                // Determine which academic year the reference date belongs to
                if (refMonth < tMonth) {
                    academicEndYear = refYear
                    academicStartYear = refYear - 1
                } else {
                    academicStartYear = refYear
                    academicEndYear = refYear + 1
                }
                if (academicStartYear === tYear) yearTemplate = tmpl
            }
        }
    }

    // Fall back to the default template when no calendar is configured
    if (!defaultTemplate) defaultTemplate = FALLBACK_TEMPLATE

    // When no year-specific template matched and no calendar was configured,
    // use calendar year boundaries (Jan-Dec of the reference year)
    if (!specifier || !Object.keys(specifier).some((k) => k !== "*")) {
        academicStartYear = refYear
        academicEndYear = refYear
    }

    // Merge year-specific template into the default one
    const merged = { ...defaultTemplate }
    if (yearTemplate) {
        merged.start = yearTemplate.start
        merged.end = yearTemplate.end
        merged.offDays = [...new Set([...(defaultTemplate.offDays || []), ...(yearTemplate.offDays || [])])]
    }

    const openWeekDays = merged.openWeekDays || [0, 1, 2, 3, 4, 5, 6]
    const offDays = merged.offDays || []

    // --- Compute [startDate, endDate] from the frame ---
    let startDate, endDate
    const ref = new Date(`${isoDate}T00:00:00`)
    if (frame === "week") {
        startDate = startOfWeek(ref)
        endDate = endOfWeek(ref)
    } else if (frame === "month") {
        startDate = new Date(ref.getFullYear(), ref.getMonth(), 1)
        endDate = new Date(ref.getFullYear(), ref.getMonth() + 1, 0)
    } else if (frame === "year") {
        startDate = new Date(`${academicStartYear}-${merged.start}T00:00:00`)
        endDate = new Date(`${academicEndYear}-${merged.end}T00:00:00`)
    } else {
        startDate = endDate = ref
    }

    // --- Enumerate matching days ---
    const result = []
    const days = weekDays || []
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        const weekDay = d.getDay()
        if (!openWeekDays.includes(weekDay)) continue
        if (days.length > 0 && !days.includes(weekDay)) continue
        const formatted = isoOf(d)
        if (offDays.includes(formatted.substr(5, 5))) continue
        result.push(formatted)
    }
    return result
}
