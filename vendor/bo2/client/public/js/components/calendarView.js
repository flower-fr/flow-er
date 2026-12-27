/**
 * calendarView — week/day calendar for list views flagged with params.calendarView
 * (ex. cours_period). Data-driven: slots are built from the rows array (not scraped
 * from the list DOM), so the calendar always matches the current query result.
 *
 * Row fields used: start_date (ISO), start_time (HH:MM[:SS]), duration (min),
 * place_name, program_name, module_name, type, teacher_name, group_name|group_id,
 * room_name|room, video_link. The slot line reads "campus - program - level - groups":
 * the linked groups' short name (cours_group.name via the group_id linkEntity rows,
 * ex. "SP1", "A", "S1") is appended when the name column is fetched by the viewModel,
 * with no complementary display otherwise (the group identifier or raw id would be
 * redundant with the program name). Slot click opens the card (same action as the
 * list magnifier).
 *
 * Styling lives in styles.css (.bo-cal*) and uses the FL-UI theme variables, so
 * light/dark follow the global [data-mode] automatically.
 */

import { h } from "../core/dom.js?v=110"
import { linkedNames } from "../core/propertyRenderer.js?v=115"

const H_START = 8 // first displayed hour
const H_END = 20 // last displayed hour (exclusive) — 8h–20h fit the viewport without vertical scroll
const CHROME_PX = 240 // navbar + page title + cal nav + day heads + paddings reserved above the grid
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]

const LEGENDE = { bachelor: "Bachelor", m1: "M1", m2: "M2", llm: "LLM", autre: "Autre" }

