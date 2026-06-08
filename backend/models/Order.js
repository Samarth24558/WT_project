const mongoose = require('mongoose');

const OrderItemSchema = new mongoose.Schema({
  product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  product_name: String,
  product_image: String,
  variant_name: String,
  price: Number,
  quantity: Number,
  subtotal: Number,
});

const AddressSchema = new mongoose.Schema({
  name: String,
  street: String,
  city: String,
  state: String,
  postal_code: String,
  country: { type: String, default: 'US' },
}, { _id: false });

const OrderSchema = new mongoose.Schema({
  order_number: { type: String, unique: true, required: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: {
    type: String,
    enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'],
    default: 'pending',
  },
  subtotal: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  shipping_cost: { type: Number, default: 0 },
  tax: { type: Number, default: 0 },
  total: { type: Number, required: true },
  shipping_address: AddressSchema,
  billing_address: AddressSchema,
  payment_method: { type: String, default: 'card' },
  payment_status: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending' },
  coupon_code: { type: String, default: null },
  notes: { type: String, default: null },
  items: [OrderItemSchema],
  shipped_at: { type: Date, default: null },
  delivered_at: { type: Date, default: null },
  cancelled_at: { type: Date, default: null },
  payment_id: { type: String, default: null },
}, { timestamps: true });

OrderSchema.index({ user_id: 1 });
OrderSchema.index({ order_number: 1 });

module.exports = mongoose.model('Order', OrderSchema);
