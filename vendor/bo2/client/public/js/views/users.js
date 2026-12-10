/**
 * Users view — CRUD with FL-UI styles.
 */

import { h, escapeHtml, formatDate } from "../core/dom.js?v=105"
import { layout } from "../components/layout.js?v=105"
import { createDataTable } from "../components/dataTable.js?v=105"
import { openModal, confirmDialog } from "../components/modal.js?v=105"
import { createForm } from "../components/form.js?v=105"
import { toast } from "../components/toast.js?v=105"
import { mockApi } from "../services/mockData.js?v=105"

const ROLE_OPTIONS = [
    { value: "Administrator", label: "Administrator" },
    { value: "Editor", label: "Editor" },
    { value: "Viewer", label: "Viewer" },
]
const STATUS_OPTIONS = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
]

const statusBadge = (s) =>
    s === "active"
        ? "<span class=\"badge badge-success\">Active</span>"
        : "<span class=\"badge badge-danger\">Inactive</span>"

export async function usersView() {
    const users = await mockApi.getUsers()

    function openUserModal(user = null) {
        const isEdit = !!user
        const form = createForm({
            fields: [
                { name: "name", label: "Full name", type: "text", required: true, placeholder: "e.g. Marie Dupont" },
                { name: "email", label: "Email", type: "email", required: true, placeholder: "marie@demo.fr" },
                { name: "role", label: "Role", type: "select", required: true, options: ROLE_OPTIONS },
                { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS },
            ],
            initialValues: user || {},
            submitLabel: isEdit ? "Update" : "Create",
            onSubmit: async (values) => {
                try {
                    if (isEdit) { await mockApi.updateUser(user.id, values); toast("User updated.", "success") }
                    else { await mockApi.createUser(values); toast("User created.", "success") }
                    modal.close()
                    window.location.reload()
                } catch (err) { toast(err.message, "error") }
            },
        })
        const modal = openModal({
            title: isEdit ? "Edit user" : "New user",
            body: form,
        })
    }

    const table = createDataTable({
        columns: [
            { key: "id", label: "ID", sortable: true },
            { key: "name", label: "Name", sortable: true },
            { key: "email", label: "Email", sortable: true },
            { key: "role", label: "Role", sortable: true },
            { key: "status", label: "Status", render: (row) => statusBadge(row.status) },
            { key: "createdAt", label: "Created", render: (row) => escapeHtml(formatDate(row.createdAt)) },
        ],
        data: users,
        pageSize: 5,
        searchPlaceholder: "Search a user...",
        actions: [
            { icon: "✏️", label: "Edit", onClick: (row) => openUserModal(row) },
            {
                icon: "🗑️", label: "Delete",
                onClick: async (row) => {
                    const ok = await confirmDialog(`Permanently delete <strong>${escapeHtml(row.name)}</strong>?`)
                    if (ok) {
                        try { await mockApi.deleteUser(row.id); toast("User deleted.", "success"); window.location.reload() }
                        catch (err) { toast(err.message, "error") }
                    }
                },
            },
        ],
    })

    const content = h("div", {}, [
        h("div", { class: "bo-card" }, [
            h("div", { class: "bo-card-header" }, [
                h("span", { class: "bo-card-title", textContent: "User management" }),
                h("button", { class: "btn btn-primary btn-sm", onClick: () => openUserModal() }, ["+ New user"]),
            ]),
            h("div", { class: "bo-card-body" }, [table.el]),
        ]),
    ])

    return layout("Users", content)
}