function isoOf(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function themeOf(programme, groupe) {
    // keyword searched anywhere in the text; accents/case/plural normalized
    const norm = `${programme || ""} ${groupe || ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    if (norm.includes("llm")) return "llm"
    // Mastère(s)/Master(e/s) N  ==  M N   (N = 1 or 2 only; ex. "Mastères 1" -> m1)
    const mast = norm.match(/mastere ?s? ?([12])/) || norm.match(/\bm([12])\b/)
    if (mast) return `m${mast[1]}`
    // B1/B2/B3 == Bachelor
    if (/\bb([123])\b/.test(norm) || norm.includes("bachelor")) return "bachelor"
    return "autre"
}

function fmtH(min) {
    return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`
}

/**
 * @param {Object} config
 * @param {Function} config.t - Translation function
 * @param {Function} [config.onOpenCard] - Called with the row when a slot is clicked
 * @param {Object} [config.properties] - List viewModel properties (linkEntity props resolved via linkedNames)
 * @param {Function} [config.onNavigate] - Called with the new reference Date on prev/next/today/date change
 * @returns {{ el: HTMLElement, navEl: HTMLElement, setRows: (rows: Array) => void }}
 */
export function createCalendarView({ t = (k, f) => f || k, onOpenCard = () => {}, properties = {}, onNavigate = null, calendarView: calParam = true } = {}) {
    // params.calendarView: boolean (legacy) or display params object, ex.
    // { colors: { property: "level", mapping: { 1: "#2f9e44", ... } } } }
    const calCfg = (calParam && typeof calParam === "object") ? calParam : {}
    const colorsCfg = calCfg.colors || null
    // Dynamic slot color from a mapping on a row property (ex. level); null -> legacy theme classes
    const colorOf = (row) => {
        if (!colorsCfg || !colorsCfg.property || !colorsCfg.mapping) return null
        return colorsCfg.mapping[String(row[colorsCfg.property])] || null
    }
    // Legend label for a mapping key: modality label of the color property when available
    const colorLabel = (key) => {
        const p = colorsCfg && colorsCfg.property ? properties[colorsCfg.property] : null
        const mod = p && p.modalities && p.modalities[String(key)]
        return (mod && mod.label) || String(key)
    }
    let rows = []
    let calDate = new Date()
    // day (true) vs week (false) view, persisted
    let vueJour = true
    try { vueJour = (localStorage.getItem("bo2CalVue") || "jour") !== "semaine" } catch { /* stockage indisponible */ }

    const el = h("div", { class: "bo-cal" })
    const titleEl = h("span", { class: "bo-cal-title" })
    const gridEl = h("div", { class: "bo-cal-grid" })
    const legendEl = h("div", { class: "bo-cal-legend" })

    // --- navigation bar ---
    const dateHost = h("div", { class: "bo-cal-date" })
    const btnJour = h("button", {
        type: "button", class: "btn btn-outline-primary btn-sm", textContent: t("day", "Jour"),
        onClick: () => setVueJour(true),
    })
    const btnSemaine = h("button", {
        type: "button", class: "btn btn-outline-primary btn-sm", textContent: t("week", "Semaine"),
        onClick: () => setVueJour(false),
    })
    const nav = h("div", { class: "bo-cal-nav" }, [
        h("div", { class: "bo-input-group", style: "margin:0;" }, [btnJour, btnSemaine]),
        h("button", {
            type: "button", class: "btn btn-outline-secondary btn-sm", title: t("previous", "Précédent"),
            html: "<i class=\"fas fa-chevron-left\"></i>",
            onClick: () => { calDate.setDate(calDate.getDate() - (vueJour ? 1 : 7)); render(); notifyNav() },
        }),
        h("button", {
            type: "button", class: "btn btn-outline-secondary btn-sm", textContent: t("today", "Aujourd'hui"),
            onClick: () => { calDate = new Date(); render(); notifyNav() },
        }),
        h("button", {
            type: "button", class: "btn btn-outline-secondary btn-sm", title: t("next", "Suivant"),
            html: "<i class=\"fas fa-chevron-right\"></i>",
            onClick: () => { calDate.setDate(calDate.getDate() + (vueJour ? 1 : 7)); render(); notifyNav() },
        }),
        dateHost,
        titleEl,
    ])

    el.appendChild(nav)
    el.appendChild(gridEl)
    el.appendChild(legendEl)

    function setVueJour(on) {
        vueJour = !!on
        try { localStorage.setItem("bo2CalVue", vueJour ? "jour" : "semaine") } catch { /* ignore */ }
        render()
    }

    // Notify the engine that the reference date changed (sync add-panel date + refresh list)
    function notifyNav() {
        if (onNavigate) onNavigate(new Date(calDate.getTime()))
    }

    // date picker (FL-UI) — JJ/MM/AAAA, synced with calDate
    let datepicker = null
    if (window.flDatepicker) {
        datepicker = window.flDatepicker(dateHost, { value: "" })
        dateHost._flDatepicker = datepicker
        const dpInput = dateHost.querySelector("input")
        if (dpInput) {
            const sync = () => {
                const v = datepicker.value // JJ/MM/AAAA
                const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                if (m) {
                    calDate = new Date(+m[3], +m[2] - 1, +m[1])
                    render()
                    notifyNav()
                }
            }
            dpInput.addEventListener("input", sync)
            dpInput.addEventListener("blur", sync)
            dpInput.addEventListener("change", sync)
        }
    }

    // Strip surrounding [ ] from a group name at display time
    const cleanGroup = (s) => String(s || "").replace(/^\[/, "").replace(/\]$/, "")

    // Rows of a linkEntity property config linked to the given row
    // (ex. the cours_group rows linked to a cours_period via cours_period_group)
    const linkedRowsOf = (def, row) => {
        if (!def || !def.linkEntity || !def.rows || !row || row.id == null) return []
        const rowsArr = Array.isArray(def.rows) ? def.rows : Object.values(def.rows)
        return rowsArr.filter((r) => Array.isArray(r.links) && r.links.some((l) => l.fk === row.id))
    }

    // Extract a slot from a row; null when the row has no date
    function slotOf(row) {
        const dateStr = String(row.start_date || "").slice(0, 10) || String(row.time_slot || "").slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null
        const tm = String(row.start_time || "00:00:00").match(/(\d{2}):(\d{2})/)
        // groups via linkEntity config (cours_period_group): short group names only
        // (cours_group.name, ex. "SP1", "A", "S1") when the name column is fetched by
        // the viewModel; no complementary display otherwise (the group identifier
        // or raw id would be redundant with the program name)
        const groupDef = properties.group_id
        const groups = linkedRowsOf(groupDef, row).map((r) => cleanGroup(r.name)).filter(Boolean).join(", ")
        // Slot line = campus - program_name - level - group names (tirets) ;
        // la matière (name) est affichée à part, en valeur
        const levelDef = properties.level || {}
        const levelLabel = (levelDef.modalities && levelDef.modalities[String(row.level)] && levelDef.modalities[String(row.level)].label)
            || (row.level != null && row.level !== "" ? String(row.level) : "")
        const label = [row.place_name, row.program_name, levelLabel, groups].filter(Boolean).join(" - ")
        return {
            row,
            dateStr,
            minutes: tm ? Number(tm[1]) * 60 + Number(tm[2]) : 0,
            duree: Number(row.duration) || 0,
            label,
            // slot color: dynamic mapping (ex. level) when configured, else theme from the program name
            color: colorOf(row),
            colorKey: (colorsCfg && colorsCfg.property != null) ? String(row[colorsCfg.property]) : null,
            theme: themeOf(row.program_name || ""),
            groups,
            room: linkedNames(properties.room_id, row).join(", ") || String(row.room_name || row.room || ""),
        }
    }

    function render() {
        // slots grouped by ISO date (computed first: the weekend columns depend on them)
        const parIso = {}
        let total = 0
        for (const row of rows) {
            const s = slotOf(row)
            if (!s) continue
            total++
            ;(parIso[s.dateStr] = parIso[s.dateStr] || []).push(s)
        }
        const hasSlot = (d) => (parIso[isoOf(d)] || []).length > 0

        // days displayed: the selected day, or its week (weekend columns hidden when empty)
        let days = []
        if (vueJour) {
            days.push(new Date(calDate.getFullYear(), calDate.getMonth(), calDate.getDate()))
        } else {
            const monday = new Date(calDate)
            const dow = (monday.getDay() + 6) % 7 // monday = 0
            monday.setDate(monday.getDate() - dow)
            for (let i = 0; i < 7; i++) {
                days.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
            }
            // V1 rule: no slot on Sunday -> hide Sunday; no slot on both Sat+Sun -> hide both;
            // Sunday with slots but no Saturday -> keep both
            if (!hasSlot(days[6])) {
                days = days.slice(0, 6)
                if (!hasSlot(days[5])) days = days.slice(0, 5)
            }
        }
        const todayIso = isoOf(new Date())

        // title
        if (vueJour) {
            titleEl.textContent = `${t("dayOf", "Journée du")} ${JOURS[(days[0].getDay() + 6) % 7].toLowerCase()} ${days[0].getDate()} ${MOIS[days[0].getMonth()]} ${days[0].getFullYear()}`
        } else {
            titleEl.textContent = `${t("weekOf", "Semaine du")} ${days[0].getDate()} ${MOIS[days[0].getMonth()]} ${days[0].getFullYear()}`
        }
        if (datepicker) datepicker.value = `${String(calDate.getDate()).padStart(2, "0")}/${String(calDate.getMonth() + 1).padStart(2, "0")}/${calDate.getFullYear()}`

        btnJour.className = `btn btn-sm ${vueJour ? "btn-primary active" : "btn-outline-primary"}`
        btnSemaine.className = `btn btn-sm ${!vueJour ? "btn-primary active" : "btn-outline-primary"}`

        // grid: hour gutter + one column per day
        gridEl.innerHTML = ""
        gridEl.style.gridTemplateColumns = `56px repeat(${days.length}, minmax(110px, 1fr))`

        const corner = h("div", { class: "bo-cal-corner" })
        gridEl.appendChild(corner)
        for (const d of days) {
            const dow = (d.getDay() + 6) % 7
            const head = h("div", {
                class: `bo-cal-head ${isoOf(d) === todayIso ? "today" : ""} ${dow >= 5 ? "we" : ""}`,
            }, [
                h("span", { textContent: JOURS[dow] }), // full day name
                h("small", { textContent: `${d.getDate()} ${MOIS[d.getMonth()].slice(0, 3)}.` }),
            ])
            gridEl.appendChild(head)
        }

        // px per minute: the whole 8h–20h range fits the viewport height (no vertical scroll)
        const pxPerMin = Math.min(1.2, Math.max(0.45, (window.innerHeight - CHROME_PX) / ((H_END - H_START) * 60)))
        const hourPx = 60 * pxPerMin
        gridEl.style.setProperty("--cal-hour-px", `${hourPx}px`)

        // hour gutter
        const gutter = h("div", { class: "bo-cal-gutter" })
        for (let hh = H_START; hh < H_END; hh++) {
            gutter.appendChild(h("div", { class: "bo-cal-hour", textContent: `${String(hh).padStart(2, "0")}:00`, style: `height:${hourPx}px;` }))
        }
        gridEl.appendChild(gutter)

        // day columns with slots
        const colHeight = (H_END - H_START) * 60 * pxPerMin
        for (const d of days) {
            const iso = isoOf(d)
            const dow = (d.getDay() + 6) % 7
            const col = h("div", { class: `bo-cal-col ${dow >= 5 ? "we" : ""} ${iso === todayIso ? "today" : ""}`, style: `height:${colHeight}px;` })
            const slots = (parIso[iso] || []).slice().sort((a, b) => a.minutes - b.minutes)
            // overlap lanes (greedy interval partitioning)
            const laneEnds = []
            for (const s of slots) {
                let lane = laneEnds.findIndex((end) => end <= s.minutes)
                if (lane === -1) { lane = laneEnds.length; laneEnds.push(0) }
                laneEnds[lane] = s.minutes + s.duree
                s.lane = lane
            }
            const nLanes = laneEnds.length
            for (const s of slots) {
                const slot = h("div", {
                    class: `bo-cal-slot${s.color ? "" : ` t-${s.theme}`}`,
                    style: `top:${(s.minutes - H_START * 60) * pxPerMin}px;height:${Math.max(s.duree * pxPerMin - 4, 14)}px;left:calc(${(s.lane / nLanes) * 100}% + 3px);width:calc(${100 / nLanes}% - 6px);` +
                        (s.color ? `--slot-accent:${s.color};background:color-mix(in srgb, ${s.color} 12%, var(--surface));border-color:color-mix(in srgb, ${s.color} 45%, var(--border));` : ""),
                    title: [s.label || s.groups, s.row.name || s.row.module_name, s.row.type, s.row.teacher_name, s.room].filter(Boolean).join(" · "),
                }, [
                    h("span", { class: "m", textContent: `${fmtH(s.minutes)}–${fmtH(s.minutes + s.duree)}` }),
                    // ordre : programme (gris .g) puis matière (gris intermédiaire .mo)
                    (s.label || s.groups) ? h("span", { class: "g", textContent: s.label || s.groups }) : null,
                    (s.row.name || s.row.module_name) ? h("span", { class: "mo", textContent: s.row.name || s.row.module_name }) : null,
                    s.row.type ? h("span", { class: "ty", textContent: s.row.type }) : null,
                    s.row.teacher_name ? h("span", { class: "fo", textContent: s.row.teacher_name }) : null,
                    s.room ? h("span", { class: "sa", textContent: s.room }) : null,
                ].filter(Boolean))
                if (s.row.video_link) {
                    slot.appendChild(h("a", {
                        class: "vi", href: s.row.video_link, target: "_blank", rel: "noopener",
                        textContent: `🔗 ${t("visio", "Visio")}`,
                        onClick: (e) => e.stopPropagation(),
                    }))
                }
                slot.addEventListener("click", () => onOpenCard(s.row))
                col.appendChild(slot)
            }
            gridEl.appendChild(col)
        }

        // legend of the colors/themes present in the current view
        const presents = {}
        for (const d of days) {
            for (const s of parIso[isoOf(d)] || []) presents[(colorsCfg && s.colorKey) || s.theme] = true
        }
        legendEl.innerHTML = ""
        if (total) {
            if (colorsCfg && colorsCfg.mapping) {
                // dynamic legend from the mapping (labels from the color property modalities)
                for (const [k, hex] of Object.entries(colorsCfg.mapping)) {
                    if (!presents[k]) continue
                    legendEl.appendChild(h("span", { class: "chip" }, [
                        h("span", { class: "sw", style: `background:${hex};` }),
                        document.createTextNode(colorLabel(k)),
                    ]))
                }
            } else {
                for (const [k, label] of Object.entries(LEGENDE)) {
                    if (!presents[k]) continue
                    legendEl.appendChild(h("span", { class: "chip" }, [
                        h("span", { class: `sw t-${k}` }),
                        document.createTextNode(label),
                    ]))
                }
            }
        } else {
            legendEl.appendChild(h("p", { class: "bo-cal-empty", textContent: vueJour ? t("noSlotToday", "Aucun créneau ce jour.") : t("noSlotWeek", "Aucun créneau cette semaine.") }))
        }
    }

    render()

    return {
        el,
        navEl: nav, // the engine moves the Liste/Calendrier switch here in calendar mode
        setRows(newRows) {
            rows = newRows || []
            render()
        },
        // Refresh the property definitions (ex. after a bo/list reload): event
        // labels resolve link names via linkedNames(properties.<key>, row).
        setProperties(newProperties) {
            properties = newProperties || {}
            render()
        },
        // Move the calendar to a reference date (string JJ/MM/AAAA or ISO, or Date)
        // without triggering onNavigate (used when the search date changes in the add panel)
        setDate(d) {
            if (!d) return
            if (d instanceof Date) calDate = new Date(d.getTime())
            else {
                const m = String(d).match(/^(\d{2})\/(\d{2})\/(\d{4})/)
                calDate = m ? new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`) : new Date(d)
            }
            if (isNaN(calDate.getTime())) return
            render()
        },
    }
}
