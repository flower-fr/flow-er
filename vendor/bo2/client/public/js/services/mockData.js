/**
 * Mock data service — simulates a backend for development.
 * In production, replace with real API calls.
 */

const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms))

// --- Mock data ---
let users = [
    { id: 1, name: "Admin", email: "admin@demo.fr", role: "Administrator", status: "active", createdAt: "2024-01-15T10:00:00Z" },
    { id: 2, name: "Marie Dupont", email: "marie@demo.fr", role: "Editor", status: "active", createdAt: "2024-03-22T14:30:00Z" },
    { id: 3, name: "Jean Martin", email: "jean@demo.fr", role: "Viewer", status: "inactive", createdAt: "2024-06-10T09:15:00Z" },
    { id: 4, name: "Sophie Bernard", email: "sophie@demo.fr", role: "Editor", status: "active", createdAt: "2024-08-05T16:45:00Z" },
    { id: 5, name: "Lucas Petit", email: "lucas@demo.fr", role: "Viewer", status: "active", createdAt: "2024-10-18T11:20:00Z" },
]

let products = [
    { id: 1, name: "Mechanical keyboard", price: 129.99, stock: 45, category: "Peripherals", status: "active" },
    { id: 2, name: "Wireless mouse", price: 49.99, stock: 120, category: "Peripherals", status: "active" },
    { id: 3, name: "27\" 4K monitor", price: 349.99, stock: 8, category: "Monitors", status: "active" },
    { id: 4, name: "Audio headset", price: 199.99, stock: 0, category: "Audio", status: "inactive" },
    { id: 5, name: "HD webcam", price: 79.99, stock: 67, category: "Video", status: "active" },
    { id: 6, name: "USB-C hub", price: 39.99, stock: 200, category: "Accessories", status: "active" },
    { id: 7, name: "XL mouse pad", price: 24.99, stock: 150, category: "Accessories", status: "active" },
    { id: 8, name: "LED desk lamp", price: 59.99, stock: 33, category: "Office", status: "active" },
]

let orders = [
    { id: "CMD-001", customer: "Marie Dupont", total: 179.98, status: "Delivered", date: "2025-01-10T09:30:00Z", items: 2 },
    { id: "CMD-002", customer: "Jean Martin", total: 349.99, status: "In progress", date: "2025-01-12T14:15:00Z", items: 1 },
    { id: "CMD-003", customer: "Sophie Bernard", total: 129.99, status: "Preparing", date: "2025-01-13T11:00:00Z", items: 1 },
    { id: "CMD-004", customer: "Lucas Petit", total: 459.97, status: "Cancelled", date: "2025-01-14T16:45:00Z", items: 3 },
    { id: "CMD-005", customer: "Marie Dupont", total: 79.99, status: "Delivered", date: "2025-01-15T10:20:00Z", items: 1 },
]

const stats = {
    revenue: 12540.50,
    revenueChange: 12.5,
    orders: 148,
    ordersChange: 8.2,
    users: 1250,
    usersChange: -2.4,
    products: 86,
    productsChange: 4.1,
    chartData: [
        { label: "Jan", value: 4200 },
        { label: "Feb", value: 5100 },
        { label: "Mar", value: 4800 },
        { label: "Apr", value: 6300 },
        { label: "May", value: 7200 },
        { label: "Jun", value: 5800 },
        { label: "Jul", value: 8100 },
        { label: "Aug", value: 9400 },
        { label: "Sep", value: 7600 },
        { label: "Oct", value: 8900 },
        { label: "Nov", value: 10200 },
        { label: "Dec", value: 12540 },
    ],
}

// --- Mock API ---
export const mockApi = {
    async login(email, password) {
        await delay(500)
        if (email === "admin@demo.fr" && password === "admin123") {
            return {
                token: "mock-jwt-token-" + Date.now(),
                user: { id: 1, name: "Admin", email: "admin@demo.fr", role: "Administrator" },
            }
        }
        throw new Error("Invalid credentials")
    },

    async getStats() {
        await delay()
        return stats
    },

    async getUsers() {
        await delay()
        return [...users]
    },

    async createUser(data) {
        await delay()
        const user = { id: Math.max(...users.map(u => u.id)) + 1, ...data, createdAt: new Date().toISOString() }
        users.push(user)
        return user
    },

    async updateUser(id, data) {
        await delay()
        const idx = users.findIndex(u => u.id === Number(id))
        if (idx === -1) throw new Error("User not found")
        users[idx] = { ...users[idx], ...data }
        return users[idx]
    },

    async deleteUser(id) {
        await delay()
        users = users.filter(u => u.id !== Number(id))
        return { success: true }
    },

    async getProducts() {
        await delay()
        return [...products]
    },

    async createProduct(data) {
        await delay()
        const product = { id: Math.max(...products.map(p => p.id)) + 1, ...data }
        products.push(product)
        return product
    },

    async updateProduct(id, data) {
        await delay()
        const idx = products.findIndex(p => p.id === Number(id))
        if (idx === -1) throw new Error("Product not found")
        products[idx] = { ...products[idx], ...data }
        return products[idx]
    },

    async deleteProduct(id) {
        await delay()
        products = products.filter(p => p.id !== Number(id))
        return { success: true }
    },

    async getOrders() {
        await delay()
        return [...orders]
    },
}
