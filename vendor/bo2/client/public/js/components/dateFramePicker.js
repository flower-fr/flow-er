/**
 * DateFramePicker — composite date selector for "date" properties that carry
 * a dayOfWeekProperty in their viewModel config:
 *
 *   [ date input + datepicker ] [day|week|month|year frame links] [days multi-select]
 *
 * Config attributes (from the property definition):
 *   dayOfWeekProperty : property key the selected days are bound to in the payload
 *   defaultValue      : "today", "today+7", "today-3" or a fixed "YYYY-MM-DD"
 *   defaultFrame      : "day" | "week" | "month" | "year" (rendered with info class)
 */

import { h } from "../core/dom.js?v=104"

const FRAMES = [
    { key: "day", glyph: "fa-calendar-day" },
    { key: "week", glyph: "fa-calendar-week" },
    { key: "month", glyph: "fa-calendar-alt" },
    { key: "year", glyph: "fa-calendar" },
]
const WEEKDAYS = ["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"]

function parseDefaultValue(val) {
    if (!val) return null // no default -> empty datepicker, placeholder inside
    if (val === "today") return new Date()
    const m = String(val).match(/^today([+-]\d+)?$/)
    if (m) {
        const d = new Date()
        if (m[1]) d.setDate(d.getDate() + Number(m[1]))
        return d
    }
    const d = new Date(val)
    return isNaN(d.getTime()) ? null : d
}

function fmtDate(d) {
    const dd = String(d.getDate()).padStart(2, "0")
    const mm = String(d.getMonth() + 1).padStart(2, "0")
    return `${dd}/${mm}/${d.getFullYear()}`
}

/**
 * Creates the date+frame picker widget.
 * @param {string} id - Element id
 * @param {Object} def - Property definition (date type with dayOfWeekProperty etc.)
 * @param {*} value - Current value
 * @returns {HTMLElement} Widget host; exposes host._dateFrame = { date, frame, days }
 */
export function createDateFramePicker(host, def, value) {
    const defaultDate = parseDefaultValue(def.defaultValue)
    let currentDate = value ? parseDefaultValue(value) : defaultDate
    let currentFrame = def.defaultFrame || "day"
    host.classList.add("bo-date-frame")

    // --- Date input + datepicker ---
    const dateHost = h("div", { class: "bo-dfp-date" })
    host.appendChild(dateHost)

    // --- Frame links ---
    const frameBar = h("div", { class: "bo-dfp-frames" })
    for (const f of FRAMES) {
        const isDefault = f.key === currentFrame
        const link = h("a", {
            href: "#",
            class: `bo-link-primary bo-dfp-frame ${isDefault ? "bo-frame-info" : ""}`,
            "data-frame": f.key,
            title: f.key,
            html: `<i class="fas ${f.glyph}"></i>`,
            onClick: (e) => {
                e.preventDefault()
                currentFrame = f.key
                frameBar.querySelectorAll(".bo-dfp-frame").forEach((el) => {
                    el.classList.toggle("bo-frame-info", el.getAttribute("data-frame") === currentFrame)
                })
                sync()
                // Notify the panel (marks the refresh button as dirty)
                host.dispatchEvent(new Event("change", { bubbles: true }))
            },
        })
        frameBar.appendChild(link)
    }
    host.appendChild(frameBar)

    // --- Days multi-select ---
    const daysHost = h("div", { class: "bo-dfp-days" })
    host.appendChild(daysHost)

    let datepicker = null
    let multi = null

    function sync() {
        host._dateFrame = {
            date: datepicker ? datepicker.value : fmtDate(currentDate),
            frame: currentFrame,
            days: multi ? multi.value : [],
            dayOfWeekProperty: def.dayOfWeekProperty || null,
        }
    }

    // Initialize after mount (needs flDatepicker / flMultiSelect)
    function init() {
        if (window.flDatepicker) {
            datepicker = window.flDatepicker(dateHost, { value: currentDate ? fmtDate(currentDate) : "" })
            // Re-sync the composite value when the date changes (pick or manual entry)
            const dpInput = dateHost.querySelector("input")
            if (dpInput) {
                dpInput.addEventListener("input", sync)
                dpInput.addEventListener("blur", sync)
                new MutationObserver(sync).observe(dpInput, { attributes: true, attributeFilter: ["value"], childList: true, subtree: true })
            }
        }
        if (window.flMultiSelect) {
            multi = window.flMultiSelect(daysHost, {
                items: WEEKDAYS,
                selected: [],
                placeholder: def.daysLabel || def.dayOfWeekProperty || "Jours",
            })
            // Weekday selection changes the composite value and marks refresh dirty
            daysHost.addEventListener("change", () => {
                sync()
                host.dispatchEvent(new Event("change", { bubbles: true }))
            })
        }
        sync()
    }
    init()

    // Set the date programmatically (ex. calendar navigation syncs the search date)
    host._dateFrameSetDate = function (d) {
        currentDate = (d instanceof Date) ? new Date(d.getTime()) : parseDefaultValue(d)
        if (datepicker) datepicker.value = currentDate ? fmtDate(currentDate) : ""
        sync()
        host.dispatchEvent(new Event("change", { bubbles: true }))
    }

    // Reset to the config defaults (defaultValue / defaultFrame, no weekday) — used by the panel "clear" button
    host._dateFrameReset = function () {
        currentDate = defaultDate
        currentFrame = def.defaultFrame || "day"
        frameBar.querySelectorAll(".bo-dfp-frame").forEach((el) => {
            el.classList.toggle("bo-frame-info", el.getAttribute("data-frame") === currentFrame)
        })
        if (datepicker) datepicker.value = currentDate ? fmtDate(currentDate) : ""
        daysHost.querySelectorAll("input[type=checkbox]").forEach((cb) => {
            if (cb.checked) {
                cb.checked = false
                cb.dispatchEvent(new Event("change", { bubbles: true }))
            }
        })
        sync()
        host.dispatchEvent(new Event("change", { bubbles: true }))
    }
    return host
}
