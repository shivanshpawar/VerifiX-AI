const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  fullName: {
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
  },
  password: { type: String, required: true, select: false },
  sessions: { type: [String], select: false, default: [] },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
