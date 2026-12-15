const express = require("express");
const Loans = require("../../models/loans");
const User = require("../../models/users");
const {
  Company,
  CompanyEmployee,
  CompanyStaff,
  generateCompanyCode,
  publicCompany,
  publicEmployee,
  publicStaff,
  buildEmployeePayload,
  summarizeCompany,
  buildCompanyAnalytics,
  approveCompanyLoanByAdmin,
  rejectCompanyLoan,
  toNumber,
  sanitize,
  sanitizeUpper,
  _encrypt,
} = require("../../services/company");
const {
  getAuditActorFromRequest,
  logAuditEvent,
} = require("../../../libs/audit");

const router = express.Router();

const staffSafe = (staff) => publicStaff(staff);

router.get("/company-analytics", async (req, res) => {
  try {
    const data = await buildCompanyAnalytics({
      companyId: sanitize(req.query?.companyId),
    });

    return res.status(200).json({
      success: 1,
      data,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/companies", async (_req, res) => {
  try {
    const companies = await Company.find().sort({ createdAt: -1 });
    const data = await Promise.all(companies.map((company) => summarizeCompany(company)));

    return res.status(200).json({
      success: 1,
      data,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/companies/:id", async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(404).json({ success: 0, message: "Company was not found." });
    }

    const [summary, staff, employees] = await Promise.all([
      summarizeCompany(company),
      CompanyStaff.find({ companyId: company._id }).sort({ createdAt: -1 }),
      CompanyEmployee.find({ companyId: company._id }).sort({ createdAt: -1 }),
    ]);

    return res.status(200).json({
      success: 1,
      data: {
        company: summary,
        staff: staff.map(staffSafe),
        employees: employees.map((item) => publicEmployee(item)),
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

router.post("/companies", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const name = sanitize(req.body?.name);
    if (!name) {
      return res.status(400).json({ success: 0, message: "Company name is required." });
    }

    const companyCode =
      sanitizeUpper(req.body?.companyCode) || (await generateCompanyCode(name));
    const existing = await Company.findOne({ companyCode });
    if (existing) {
      return res.status(400).json({
        success: 0,
        message: "That company code is already in use.",
      });
    }

    const company = await Company.create({
      name,
      companyCode,
      email: sanitize(req.body?.email).toLowerCase(),
      phone: sanitize(req.body?.phone),
      address: sanitize(req.body?.address),
      industry: sanitize(req.body?.industry),
      contactPerson: sanitize(req.body?.contactPerson),
      status: sanitize(req.body?.status) || "active",
      twoStepApproval: req.body?.twoStepApproval !== false,
      defaultInterestRate: toNumber(req.body?.defaultInterestRate, 10),
      defaultMaxAmount: toNumber(req.body?.defaultMaxAmount, 0),
      payrollDay: toNumber(req.body?.payrollDay, 0),
      notes: sanitize(req.body?.notes),
      createdBy: actor?.userName || sanitize(req.body?.createdBy),
      updatedBy: actor?.userName || sanitize(req.body?.createdBy),
    });

    const hrEmail = sanitize(req.body?.hrEmail).toLowerCase();
    const hrPassword = sanitize(req.body?.hrPassword);
    let staff = null;
    if (hrEmail && hrPassword) {
      staff = await CompanyStaff.create({
        companyId: company._id,
        companyCode: company.companyCode,
        firstName: sanitize(req.body?.hrFirstName) || "HR",
        lastName: sanitize(req.body?.hrLastName) || company.name,
        email: hrEmail,
        phone: sanitize(req.body?.hrPhone) || company.phone,
        password: await _encrypt(hrPassword),
        role: "hr",
        isActive: true,
        createdBy: actor?.userName || "",
      });
    }

    await logAuditEvent({
      req,
      actor,
      source: "admin.companies",
      action: "create",
      status: "success",
      message: `Company ${company.name} onboarded.`,
      metadata: {
        companyId: String(company._id),
        companyCode: company.companyCode,
      },
    });

    return res.status(201).json({
      success: 1,
      message: "Company onboarded successfully.",
      data: {
        company: await summarizeCompany(company),
        staff: staff ? staffSafe(staff) : null,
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

router.patch("/companies/:id", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(404).json({ success: 0, message: "Company was not found." });
    }

    const updates = req.body || {};
    if (updates.name) company.name = sanitize(updates.name);
    if (updates.email !== undefined) company.email = sanitize(updates.email).toLowerCase();
    if (updates.phone !== undefined) company.phone = sanitize(updates.phone);
    if (updates.address !== undefined) company.address = sanitize(updates.address);
    if (updates.industry !== undefined) company.industry = sanitize(updates.industry);
    if (updates.contactPerson !== undefined) {
      company.contactPerson = sanitize(updates.contactPerson);
    }
    if (updates.status) company.status = sanitize(updates.status);
    if (updates.twoStepApproval !== undefined) {
      company.twoStepApproval = Boolean(updates.twoStepApproval);
    }
    if (updates.defaultInterestRate !== undefined) {
      company.defaultInterestRate = toNumber(updates.defaultInterestRate, company.defaultInterestRate);
    }
    if (updates.defaultMaxAmount !== undefined) {
      company.defaultMaxAmount = toNumber(updates.defaultMaxAmount, company.defaultMaxAmount);
    }
    if (updates.payrollDay !== undefined) {
      company.payrollDay = toNumber(updates.payrollDay, company.payrollDay);
    }
    if (updates.notes !== undefined) company.notes = sanitize(updates.notes);
    company.updatedBy = actor?.userName || company.updatedBy;
    await company.save();

    await logAuditEvent({
      req,
      actor,
      source: "admin.companies",
      action: "update",
      status: "success",
      message: `Company ${company.name} updated.`,
      metadata: {
        companyId: String(company._id),
        twoStepApproval: company.twoStepApproval,
      },
    });

    return res.status(200).json({
      success: 1,
      message: "Company updated.",
      data: await summarizeCompany(company),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/companies/:id/staff", async (req, res) => {
  try {
    const staff = await CompanyStaff.find({ companyId: req.params.id }).sort({ createdAt: -1 });
    return res.status(200).json({
      success: 1,
      data: staff.map(staffSafe),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.post("/companies/:id/staff", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const company = await Company.findById(req.params.id);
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
        message: "A company user with this email already exists.",
      });
    }

    const staff = await CompanyStaff.create({
      companyId: company._id,
      companyCode: company.companyCode,
      firstName,
      lastName,
      email,
      phone: sanitize(req.body?.phone),
      password: await _encrypt(password),
      role: sanitize(req.body?.role) || "hr",
      isActive: req.body?.isActive !== false,
      createdBy: actor?.userName || "",
    });

    return res.status(201).json({
      success: 1,
      message: "Company HR account created.",
      data: staffSafe(staff),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.patch("/company-staff/:staffId", async (req, res) => {
  try {
    const staff = await CompanyStaff.findById(req.params.staffId);
    if (!staff) {
      return res.status(404).json({ success: 0, message: "Company staff was not found." });
    }

    if (req.body?.firstName) staff.firstName = sanitize(req.body.firstName);
    if (req.body?.lastName) staff.lastName = sanitize(req.body.lastName);
    if (req.body?.phone !== undefined) staff.phone = sanitize(req.body.phone);
    if (req.body?.role) staff.role = sanitize(req.body.role);
    if (req.body?.isActive !== undefined) staff.isActive = Boolean(req.body.isActive);
    if (req.body?.password) staff.password = await _encrypt(sanitize(req.body.password));
    await staff.save();

    return res.status(200).json({
      success: 1,
      message: "Company staff updated.",
      data: staffSafe(staff),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.get("/company-employees", async (req, res) => {
  try {
    const filter = {};
    if (req.query.companyId) filter.companyId = req.query.companyId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.standing) filter.standing = req.query.standing;

    const employees = await CompanyEmployee.find(filter).sort({ createdAt: -1 }).lean();
    const userIds = employees.map((item) => item.userId).filter(Boolean);
    const loans = userIds.length
      ? await Loans.find({
          userId: { $in: userIds },
          loanChannel: "company",
        })
          .select("userId loanStatus paymentStatus amount")
          .lean()
      : [];
    const loanMap = new Map();
    loans.forEach((loan) => {
      const current = loanMap.get(loan.userId) || { count: 0, hasActive: false };
      current.count += 1;
      if (["Review", "Company Review", "Granted"].includes(loan.loanStatus)) {
        current.hasActive = true;
      }
      loanMap.set(loan.userId, current);
    });

    return res.status(200).json({
      success: 1,
      data: employees.map((item) =>
        publicEmployee(item, {
          loanCount: loanMap.get(item.userId)?.count || 0,
          hasActiveLoan: Boolean(loanMap.get(item.userId)?.hasActive),
        })
      ),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: 0,
      message: "Internal error: code(500)!",
    });
  }
});

router.post("/companies/:id/employees", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(404).json({ success: 0, message: "Company was not found." });
    }

    const rows = Array.isArray(req.body?.employees) ? req.body.employees : [req.body];
    const created = [];
    const skipped = [];

    for (const row of rows) {
      const payload = buildEmployeePayload(company, row, actor?.userName || "");
      if (!payload.firstName || !payload.lastName || !payload.idNumber || !payload.dob || !payload.phone) {
        skipped.push({
          row,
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
        skipped.push({
          row: payload,
          message: "Employee already enrolled for this company.",
        });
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

router.patch("/company-employees/:employeeId", async (req, res) => {
  try {
    const employee = await CompanyEmployee.findById(req.params.employeeId);
    if (!employee) {
      return res.status(404).json({ success: 0, message: "Employee was not found." });
    }

    const company = await Company.findById(employee.companyId);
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
      message: "Employee updated.",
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

router.get("/company-loans", async (req, res) => {
  try {
    const filter = { loanChannel: "company" };
    if (req.query.companyId) filter.companyId = req.query.companyId;
    if (req.query.status === "pending-company") {
      filter.companyApprovalStatus = "pending";
    }
    if (req.query.status === "pending-admin") {
      filter.companyApprovalStatus = "approved";
      filter.adminApprovalStatus = "pending";
    }
    if (req.query.status === "granted") filter.loanStatus = "Granted";
    if (req.query.status === "rejected") filter.loanStatus = "Rejected";
    if (req.query.loanStatus) filter.loanStatus = req.query.loanStatus;

    const loans = await Loans.find(filter).sort({ doa: -1 }).lean();
    const userIds = [...new Set(loans.map((item) => item.userId).filter(Boolean))];
    const users = userIds.length
      ? await User.find({ userId: { $in: userIds } })
          .select("userId phone IDinfo companyCode")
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

router.patch("/company-loans/:id/approve", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const result = await approveCompanyLoanByAdmin({
      loanId: req.params.id,
      reviewerName: actor?.userName || sanitize(req.body?.reviewerName) || "admin",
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

router.patch("/company-loans/:id/reject", async (req, res) => {
  try {
    const actor = getAuditActorFromRequest(req);
    const result = await rejectCompanyLoan({
      loanId: req.params.id,
      reviewerName: actor?.userName || "admin",
      comment: sanitize(req.body?.comment),
      actor: "admin",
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
