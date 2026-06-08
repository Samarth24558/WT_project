# ⚡ TechStore — React + MongoDB

A full-stack e-commerce app with a **React** frontend and **Express + MongoDB** backend.

---

## 🗂 Project Structure

```
techstore-react/
├── backend/          ← Express.js + Mongoose API
│   ├── config/       ← MongoDB connection
│   ├── middleware/   ← JWT auth middleware
│   ├── models/       ← Mongoose models (User, Product, Order, Cart, etc.)
│   ├── routes/       ← API routes
│   ├── scripts/      ← Seed script
│   └── server.js     ← Entry point
└── frontend/         ← React app (CRA)
    └── src/
        ├── context/  ← AuthContext, CartContext
        ├── pages/    ← All pages (Home, Shop, Cart, Checkout, Orders, Admin...)
        ├── components/
        └── utils/    ← Axios instance
```

---

## 🚀 Setup & Run

### Prerequisites
- Node.js 18+
- MongoDB running locally (`mongodb://localhost:27017`) **OR** a MongoDB Atlas URI

---

### 1. Install dependencies

```bash
# Install backend
cd backend
npm install

# Install frontend
cd ../frontend
npm install
```

---

### 2. Configure environment

Edit `backend/.env`:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/techstore   # ← change to Atlas URI if needed
JWT_SECRET=your_super_secret_key_here_32chars
ADMIN_EMAIL=admin@techstore.com
ADMIN_PASSWORD=Admin@123456
```

---

### 3. Seed the database

```bash
cd backend
npm run seed
```

This creates:
- ✅ Admin user
- ✅ 8 categories (Laptops, Smartphones, Headphones, etc.)
- ✅ 12 sample products
- ✅ 3 demo coupons (SAVE10, FLAT20, WELCOME15)

---

### 4. Start the servers

**Terminal 1 – Backend:**
```bash
cd backend
npm run dev      # runs on http://localhost:5000
```

**Terminal 2 – Frontend:**
```bash
cd frontend
npm start        # runs on http://localhost:3000
```

---

## 🔑 Demo Credentials

| Role    | Email                   | Password      |
|---------|-------------------------|---------------|
| Admin   | admin@techstore.com     | Admin@123456  |

---

## 📱 Pages

| Page             | URL                    |
|------------------|------------------------|
| Home             | /                      |
| Shop             | /shop                  |
| Product Detail   | /product/:slug         |
| Cart             | /cart                  |
| Checkout         | /checkout              |
| My Orders        | /orders                |
| Order Detail     | /orders/:id            |
| Login            | /login                 |
| Register         | /register              |
| Admin Dashboard  | /admin                 |
| Admin Products   | /admin/products        |
| Admin Orders     | /admin/orders          |
| Admin Customers  | /admin/customers       |
| Admin Coupons    | /admin/coupons         |

---

## 🎟 Demo Coupons

| Code       | Discount                    |
|------------|-----------------------------|
| SAVE10     | 10% off all orders          |
| FLAT20     | $20 off orders over $100    |
| WELCOME15  | 15% off all orders          |

---

## 🛠 Tech Stack

| Layer     | Technology                              |
|-----------|-----------------------------------------|
| Frontend  | React 18, React Router 6, Axios         |
| Styling   | Plain CSS (no framework)                |
| Backend   | Express.js, Mongoose                    |
| Database  | MongoDB                                 |
| Auth      | JWT (jsonwebtoken) + bcryptjs           |
| Uploads   | Multer                                  |

---

## 🌐 API Endpoints

```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/me

GET    /api/products
GET    /api/products/featured
GET    /api/products/search?q=
GET    /api/products/categories
GET    /api/products/:slug

GET    /api/cart
POST   /api/cart/items
PUT    /api/cart/items/:id
DELETE /api/cart/items/:id
POST   /api/cart/merge

POST   /api/orders/checkout
GET    /api/orders
GET    /api/orders/:id
POST   /api/orders/validate-coupon

GET    /api/admin/dashboard
GET    /api/admin/products
POST   /api/admin/products
PUT    /api/admin/products/:id
GET    /api/admin/orders
PUT    /api/admin/orders/:id/status
GET    /api/admin/customers
GET    /api/admin/coupons
POST   /api/admin/coupons
```
