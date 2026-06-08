const mongoose = require('mongoose');

const CartItemSchema = new mongoose.Schema({
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, default: 1, min: 1 },
  variant_id: { type: String, default: null },
}, { timestamps: true });

const CartSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  session_id: { type: String, default: null },
  items: [CartItemSchema],
}, { timestamps: true });

CartSchema.index({ user_id: 1 });
CartSchema.index({ session_id: 1 });

module.exports = mongoose.model('Cart', CartSchema);
