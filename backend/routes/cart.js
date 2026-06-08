const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { optionalAuth, authenticate } = require('../middleware/auth');

async function getPopulatedCart(cart) {
  await cart.populate({
    path: 'items.product_id',
    select: 'name slug price compare_price images stock brand is_active',
  });

  const items = cart.items
    .filter(item => item.product_id && item.product_id.is_active)
    .map(item => {
      const p = item.product_id;
      const variant = p.variants?.find(v => v._id.toString() === item.variant_id) || null;
      const price = p.price + (variant?.price_modifier || 0);
      return {
        _id: item._id,
        product_id: p._id,
        name: p.name,
        slug: p.slug,
        brand: p.brand,
        image: p.images?.[0] || null,
        images: p.images,
        stock: p.stock,
        unit_price: price,
        quantity: item.quantity,
        subtotal: Math.round(price * item.quantity * 100) / 100,
        variant_id: item.variant_id,
        variant_name: variant ? `${variant.name}: ${variant.value}` : null,
      };
    });

  const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
  const shipping = subtotal >= 99 ? 0 : 9.99;
  const tax = subtotal * 0.08;

  return {
    cart_id: cart._id,
    session_id: cart.session_id,
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    shipping: Math.round(shipping * 100) / 100,
    tax: Math.round(tax * 100) / 100,
    total: Math.round((subtotal + shipping + tax) * 100) / 100,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
  };
}

// GET /api/cart
router.get('/', optionalAuth, async (req, res) => {
  try {
    const sessionId = req.headers['x-session-id'] || req.query.session;
    let cart = req.user
      ? await Cart.findOne({ user_id: req.user._id })
      : await Cart.findOne({ session_id: sessionId });

    if (!cart) {
      cart = await Cart.create({
        user_id: req.user?._id || null,
        session_id: req.user ? null : (sessionId || uuidv4()),
        items: [],
      });
    }

    res.json({ success: true, data: await getPopulatedCart(cart) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch cart' });
  }
});

// POST /api/cart/items
router.post('/items', optionalAuth, async (req, res) => {
  const { product_id, quantity = 1, variant_id } = req.body;
  if (!product_id) return res.status(400).json({ success: false, message: 'product_id required' });

  try {
    const product = await Product.findOne({ _id: product_id, is_active: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    if (product.stock < 1) return res.status(400).json({ success: false, message: 'Product out of stock' });

    const sessionId = req.headers['x-session-id'] || uuidv4();
    let cart = req.user
      ? await Cart.findOne({ user_id: req.user._id })
      : await Cart.findOne({ session_id: sessionId });

    if (!cart) {
      cart = await Cart.create({
        user_id: req.user?._id || null,
        session_id: req.user ? null : sessionId,
        items: [],
      });
    }

    const qty = Math.max(1, parseInt(quantity));
    const maxQty = Math.min(product.stock, 10);

    const existingIdx = cart.items.findIndex(
      i => i.product_id.toString() === product_id &&
           (i.variant_id || null) === (variant_id || null)
    );

    if (existingIdx > -1) {
      cart.items[existingIdx].quantity = Math.min(cart.items[existingIdx].quantity + qty, maxQty);
    } else {
      cart.items.push({ product_id, quantity: Math.min(qty, maxQty), variant_id: variant_id || null });
    }

    await cart.save();
    const data = await getPopulatedCart(cart);
    res.json({ success: true, data, session_id: cart.session_id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to add to cart' });
  }
});

// PUT /api/cart/items/:id
router.put('/items/:id', optionalAuth, async (req, res) => {
  const qty = parseInt(req.body.quantity);

  try {
    const sessionId = req.headers['x-session-id'];
    const cart = req.user
      ? await Cart.findOne({ user_id: req.user._id })
      : await Cart.findOne({ session_id: sessionId });

    if (!cart) return res.status(404).json({ success: false, message: 'Cart not found' });

    const item = cart.items.id(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });

    if (qty <= 0) {
      item.deleteOne();
    } else {
      const product = await Product.findById(item.product_id).select('stock');
      item.quantity = Math.min(qty, product?.stock || 10, 10);
    }

    await cart.save();
    res.json({ success: true, data: await getPopulatedCart(cart) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update cart' });
  }
});

// DELETE /api/cart/items/:id
router.delete('/items/:id', optionalAuth, async (req, res) => {
  try {
    const sessionId = req.headers['x-session-id'];
    const cart = req.user
      ? await Cart.findOne({ user_id: req.user._id })
      : await Cart.findOne({ session_id: sessionId });

    if (!cart) return res.status(404).json({ success: false, message: 'Cart not found' });

    const item = cart.items.id(req.params.id);
    if (item) item.deleteOne();
    await cart.save();
    res.json({ success: true, data: await getPopulatedCart(cart) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to remove item' });
  }
});

// DELETE /api/cart
router.delete('/', optionalAuth, async (req, res) => {
  try {
    const sessionId = req.headers['x-session-id'];
    const cart = req.user
      ? await Cart.findOne({ user_id: req.user._id })
      : await Cart.findOne({ session_id: sessionId });

    if (cart) {
      cart.items = [];
      await cart.save();
    }

    res.json({ success: true, data: { items: [], subtotal: 0, shipping: 0, tax: 0, total: 0, item_count: 0 } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to clear cart' });
  }
});

// POST /api/cart/merge
router.post('/merge', authenticate, async (req, res) => {
  const { session_id } = req.body;
  if (!session_id) return res.json({ success: true });

  try {
    const guestCart = await Cart.findOne({ session_id });
    if (!guestCart) return res.json({ success: true });

    let userCart = await Cart.findOne({ user_id: req.user._id });
    if (!userCart) {
      guestCart.user_id = req.user._id;
      guestCart.session_id = null;
      await guestCart.save();
      userCart = guestCart;
    } else {
      for (const gItem of guestCart.items) {
        const existIdx = userCart.items.findIndex(
          i => i.product_id.toString() === gItem.product_id.toString()
        );
        if (existIdx > -1) {
          userCart.items[existIdx].quantity = Math.min(userCart.items[existIdx].quantity + gItem.quantity, 10);
        } else {
          userCart.items.push(gItem);
        }
      }
      await userCart.save();
      await Cart.deleteOne({ _id: guestCart._id });
    }

    res.json({ success: true, data: await getPopulatedCart(userCart) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Cart merge failed' });
  }
});

module.exports = router;
