const mongoose = require("mongoose");

const companyStaffSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    companyCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    phone: {
      type: String,
      required: false,
      default: "",
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      required: true,
      default: "hr",
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      required: false,
    },
    createdBy: {
      type: String,
      required: false,
      default: "",
    },
  },
  { timestamps: true }
);

companyStaffSchema.index({ companyId: 1, email: 1 }, { unique: true });

module.exports = mongoose.model("CompanyStaff", companyStaffSchema);
