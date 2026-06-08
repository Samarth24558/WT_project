const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const Product = require('../models/Product');
const Category = require('../models/Category');
const { authenticate, optionalAuth } = require('../middleware/auth');

// GET /api/products
router.get('/', optionalAuth, async (req, res) => {
  try {
    let {
      page = 1, limit = 12, category, brand, search,
      minPrice, maxPrice, sort = 'createdAt', order = 'DESC',
      featured, inStock,
    } = req.query;

    page = Math.max(1, parseInt(page));
    limit = Math.min(50, Math.max(1, parseInt(limit)));
    const skip = (page - 1) * limit;

    const filter = { is_active: true };

    if (category) {
      const cat = await Category.findOne({ slug: category });
      if (cat) filter.category_id = cat._id;
    }
    if (brand) filter.brand = { $regex: new RegExp(`^${brand}$`, 'i') };
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } },
      ];
    }
    if (minPrice) filter.price = { ...filter.price, $gte: parseFloat(minPrice) };
    if (maxPrice) filter.price = { ...filter.price, $lte: parseFloat(maxPrice) };
    if (featured === 'true') filter.is_featured = true;
    if (inStock === 'true') filter.stock = { $gt: 0 };

    const sortMap = { price: 'price', name: 'name', rating: 'rating', sold: 'sold_count', created: 'createdAt' };
    const sortField = sortMap[sort] || 'createdAt';
    const sortDir = order.toUpperCase() === 'ASC' ? 1 : -1;

    const total = await Product.countDocuments(filter);
    const products = await Product.find(filter)
      .populate('category_id', 'name slug')
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(limit)
      .select('-reviews');

    res.json({
      success: true,
      data: products,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch products' });
  }
});

// GET /api/products/featured
router.get('/featured', async (req, res) => {
  try {
    const products = await Product.find({ is_active: true, is_featured: true })
      .populate('category_id', 'name slug')
      .sort({ sold_count: -1 })
      .limit(8)
      .select('-reviews');
    res.json({ success: true, data: products });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch featured products' });
  }
});

// GET /api/products/search
router.get('/search', async (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) return res.json({ success: true, data: [] });

  try {
    const products = await Product.find({
      is_active: true,
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { brand: { $regex: q, $options: 'i' } },
        { tags: { $in: [new RegExp(q, 'i')] } },
      ],
    })
      .populate('category_id', 'name slug')
      .limit(8)
      .select('name slug price images rating category_id brand');

    res.json({ success: true, data: products });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Search failed' });
  }
});

// GET /api/products/categories
router.get('/categories', async (req, res) => {
  try {
    const categories = await Category.find().sort({ sort_order: 1 });
    // Get product counts
    const counts = await Product.aggregate([
      { $match: { is_active: true } },
      { $group: { _id: '$category_id', count: { $sum: 1 } } },
    ]);
    const countMap = {};
    counts.forEach(c => { countMap[c._id?.toString()] = c.count; });

    const result = categories.map(c => ({
      ...c.toObject(),
      product_count: countMap[c._id.toString()] || 0,
    }));
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch categories' });
  }
});

// GET /api/products/:slug
router.get('/:slug', optionalAuth, async (req, res) => {
  try {
    const product = await Product.findOne({ slug: req.params.slug, is_active: true })
      .populate('category_id', 'name slug');

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const related = await Product.find({
      category_id: product.category_id,
      _id: { $ne: product._id },
      is_active: true,
    })
      .limit(4)
      .select('-reviews');

    res.json({
      success: true,
      data: { ...product.toObject(), related },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch product' });
  }
});

// POST /api/products/:id/reviews
router.post('/:id/reviews', authenticate, [
  body('rating').isInt({ min: 1, max: 5 }),
  body('title').optional().trim().isLength({ max: 100 }),
  body('body').optional().trim().isLength({ max: 1000 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const { rating, title, body: reviewBody } = req.body;

  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const existing = product.reviews.find(r => r.user_id.toString() === req.user._id.toString());
    if (existing) {
      return res.status(409).json({ success: false, message: 'You already reviewed this product' });
    }

    product.reviews.push({
      user_id: req.user._id,
      user_name: req.user.name,
      rating,
      title: title || '',
      body: reviewBody || '',
    });

    // Recalculate rating
    const totalRating = product.reviews.reduce((s, r) => s + r.rating, 0);
    product.rating = Math.round((totalRating / product.reviews.length) * 10) / 10;
    product.review_count = product.reviews.length;

    await product.save();

    const review = product.reviews[product.reviews.length - 1];
    res.status(201).json({ success: true, data: review });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to submit review' });
  }
});

module.exports = router;
