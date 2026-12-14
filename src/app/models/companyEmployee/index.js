const mongoose = require("mongoose");

const companyEmployeeSchema = new mongoose.Schema(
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
      index: true,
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
    middleName: {
      type: String,
      required: false,
      default: "",
    },
    idNumber: {
      type: String,
      required: true,
      trim: true,
    },
    idNumberKey: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    dob: {
      type: String,
      required: true,
    },
    dobKey: {
      type: String,
      required: true,
      index: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    phoneKey: {
      type: String,
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: false,
      default: "",
    },
    gender: {
      type: String,
      required: false,
      default: "",
    },
    jobTitle: {
      type: String,
      required: false,
      default: "",
    },
    department: {
      type: String,
      required: false,
      default: "",
    },
    eligibleAmount: {
      type: Number,
      required: true,
      default: 0,
    },
    interestRate: {
      type: Number,
      required: false,
      default: 0,
    },
    payoutNumber: {
      type: String,
      required: false,
      default: "",
    },
    payoutOperator: {
      type: String,
      required: false,
      default: "",
    },
    standing: {
      type: String,
      required: false,
      default: "good",
    },
    status: {
      type: String,
      required: true,
      default: "enrolled",
    },
    onboardedAt: {
      type: Date,
      required: false,
    },
    userId: {
      type: String,
      required: false,
      default: "",
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    enrolledBy: {
      type: String,
      required: false,
      default: "",
    },
    notes: {
      type: String,
      required: false,
      default: "",
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  { timestamps: true }
);

companyEmployeeSchema.index({ companyId: 1, idNumberKey: 1, dobKey: 1, phoneKey: 1 });
companyEmployeeSchema.index({ companyId: 1, status: 1, createdAt: -1 });
companyEmployeeSchema.index({ companyCode: 1, status: 1 });

module.exports = mongoose.model("CompanyEmployee", companyEmployeeSchema);
