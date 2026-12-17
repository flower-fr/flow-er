/**
 * exportXlsx — builds and downloads an XLSX file entirely in the browser from an
 * export config (bo/export/:entity) and the rows to export.
 * Port of bo V1 client/utils/exportXlsx.js (ExcelJS loaded lazily from /js).
 */

import { linkedNames } from "./propertyRenderer.js?v=115"

const HEADER_FILL_COLOR = "387D3D"
const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/**
 * @param {string} fileName - Name of the downloaded file
 * @param {Object} config - Export config (properties: { key: { label|header, property?, value? } })
 * @param {Array<Object>} rows - Rows to export
 */
export async function exportXlsx(fileName, config, rows) {
    const { default: ExcelJS } = await import("/js/exceljs.esm.js")
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet("export")

    const propertyEntries = Object.entries(config.properties || {})
    worksheet.columns = propertyEntries.map(([key, def]) => ({
        header: def.header || def.label || key,
        key,
        width: 20,
        // link columns: several values in one cell with a line break
        style: (def.linkEntity && def.rows) ? { alignment: { wrapText: true, vertical: "top" } } : undefined,
    }))

    for (const row of rows) {
        const values = {}
        for (const [key, def] of propertyEntries) {
            if (def.linkEntity && def.rows) {
                // same resolution as bo2/list: linked names, [ ] stripped, joined by \n
                values[key] = linkedNames(def, row)
                    .map((n) => String(n).replace(/^\[/, "").replace(/\]$/, ""))
                    .filter(Boolean)
                    .join("\n")
            } else {
                values[key] = Object.hasOwn(def, "value") ? def.value : row[def.property || key]
            }
        }
        worksheet.addRow(values)
    }

    worksheet.getRow(1).eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL_COLOR } }
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], { type: XLSX_MIME_TYPE })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
}

/**
 * Parses an XLSX file into an array of row objects keyed by the header labels
 * of the first worksheet row.
 * @param {File} file
 * @returns {Promise<Array<Object>>}
 */
export async function importXlsx(file) {
    const { default: ExcelJS } = await import("/js/exceljs.esm.js")
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.arrayBuffer())
    const worksheet = workbook.worksheets[0]
    if (!worksheet) return []
    const headers = []
    worksheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => { headers[col] = String(cell.value ?? "") })
    const rows = []
    worksheet.eachRow((row, rowNum) => {
        if (rowNum === 1) return
        const obj = {}
        row.eachCell({ includeEmpty: true }, (cell, col) => { obj[headers[col]] = cell.value })
        rows.push(obj)
    })
    return rows
}
