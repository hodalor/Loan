const mongoose = require("mongoose");

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    companyCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: false,
      default: "",
    },
    phone: {
      type: String,
      required: false,
      default: "",
    },
    address: {
      type: String,
      required: false,
      default: "",
    },
    industry: {
      type: String,
      required: false,
      default: "",
    },
    contactPerson: {
      type: String,
      required: false,
      default: "",
    },
    status: {
      type: String,
      required: true,
      default: "active",
    },
    twoStepApproval: {
      type: Boolean,
      required: true,
      default: true,
    },
    defaultInterestRate: {
      type: Number,
      required: false,
      default: 10,
    },
    defaultMaxAmount: {
      type: Number,
      required: false,
      default: 0,
    },
    payrollDay: {
      type: Number,
      required: false,
      default: 0,
    },
    notes: {
      type: String,
      required: false,
      default: "",
    },
    createdBy: {
      type: String,
      required: false,
      default: "",
    },
    updatedBy: {
      type: String,
      required: false,
      default: "",
    },
  },
  { timestamps: true }
);

companySchema.index({ status: 1, createdAt: -1 });
companySchema.index({ name: 1 });

module.exports = mongoose.model("Company", companySchema);
