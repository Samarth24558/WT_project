const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { parse } = require('csv-parse/sync');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const { authenticate, isAdmin } = require('../middleware/auth');

// ── slugify MUST be defined before any route uses it ─────────────────────────
function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// ── Auth middleware applies to ALL routes below ───────────────────────────────
router.use(authenticate, isAdmin);

// ── File upload (disk) ────────────────────────────────────────────────────────
const uploadDir = process.env.UPLOAD_PATH || './public/images/uploads';
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE) || 5242880 },
  fileFilter: (req, file, cb) => {
    const allowed = /\.(jpeg|jpg|png|webp|gif)$/i;
    cb(null, allowed.test(file.originalname));
  },
});

// ── CSV upload (memory) ───────────────────────────────────────────────────────
const csvUpload = multer({ storage: multer.memoryStorage() });

// ── DASHBOARD ────────────────────────────────────────────────────────────────
router.get('/dashboard', async (req, res) => {
  try {
    const [
      total_orders,
      pending_orders,
      processing_orders,
      total_products,
      total_customers,
    ] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ status: 'pending' }),
      Order.countDocuments({ status: 'processing' }),
      Product.countDocuments({ is_active: true }),
      User.countDocuments({ role: 'customer' }),
    ]);

    const revenueAgg = await Order.aggregate([
      { $match: { payment_status: 'paid' } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]);
    const total_revenue = revenueAgg[0]?.total || 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayRevenueAgg = await Order.aggregate([
      { $match: { payment_status: 'paid', createdAt: { $gte: today } } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]);
    const today_revenue = todayRevenueAgg[0]?.total || 0;

    const low_stock = await Product.countDocuments({
      is_active: true,
      $expr: { $lte: ['$stock', '$low_stock_threshold'] },
    });

    const new_customers_today = await User.countDocuments({
      role: 'customer',
      createdAt: { $gte: today },
    });

    const recent_orders = await Order.find()
      .populate('user_id', 'name email')
      .sort({ createdAt: -1 })
      .limit(5);

    const top_products = await Product.find({ is_active: true })
      .sort({ sold_count: -1 })
      .limit(5)
      .select('name sold_count stock price');

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const revenue_chart = await Order.aggregate([
      { $match: { payment_status: 'paid', createdAt: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          revenue: { $sum: '$total' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', revenue: 1, orders: 1, _id: 0 } },
    ]);

    res.json({
      success: true,
      data: {
        stats: { total_orders, pending_orders, processing_orders, total_revenue, today_revenue, total_products, low_stock, total_customers, new_customers_today },
        recent_orders,
        top_products,
        revenue_chart,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Dashboard error' });
  }
});

// ── CSV IMPORT ────────────────────────────────────────────────────────────────
router.post('/import-csv', csvUpload.single('csv'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No CSV file uploaded' });
  try {
    const records = parse(req.file.buffer.toString(), { columns: true, skip_empty_lines: true, trim: true });

    if (records.length === 0) {
      return res.status(400).json({ success: false, message: 'CSV file is empty or has no valid rows' });
    }

    const categories = await Category.find({});
    const catMap = {};
    categories.forEach(c => { catMap[c.name.toLowerCase()] = c._id; });

    // Pre-check duplicates within the CSV itself
    const csvNames = records.map(r => r.name && r.name.toLowerCase()).filter(Boolean);
    const csvSkus = records.map(r => r.sku).filter(Boolean);
    const dupNamesInCSV = csvNames.filter((n, i) => csvNames.indexOf(n) !== i);
    const dupSkusInCSV = csvSkus.filter((s, i) => csvSkus.indexOf(s) !== i);

    // Check duplicates already in DB
    const existingByName = await Product.find({ name: { $in: records.map(r => r.name).filter(Boolean) } }).select('name sku');
    const existingBySku = await Product.find({ sku: { $in: csvSkus } }).select('name sku');
    const existingNameSet = new Set(existingByName.map(p => p.name.toLowerCase()));
    const existingSkuSet = new Set(existingBySku.map(p => p.sku));

    const results = { success: 0, failed: 0, skipped: 0, errors: [] };

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const rowNum = i + 2; // +2 because row 1 is header

      try {
        // Validation
        if (!row.name || !row.name.trim()) throw new Error('Name is required');
        if (!row.price || isNaN(parseFloat(row.price))) throw new Error('Price is required and must be a number');
        if (parseFloat(row.price) < 0) throw new Error('Price cannot be negative');
        if (row.stock && isNaN(parseInt(row.stock))) throw new Error('Stock must be a whole number');

        // Duplicate: name already in DB
        if (existingNameSet.has(row.name.toLowerCase())) {
          results.skipped++;
          results.errors.push(`Row ${rowNum} — "${row.name}": Duplicate name already exists in database`);
          continue;
        }
        // Duplicate: SKU already in DB
        if (row.sku && existingSkuSet.has(row.sku)) {
          results.skipped++;
          results.errors.push(`Row ${rowNum} — "${row.name}": Duplicate SKU "${row.sku}" already exists in database`);
          continue;
        }
        // Duplicate: name within CSV
        if (dupNamesInCSV.includes(row.name.toLowerCase())) {
          results.skipped++;
          results.errors.push(`Row ${rowNum} — "${row.name}": Duplicate name found within this CSV file`);
          continue;
        }
        // Duplicate: SKU within CSV
        if (row.sku && dupSkusInCSV.includes(row.sku)) {
          results.skipped++;
          results.errors.push(`Row ${rowNum} — "${row.name}": Duplicate SKU "${row.sku}" found within this CSV file`);
          continue;
        }

        // Category warning
        const category_id = row.category ? (catMap[row.category.toLowerCase()] || null) : null;
        if (row.category && !category_id) {
          results.errors.push(`Row ${rowNum} — "${row.name}": Warning — category "${row.category}" not found, imported without category`);
        }

        const slug = slugify(row.name) + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        await Product.create({
          name: row.name,
          slug,
          description: row.description || '',
          short_description: row.short_description || '',
          price: parseFloat(row.price),
          compare_price: row.compare_price ? parseFloat(row.compare_price) : null,
          cost_price: row.cost_price ? parseFloat(row.cost_price) : null,
          sku: row.sku || null,
          stock: row.stock ? parseInt(row.stock) : 0,
          brand: row.brand || '',
          category_id,
          is_active: row.is_active !== 'false',
          is_featured: row.is_featured === 'true',
          tags: row.tags ? row.tags.split('|').map(t => t.trim()) : [],
          images: row.image_url ? [row.image_url] : [],
          specs: row.tax ? { tax: row.tax } : {},
        });

        // Add to sets so later rows in same CSV don't duplicate
        existingNameSet.add(row.name.toLowerCase());
        if (row.sku) existingSkuSet.add(row.sku);
        results.success++;

      } catch (err) {
        results.failed++;
        if (err.code === 11000) {
          const field = Object.keys(err.keyValue || {})[0] || 'field';
          const value = err.keyValue ? err.keyValue[field] : '';
          results.errors.push(`Row ${rowNum} — "${row.name || '?'}": Duplicate ${field} "${value}" already exists`);
        } else {
          results.errors.push(`Row ${rowNum} — "${row.name || '?'}": ${err.message}`);
        }
      }
    }

    const message = `Import complete: ${results.success} added, ${results.skipped} skipped (duplicates), ${results.failed} failed`;
    res.json({ success: true, message, data: results });
  } catch (err) {
    console.error('CSV Import error:', err);
    res.status(400).json({ success: false, message: 'Invalid CSV file: ' + err.message });
  }
});

// ── PRODUCTS ─────────────────────────────────────────────────────────────────
router.get('/products', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, category, status } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter = {};

    if (search) filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { sku: { $regex: search, $options: 'i' } },
    ];
    if (category) filter.category_id = category;
    if (status === 'active') filter.is_active = true;
    else if (status === 'inactive') filter.is_active = false;
    if (status === 'low_stock') filter.$expr = { $lte: ['$stock', '$low_stock_threshold'] };

    const total = await Product.countDocuments(filter);
    const products = await Product.find(filter)
      .populate('category_id', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .select('-reviews');

    res.json({ success: true, data: products, pagination: { page: parseInt(page), total } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch products' });
  }
});

router.post('/products', upload.array('images', 6), [
  body('name').trim().notEmpty(),
  body('price').isFloat({ min: 0 }),
  body('stock').isInt({ min: 0 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

  try {
    const uploadedImages = (req.files || []).map(f => `/images/uploads/${f.filename}`);
    const existingImages = req.body.images ? (Array.isArray(req.body.images) ? req.body.images : [req.body.images]) : [];
    const images = [...existingImages, ...uploadedImages];
    const slug = slugify(req.body.name) + '-' + Date.now().toString(36);

    const product = await Product.create({
      ...req.body,
      slug,
      images,
      price: parseFloat(req.body.price),
      compare_price: req.body.compare_price ? parseFloat(req.body.compare_price) : null,
      cost_price: req.body.cost_price ? parseFloat(req.body.cost_price) : null,
      stock: parseInt(req.body.stock),
      tags: req.body.tags ? (typeof req.body.tags === 'string' ? req.body.tags.split(',').map(t => t.trim()) : req.body.tags) : [],
      specs: req.body.specs ? (typeof req.body.specs === 'string' ? JSON.parse(req.body.specs) : req.body.specs) : {},
      is_active: req.body.is_active !== 'false',
      is_featured: req.body.is_featured === 'true' || req.body.is_featured === true,
    });

    res.status(201).json({ success: true, data: product });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to create product' });
  }
});

router.put('/products/:id', upload.array('images', 6), async (req, res) => {
  try {
    const uploadedImages = (req.files || []).map(f => `/images/uploads/${f.filename}`);
    const existingImages = req.body.images ? (Array.isArray(req.body.images) ? req.body.images : [req.body.images]) : [];
    const images = [...existingImages, ...uploadedImages];

    const updates = { ...req.body };
    if (images.length > 0) updates.images = images;
    if (req.body.price) updates.price = parseFloat(req.body.price);
    if (req.body.stock !== undefined) updates.stock = parseInt(req.body.stock);
    if (req.body.tags && typeof req.body.tags === 'string') updates.tags = req.body.tags.split(',').map(t => t.trim());
    if (req.body.specs && typeof req.body.specs === 'string') updates.specs = JSON.parse(req.body.specs);

    const product = await Product.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update product' });
  }
});

router.delete('/products/:id', async (req, res) => {
  try {
    await Product.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ success: true, message: 'Product deactivated' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete product' });
  }
});

// ── CATEGORIES ───────────────────────────────────────────────────────────────
router.get('/categories', async (req, res) => {
  try {
    const cats = await Category.find().sort({ sort_order: 1 });
    res.json({ success: true, data: cats });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch categories' });
  }
});

router.post('/categories', async (req, res) => {
  try {
    const { name, description, sort_order } = req.body;
    const slug = slugify(name);
    const cat = await Category.create({ name, slug, description, sort_order: parseInt(sort_order) || 0 });
    res.status(201).json({ success: true, data: cat });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to create category' });
  }
});

// ── ORDERS ───────────────────────────────────────────────────────────────────
router.get('/orders', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, search } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter = {};
    if (status) filter.status = status;

    const total = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .populate('user_id', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({ success: true, data: orders, pagination: { page: parseInt(page), total } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch orders' });
  }
});

router.put('/orders/:id/status', async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid status' });
  }

  try {
    const updates = { status };
    if (status === 'shipped') updates.shipped_at = new Date();
    else if (status === 'delivered') updates.delivered_at = new Date();
    else if (status === 'cancelled') updates.cancelled_at = new Date();

    const order = await Order.findByIdAndUpdate(req.params.id, updates, { new: true });
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update order' });
  }
});

// ── CUSTOMERS ─────────────────────────────────────────────────────────────────
router.get('/customers', async (req, res) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter = { role: 'customer' };
    if (search) filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];

    const total = await User.countDocuments(filter);
    const customers = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const result = await Promise.all(customers.map(async (c) => {
      const agg = await Order.aggregate([
        { $match: { user_id: c._id } },
        { $group: { _id: null, count: { $sum: 1 }, spent: { $sum: '$total' } } },
      ]);
      return { ...c.toObject(), order_count: agg[0]?.count || 0, total_spent: agg[0]?.spent || 0 };
    }));

    res.json({ success: true, data: result, pagination: { page: parseInt(page), total } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch customers' });
  }
});

// ── COUPONS ──────────────────────────────────────────────────────────────────
router.get('/coupons', async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 });
    res.json({ success: true, data: coupons });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch coupons' });
  }
});

router.post('/coupons', [
  body('code').trim().notEmpty(),
  body('type').isIn(['percentage', 'fixed']),
  body('value').isFloat({ min: 0 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

  const { code, description, type, value, min_order, max_uses, expires_at } = req.body;
  try {
    const coupon = await Coupon.create({
      code: code.toUpperCase(),
      description: description || '',
      type,
      value: parseFloat(value),
      min_order: parseFloat(min_order) || 0,
      max_uses: max_uses ? parseInt(max_uses) : null,
      expires_at: expires_at || null,
    });
    res.status(201).json({ success: true, data: coupon });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to create coupon' });
  }
});

// ── IMAGE UPLOAD ─────────────────────────────────────────────────────────────
router.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });
  res.json({ success: true, url: `/images/uploads/${req.file.filename}` });
});

module.exports = router;
