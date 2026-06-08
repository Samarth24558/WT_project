const mongoose = require('mongoose');

const VariantSchema = new mongoose.Schema({
  name: String,
  value: String,
  price_modifier: { type: Number, default: 0 },
  stock: { type: Number, default: 0 },
  sku: String,
});

const ReviewSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  user_name: String,
  rating: { type: Number, required: true, min: 1, max: 5 },
  title: { type: String, default: '' },
  body: { type: String, default: '' },
  is_verified: { type: Boolean, default: false },
}, { timestamps: true });

const ProductSchema = new mongoose.Schema({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  description: { type: String, default: '' },
  short_description: { type: String, default: '' },
  price: { type: Number, required: true },
  compare_price: { type: Number, default: null },
  cost_price: { type: Number, default: null },
  sku: { type: String, unique: true, sparse: true },
  stock: { type: Number, default: 0 },
  low_stock_threshold: { type: Number, default: 5 },
  category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  brand: { type: String, default: '' },
  images: { type: [String], default: [] },
  tags: { type: [String], default: [] },
  specs: { type: mongoose.Schema.Types.Mixed, default: {} },
  weight: { type: Number, default: null },
  is_active: { type: Boolean, default: true },
  is_featured: { type: Boolean, default: false },
  rating: { type: Number, default: 0 },
  review_count: { type: Number, default: 0 },
  sold_count: { type: Number, default: 0 },
  variants: [VariantSchema],
  reviews: [ReviewSchema],
}, { timestamps: true });

ProductSchema.index({ category_id: 1 });
ProductSchema.index({ is_active: 1 });
ProductSchema.index({ name: 'text', description: 'text', brand: 'text' });

module.exports = mongoose.model('Product', ProductSchema);
