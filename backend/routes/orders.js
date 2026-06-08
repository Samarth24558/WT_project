const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const { authenticate } = require('../middleware/auth');

function generateOrderNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `TS-${ts}-${rand}`;
}

// GET /api/orders
router.get('/', authenticate, async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const filter = { user_id: req.user._id };
    if (status) filter.status = status;

    const total = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({ success: true, data: orders, pagination: { page: parseInt(page), total } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch orders' });
  }
});

// GET /api/orders/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user_id: req.user._id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch order' });
  }
});

// POST /api/orders/checkout
router.post('/checkout', authenticate, async (req, res) => {
  const { shipping_address, billing_address, payment_method = 'card', coupon_code, notes } = req.body;

  if (!shipping_address) {
    return res.status(400).json({ success: false, message: 'Shipping address required' });
  }

  try {
    const cart = await Cart.findOne({ user_id: req.user._id }).populate({
      path: 'items.product_id',
      select: 'name price images stock brand variants',
    });

    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    // Validate stock
    for (const item of cart.items) {
      const p = item.product_id;
      if (!p || p.stock < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${p?.name || 'a product'}`,
        });
      }
    }

    // Calculate subtotal
    let subtotal = 0;
    const orderItems = [];

    for (const item of cart.items) {
      const p = item.product_id;
      const variant = p.variants?.find(v => v._id.toString() === item.variant_id) || null;
      const price = p.price + (variant?.price_modifier || 0);
      const itemSubtotal = Math.round(price * item.quantity * 100) / 100;
      subtotal += itemSubtotal;

      orderItems.push({
        product_id: p._id,
        product_name: p.name,
        product_image: p.images?.[0] || null,
        variant_name: variant ? `${variant.name}: ${variant.value}` : null,
        price,
        quantity: item.quantity,
        subtotal: itemSubtotal,
      });
    }

    // Apply coupon
    let discount = 0;
    if (coupon_code) {
      const coupon = await Coupon.findOne({
        code: coupon_code.toUpperCase(),
        is_active: true,
        $or: [{ expires_at: null }, { expires_at: { $gt: new Date() } }],
        $or: [{ max_uses: null }, { $expr: { $lt: ['$used_count', '$max_uses'] } }],
        min_order: { $lte: subtotal },
      });
      if (coupon) {
        discount = coupon.type === 'percentage'
          ? subtotal * (coupon.value / 100)
          : Math.min(coupon.value, subtotal);
        coupon.used_count += 1;
        await coupon.save();
      }
    }

    const shipping = (subtotal - discount) >= 99 ? 0 : 9.99;
    const tax = (subtotal - discount) * 0.08;
    const total = subtotal - discount + shipping + tax;

    const order = await Order.create({
      order_number: generateOrderNumber(),
      user_id: req.user._id,
      status: 'processing',
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discount * 100) / 100,
      shipping_cost: Math.round(shipping * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      total: Math.round(total * 100) / 100,
      shipping_address,
      billing_address: billing_address || shipping_address,
      payment_method,
      payment_status: 'paid',
      coupon_code: coupon_code?.toUpperCase() || null,
      notes: notes || null,
      items: orderItems,
    });

    // Update stock & sold counts
    for (const item of cart.items) {
      await Product.findByIdAndUpdate(item.product_id._id, {
        $inc: { stock: -item.quantity, sold_count: item.quantity },
      });
    }

    // Clear cart
    cart.items = [];
    await cart.save();

    res.status(201).json({
      success: true,
      message: 'Order placed successfully!',
      data: order,
    });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ success: false, message: 'Checkout failed' });
  }
});

// POST /api/orders/validate-coupon
router.post('/validate-coupon', authenticate, async (req, res) => {
  const { code, subtotal } = req.body;
  if (!code) return res.status(400).json({ success: false, message: 'Coupon code required' });

  try {
    const coupon = await Coupon.findOne({
      code: code.toUpperCase(),
      is_active: true,
      $or: [{ expires_at: null }, { expires_at: { $gt: new Date() } }],
    });

    if (!coupon) return res.status(404).json({ success: false, message: 'Invalid or expired coupon' });
    if (coupon.max_uses && coupon.used_count >= coupon.max_uses) {
      return res.status(400).json({ success: false, message: 'Coupon usage limit reached' });
    }
    if (subtotal && subtotal < coupon.min_order) {
      return res.status(400).json({
        success: false,
        message: `Minimum order of $${coupon.min_order} required`,
      });
    }

    res.json({ success: true, data: coupon });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Coupon validation failed' });
  }
});

module.exports = router;
