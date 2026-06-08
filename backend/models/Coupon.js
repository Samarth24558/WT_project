const mongoose = require('mongoose');

const CouponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true },
  description: { type: String, default: '' },
  type: { type: String, enum: ['percentage', 'fixed'], required: true },
  value: { type: Number, required: true },
  min_order: { type: Number, default: 0 },
  max_uses: { type: Number, default: null },
  used_count: { type: Number, default: 0 },
  expires_at: { type: Date, default: null },
  is_active: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Coupon', CouponSchema);
