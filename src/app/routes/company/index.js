const express = require("express");
const Loans = require("../../models/loans");
const User = require("../../models/users");
const {
  Company,
  CompanyEmployee,
  CompanyStaff,
  publicCompany,
  publicEmployee,
  publicStaff,
  buildEmployeePayload,
  buildCompanyAnalytics,
  approveCompanyLoanByHr,
  rejectCompanyLoan,
  sanitize,
  sanitizeUpper,
  _encrypt,
  _decrypt,
} = require("../../services/company");

const router = express.Router();

const getStaffFromRequest = async (req) => {
  const staffId = sanitize(req.header("x-company-staff-id") || req.body?.staffId || req.query.staffId);
  if (!staffId) return null;
  return CompanyStaff.findById(staffId);
};

const requireStaff = async (req, res) => {
  const staff = await getStaffFromRequest(req);
  if (!staff || !staff.isActive) {
    res.status(401).json({
      success: 0,
      message: "Company HR login is required.",
    });
    return null;
  }
  return staff;
};

router.post("/auth/login", async (req, res) => {
  try {
    const email = sanitize(req.body?.email).toLowerCase();
    const password = sanitize(req.body?.password);
    const companyCode = sanitizeUpper(req.body?.companyCode);

    if (!companyCode || !email || !password) {
      return res.status(400).json({
        success: 0,
        message: "Company code, email and password are required.",
      });
    }

    const staff = await CompanyStaff.findOne({ email, companyCode });
    if (!staff) {
      return res.status(400).json({
        success: 0,
        message: "Company code, email or password is not correct.",
      });
    }

    if (!staff.isActive) {
      return res.status(401).json({
        success: 0,
        message: "This HR account is inactive. Contact SpeedCash admin.",
      });
    }

    const decrypted = await _decrypt(staff.password);
    if (decrypted !== password) {
      return res.status(400).json({
        success: 0,
        message: "Email or password is not correct.",
      });
    }

    const company = await Company.findById(staff.companyId);
    if (!company || company.status !== "active") {
      return res.status(401).json({
        success: 0,
        message: "This company is not active.",
      });
    }

    if (sanitizeUpper(company.companyCode) !== companyCode) {
      return res.status(400).json({
        success: 0,
        message: "Company code, email or password is not correct.",
      });
    }

    staff.lastLoginAt = new Date();
    await staff.save();

    return res.status(200).json({
      success: 1,
      message: "Login successful.",
      data: {
        staff: publicStaff(staff),
        company: publicCompany(company),
      },
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/portal/summary", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const company = await Company.findById(staff.companyId);
    const [employees, loans, users] = await Promise.all([
      CompanyEmployee.find({ companyId: staff.companyId }).sort({ createdAt: -1 }),
      Loans.find({ companyId: String(staff.companyId), loanChannel: "company" }).sort({ doa: -1 }).lean(),
      CompanyStaff.find({ companyId: staff.companyId }).sort({ createdAt: -1 }),
    ]);

    const analytics = await buildCompanyAnalytics({ companyId: String(staff.companyId) });
    const pending = loans.filter((item) => item.companyApprovalStatus === "pending");
    const waitingAdmin = loans.filter(
      (item) => item.companyApprovalStatus === "approved" && item.adminApprovalStatus === "pending"
    );
    const granted = loans.filter((item) => item.loanStatus === "Granted");
    const payrollDue = granted.filter(
      (item) => String(item.paymentStatus || "") !== "Paid" && String(item.paymentStatus || "") !== "Payed"
    );

    return res.status(200).json({
      success: 1,
      data: {
        staff: publicStaff(staff),
        company: publicCompany(company),
        stats: {
          employees: employees.length,
          onboarded: employees.filter((item) => item.status === "onboarded").length,
          enrolled: employees.filter((item) => item.status === "enrolled").length,
          pendingCompany: pending.length,
          waitingAdmin: waitingAdmin.length,
          granted: granted.length,
          payrollDue: payrollDue.length,
          ...analytics.totals,
        },
        analytics,
        employees: employees.map((item) => publicEmployee(item)),
        users: users.map((item) => publicStaff(item)),
        loans,
        payrollDue,
      },
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/employees", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const filter = { companyId: staff.companyId };
    if (req.query.status) filter.status = req.query.status;
    const employees = await CompanyEmployee.find(filter).sort({ createdAt: -1 });

    return res.status(200).json({
      success: 1,
      data: employees.map((item) => publicEmployee(item)),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.post("/employees", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const company = await Company.findById(staff.companyId);
    const rows = Array.isArray(req.body?.employees) ? req.body.employees : [req.body];
    const created = [];
    const skipped = [];
    const enrolledBy = `${staff.firstName} ${staff.lastName}`.trim();

    for (const row of rows) {
      const payload = buildEmployeePayload(company, row, enrolledBy);
      if (!payload.firstName || !payload.lastName || !payload.idNumber || !payload.dob || !payload.phone) {
        skipped.push({
          message: "First name, last name, ID number, date of birth and phone are required.",
        });
        continue;
      }

      const existing = await CompanyEmployee.findOne({
        companyId: company._id,
        idNumberKey: payload.idNumberKey,
        phoneKey: payload.phoneKey,
      });
      if (existing) {
        skipped.push({ message: "Employee already enrolled." });
        continue;
      }

      const employee = await CompanyEmployee.create(payload);
      created.push(publicEmployee(employee));
    }

    return res.status(201).json({
      success: 1,
      message: `${created.length} employee(s) enrolled.`,
      data: { created, skipped },
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.patch("/employees/:employeeId", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const employee = await CompanyEmployee.findOne({
      _id: req.params.employeeId,
      companyId: staff.companyId,
    });
    if (!employee) {
      return res.status(404).json({ success: 0, message: "Employee was not found." });
    }

    const company = await Company.findById(staff.companyId);
    const next = buildEmployeePayload(company, { ...employee.toObject(), ...req.body }, employee.enrolledBy);
    Object.assign(employee, {
      firstName: next.firstName || employee.firstName,
      lastName: next.lastName || employee.lastName,
      middleName: next.middleName,
      idNumber: next.idNumber || employee.idNumber,
      idNumberKey: next.idNumberKey || employee.idNumberKey,
      dob: next.dob || employee.dob,
      dobKey: next.dobKey || employee.dobKey,
      phone: next.phone || employee.phone,
      phoneKey: next.phoneKey || employee.phoneKey,
      email: next.email,
      gender: next.gender,
      jobTitle: next.jobTitle,
      department: next.department,
      eligibleAmount: next.eligibleAmount,
      interestRate: next.interestRate,
      payoutNumber: next.payoutNumber,
      payoutOperator: next.payoutOperator,
      standing: next.standing || employee.standing,
      notes: next.notes,
      isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : employee.isActive,
    });
    await employee.save();

    return res.status(200).json({
      success: 1,
      data: publicEmployee(employee),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/staff", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const users = await CompanyStaff.find({ companyId: staff.companyId }).sort({ createdAt: -1 });
    return res.status(200).json({
      success: 1,
      data: users.map((item) => publicStaff(item)),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.post("/staff", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const company = await Company.findById(staff.companyId);
    if (!company) {
      return res.status(404).json({ success: 0, message: "Company was not found." });
    }

    const email = sanitize(req.body?.email).toLowerCase();
    const password = sanitize(req.body?.password);
    const firstName = sanitize(req.body?.firstName);
    const lastName = sanitize(req.body?.lastName);

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({
        success: 0,
        message: "First name, last name, email and password are required.",
      });
    }

    const existing = await CompanyStaff.findOne({ companyId: company._id, email });
    if (existing) {
      return res.status(400).json({
        success: 0,
        message: "A user with this email already exists for this company.",
      });
    }

    const created = await CompanyStaff.create({
      companyId: company._id,
      companyCode: company.companyCode,
      firstName,
      lastName,
      email,
      phone: sanitize(req.body?.phone),
      password: await _encrypt(password),
      role: sanitize(req.body?.role) || "hr",
      isActive: req.body?.isActive !== false,
      createdBy: `${staff.firstName} ${staff.lastName}`.trim(),
    });

    return res.status(201).json({
      success: 1,
      message: "Company user created.",
      data: publicStaff(created),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.patch("/staff/:staffId", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const user = await CompanyStaff.findOne({
      _id: req.params.staffId,
      companyId: staff.companyId,
    });
    if (!user) {
      return res.status(404).json({ success: 0, message: "Company user was not found." });
    }

    if (req.body?.firstName) user.firstName = sanitize(req.body.firstName);
    if (req.body?.lastName) user.lastName = sanitize(req.body.lastName);
    if (req.body?.phone !== undefined) user.phone = sanitize(req.body.phone);
    if (req.body?.role) user.role = sanitize(req.body.role);
    if (req.body?.isActive !== undefined) user.isActive = Boolean(req.body.isActive);
    if (req.body?.email) user.email = sanitize(req.body.email).toLowerCase();
    if (req.body?.password) user.password = await _encrypt(sanitize(req.body.password));
    await user.save();

    return res.status(200).json({
      success: 1,
      message: req.body?.password ? "Password updated." : "Company user updated.",
      data: publicStaff(user),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/loans", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const filter = { companyId: String(staff.companyId), loanChannel: "company" };
    if (req.query.status === "pending") filter.companyApprovalStatus = "pending";
    if (req.query.status === "approved") filter.companyApprovalStatus = "approved";
    if (req.query.status === "granted") filter.loanStatus = "Granted";

    const loans = await Loans.find(filter).sort({ doa: -1 }).lean();
    const userIds = [...new Set(loans.map((item) => item.userId).filter(Boolean))];
    const users = userIds.length
      ? await User.find({ userId: { $in: userIds } })
          .select("userId phone IDinfo")
          .lean()
      : [];
    const userMap = new Map(users.map((item) => [item.userId, item]));

    return res.status(200).json({
      success: 1,
      data: loans.map((loan) => {
        const customer = userMap.get(loan.userId) || {};
        return {
          ...loan,
          phone: customer.phone || "",
          name: customer.IDinfo
            ? `${customer.IDinfo.firstName || ""} ${customer.IDinfo.lastName || ""}`.trim()
            : "",
          idNumber: customer.IDinfo?.gCardNumber || "",
        };
      }),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.patch("/loans/:id/approve", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const result = await approveCompanyLoanByHr({
      loanId: req.params.id,
      staff,
      comment: sanitize(req.body?.comment),
    });

    return res.status(result.success ? 200 : 400).json({
      success: result.success ? 1 : 0,
      message: result.message,
      data: result.data || null,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.patch("/loans/:id/reject", async (req, res) => {
  try {
    const staff = await requireStaff(req, res);
    if (!staff) return;

    const result = await rejectCompanyLoan({
      loanId: req.params.id,
      reviewerName: `${staff.firstName} ${staff.lastName}`.trim(),
      comment: sanitize(req.body?.comment),
      actor: "company",
    });

    return res.status(result.success ? 200 : 400).json({
      success: result.success ? 1 : 0,
      message: result.message,
      data: result.data || null,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

module.exports = router;
