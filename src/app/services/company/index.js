const Company = require("../../models/company");
const CompanyEmployee = require("../../models/companyEmployee");
const CompanyStaff = require("../../models/companyStaff");
const CustomerAccess = require("../../models/customerAccess");
const Loans = require("../../models/loans");
const User = require("../../models/users");
const { _encrypt, _decrypt } = require("../../../libs/encrypt");
const _generateString = require("../../../libs/generateID");
const _saveLoan = require("../../handlers/loanHandlers/saveLoan");
const _grantLoan = require("../../handlers/userHandlers/grantUserLoan");
const { getSystemConfig } = require("../systemConfig");
const { processLoanDisbursement } = require("../payout");
const { _getDatefromDays } = require("../../../libs/calcDate");

const sanitize = (value = "") => String(value || "").trim();
const sanitizeUpper = (value = "") => sanitize(value).toUpperCase();
const digitsOnly = (value = "") => sanitize(value).replace(/\D+/g, "");
const toMoney = (value = 0) => Number.parseFloat(Number(value || 0).toFixed(2));
const toNumber = (value, fallback = 0) => {
  const parsed = Number.parseFloat(value);
  if (Number.isNaN(parsed)) return fallback;
  return parsed;
};
const isMongoObjectId = (value = "") => /^[a-fA-F0-9]{24}$/.test(sanitize(value));
const findCompanyLoanByRef = (loanId) => {
  const id = sanitize(loanId);
  if (!id) return Promise.resolve(null);
  if (isMongoObjectId(id)) {
    return Loans.findOne({
      loanChannel: "company",
      $or: [{ ID: id }, { _id: id }],
    });
  }
  return Loans.findOne({ loanChannel: "company", ID: id });
};

const normalizeIdNumber = (value = "") =>
  sanitizeUpper(value).replace(/[\s-]+/g, "");

const normalizeDob = (value = "") => {
  const raw = sanitize(value);
  if (!raw) return "";

  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }

  const slashMatch = raw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, "0");
    const month = slashMatch[2].padStart(2, "0");
    const year = slashMatch[3];
    const asDayFirst = `${year}-${month}-${day}`;
    const asMonthFirst = `${year}-${day}-${month}`;
    const dayNum = Number(slashMatch[1]);
    const monthNum = Number(slashMatch[2]);

    if (dayNum > 12 && monthNum <= 12) return asDayFirst;
    if (monthNum > 12 && dayNum <= 12) return asMonthFirst;
    return asDayFirst;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.toLowerCase();

  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${parsed.getFullYear()}-${month}-${day}`;
};

const normalizePhoneKey = (value = "") => {
  const digits = digitsOnly(value);
  if (!digits) return "";
  const withoutLeadingZero = digits.replace(/^0+/, "");
  return withoutLeadingZero || digits;
};

const inferMobileOperator = (phone = "") => {
  const local = normalizePhoneKey(phone).replace(/^233/, "");
  const prefix = local.slice(0, 2);
  if (["24", "54", "55", "59"].includes(prefix)) return "MTN";
  if (["20", "50"].includes(prefix)) return "Vodafone";
  if (["26", "56", "27", "57"].includes(prefix)) return "AirtelTigo";
  return "MTN";
};

const phoneCandidates = (value = "") => {
  const digits = digitsOnly(value);
  const local = digits.replace(/^0+/, "");
  const set = new Set([sanitize(value), digits, local, local ? `0${local}` : ""]);
  return Array.from(set).filter(Boolean);
};

const generateCompanyCode = async (name = "") => {
  const letters = sanitizeUpper(name)
    .replace(/[^A-Z]/g, "")
    .slice(0, 3)
    .padEnd(3, "X");
  let attempts = 0;

  while (attempts < 12) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const companyCode = `${letters}${suffix}`;
    const existing = await Company.findOne({ companyCode }).select("_id").lean();
    if (!existing) return companyCode;
    attempts += 1;
  }

  return `${letters}${Date.now().toString().slice(-5)}`;
};

const daysUntilPayroll = (payrollDay = 0, fromDate = new Date()) => {
  const now = new Date(fromDate);
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDayThisMonth = new Date(year, month + 1, 0).getDate();
  const targetDay =
    Number(payrollDay) > 0
      ? Math.min(Number(payrollDay), lastDayThisMonth)
      : lastDayThisMonth;
  let due = new Date(year, month, targetDay, 23, 59, 59, 999);

  if (due.getTime() <= now.getTime()) {
    const nextMonth = month + 1;
    const lastDayNext = new Date(year, nextMonth + 1, 0).getDate();
    const nextTarget =
      Number(payrollDay) > 0 ? Math.min(Number(payrollDay), lastDayNext) : lastDayNext;
    due = new Date(year, nextMonth, nextTarget, 23, 59, 59, 999);
  }

  const diff = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return {
    days: Math.max(diff, 1),
    dueDate: due,
    label: `${Math.max(diff, 1)} Days`,
  };
};

const publicCompany = (company) => {
  if (!company) return null;
  const item = company.toObject ? company.toObject() : company;
  return {
    id: String(item._id),
    name: item.name,
    companyCode: item.companyCode,
    email: item.email || "",
    phone: item.phone || "",
    address: item.address || "",
    industry: item.industry || "",
    contactPerson: item.contactPerson || "",
    status: item.status,
    twoStepApproval: item.twoStepApproval !== false,
    defaultInterestRate: toNumber(item.defaultInterestRate, 10),
    defaultMaxAmount: toNumber(item.defaultMaxAmount, 0),
    payrollDay: toNumber(item.payrollDay, 0),
    notes: item.notes || "",
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
};

const publicEmployee = (employee, extras = {}) => {
  if (!employee) return null;
  const item = employee.toObject ? employee.toObject() : employee;
  return {
    id: String(item._id),
    companyId: String(item.companyId || ""),
    companyCode: item.companyCode,
    firstName: item.firstName,
    lastName: item.lastName,
    middleName: item.middleName || "",
    fullName: `${item.firstName || ""} ${item.middleName || ""} ${item.lastName || ""}`
      .replace(/\s+/g, " ")
      .trim(),
    idNumber: item.idNumber,
    dob: item.dob,
    phone: item.phone,
    email: item.email || "",
    gender: item.gender || "",
    jobTitle: item.jobTitle || "",
    department: item.department || "",
    eligibleAmount: toNumber(item.eligibleAmount, 0),
    interestRate: toNumber(item.interestRate, 0),
    payoutNumber: item.payoutNumber || item.phone || "",
    payoutOperator: item.payoutOperator || "",
    standing: item.standing || "good",
    status: item.status,
    onboardedAt: item.onboardedAt || null,
    userId: item.userId || "",
    isActive: item.isActive !== false,
    notes: item.notes || "",
    createdAt: item.createdAt,
    ...extras,
  };
};

const publicStaff = (staff) => {
  if (!staff) return null;
  const item = staff.toObject ? staff.toObject() : staff;
  return {
    id: String(item._id),
    companyId: String(item.companyId || ""),
    companyCode: item.companyCode,
    firstName: item.firstName,
    lastName: item.lastName,
    fullName: `${item.firstName || ""} ${item.lastName || ""}`.trim(),
    email: item.email,
    phone: item.phone || "",
    role: item.role || "hr",
    isActive: item.isActive !== false,
    lastLoginAt: item.lastLoginAt || null,
    createdAt: item.createdAt,
  };
};

const buildEmployeePayload = (company, data = {}, enrolledBy = "") => {
  const idNumber = sanitize(data.idNumber);
  const dob = sanitize(data.dob);
  const phone = sanitize(data.phone);
  const eligibleAmount = toNumber(data.eligibleAmount, company.defaultMaxAmount || 0);
  const interestRate = toNumber(
    data.interestRate,
    toNumber(company.defaultInterestRate, 10)
  );

  return {
    companyId: company._id,
    companyCode: company.companyCode,
    firstName: sanitize(data.firstName),
    lastName: sanitize(data.lastName),
    middleName: sanitize(data.middleName),
    idNumber,
    idNumberKey: normalizeIdNumber(idNumber),
    dob,
    dobKey: normalizeDob(dob),
    phone,
    phoneKey: normalizePhoneKey(phone),
    email: sanitize(data.email).toLowerCase(),
    gender: sanitize(data.gender),
    jobTitle: sanitize(data.jobTitle),
    department: sanitize(data.department),
    eligibleAmount,
    interestRate,
    payoutNumber: sanitize(data.payoutNumber) || phone,
    payoutOperator: sanitize(data.payoutOperator),
    standing: sanitize(data.standing) || "good",
    status: "enrolled",
    enrolledBy,
    notes: sanitize(data.notes),
    isActive: data.isActive !== false,
  };
};

const findMatchingEmployee = async ({ companyCode, idNumber, dob, phone }) => {
  const code = sanitizeUpper(companyCode);
  const idNumberKey = normalizeIdNumber(idNumber);
  const dobKey = normalizeDob(dob);
  const phoneKey = normalizePhoneKey(phone);

  if (!code || !idNumberKey || !dobKey || !phoneKey) {
    return {
      success: false,
      message: "Company code, ID number, date of birth and phone number are required.",
    };
  }

  const company = await Company.findOne({ companyCode: code });
  if (!company || company.status !== "active") {
    return {
      success: false,
      message: "Company was not found or is not active. Check the company code.",
    };
  }

  const baseFilter = {
    companyId: company._id,
    isActive: { $ne: false },
  };

  const employee =
    (await CompanyEmployee.findOne({
      ...baseFilter,
      idNumberKey,
      dobKey,
      phoneKey,
    })) ||
    (await CompanyEmployee.findOne({
      ...baseFilter,
      idNumberKey,
      phoneKey,
    })) ||
    (await CompanyEmployee.findOne({
      ...baseFilter,
      idNumberKey,
      dobKey,
    }));

  if (!employee) {
    return {
      success: false,
      message:
        "No enrolled employee matched those details. Ask your HR team to enroll you first.",
    };
  }

  return { success: true, company, employee };
};

const createCompanyUserFromEmployee = async ({ company, employee, access }) => {
  const existingUser =
    (employee.userId && (await User.findOne({ userId: employee.userId }))) ||
    (await User.findOne({ phone: employee.phone }));

  if (existingUser) {
    existingUser.accountType = "company";
    existingUser.companyId = String(company._id);
    existingUser.companyCode = company.companyCode;
    existingUser.companyEmployeeId = String(employee._id);
    existingUser.phone = existingUser.phone || employee.phone;
    existingUser.isRegistered = true;
    existingUser.isVerified = true;
    existingUser.workInfo = {
      ...(existingUser.workInfo?.toObject?.() || existingUser.workInfo || {}),
      workUnit: company.name,
      industry: company.industry || existingUser.workInfo?.industry || "Employed",
      workAddress: company.address || existingUser.workInfo?.workAddress || "Company",
      companyAddress: company.address || existingUser.workInfo?.companyAddress || "Company",
      LNDmarkCompany: existingUser.workInfo?.LNDmarkCompany || company.name,
      workHours: existingUser.workInfo?.workHours || "Full time",
      currentIncome: String(employee.eligibleAmount || existingUser.workInfo?.currentIncome || ""),
      workContent: existingUser.workInfo?.workContent || employee.jobTitle || "Employee",
    };
    await existingUser.save({ validateModifiedOnly: true });

    employee.status = "onboarded";
    employee.onboardedAt = employee.onboardedAt || new Date();
    employee.userId = existingUser.userId;
    employee.customerId = existingUser._id;
    await employee.save();

    if (access) {
      access.userId = existingUser.userId;
      access.customerId = existingUser._id;
      access.accountType = "company";
      access.companyId = String(company._id);
      access.companyCode = company.companyCode;
      await access.save();
    }

    return existingUser;
  }

  const generatedID = await _generateString(6);
  const hrPhone = company.phone || employee.phone;
  const user = new User({
    isActive: employee.standing !== "flagged",
    email: employee.email || `${normalizePhoneKey(employee.phone)}@company.local`,
    phone: employee.phone,
    userId: generatedID.trim(),
    isVerified: true,
    isRegistered: true,
    level: "1",
    accountType: "company",
    companyId: String(company._id),
    companyCode: company.companyCode,
    companyEmployeeId: String(employee._id),
    contacts: [],
    IDinfo: {
      idFront: "company-enrolled",
      idBack: "company-enrolled",
      firstName: employee.firstName,
      lastName: employee.lastName,
      middleName: employee.middleName || "",
      gender: employee.gender || "N/A",
      gCardNumber: employee.idNumber,
    },
    pesonalInfo: {
      dob: employee.dob,
      schoolStatus: false,
      educationalLevel: "N/A",
      residenceType: "N/A",
      dAddress: company.address || "Company enrolled",
      areaName: company.name,
      landMark: company.name,
      residenceTime: "N/A",
      incomeSource: "Salary",
      maritalStatus: "N/A",
      relativesINOC: "0",
      bUPphone: "",
    },
    educationInfo: {
      currentSchoolName: "",
      highestLevel: "N/A",
      courseOfStudy: "",
      graduationYear: "",
      schoolAddress: "",
    },
    workInfo: {
      workUnit: company.name,
      industry: company.industry || "Employed",
      workAddress: company.address || "Company",
      companyAddress: company.address || "Company",
      LNDmarkCompany: company.name,
      workHours: "Full time",
      currentIncome: String(employee.eligibleAmount || ""),
      workContent: employee.jobTitle || "Employee",
    },
    emergncyContacts: {
      contact1: {
        name: company.contactPerson || `${company.name} HR`,
        phone: hrPhone,
        educationalLevel: "N/A",
        relationship: "Employer",
      },
      contact2: {
        name: company.name,
        phone: hrPhone,
        educationalLevel: "N/A",
        relationship: "Employer",
      },
      contact3: {
        name: company.name,
        phone: employee.phone,
        educationalLevel: "N/A",
        relationship: "Self",
      },
    },
    paymentMethods: [
      {
        method: employee.payoutNumber || employee.phone,
        operator: employee.payoutOperator || inferMobileOperator(employee.phone),
        email: employee.email || "",
        isVerified: true,
      },
    ],
    loan: {
      isApplied: false,
      loanStatus: "Not applied",
      paymentStatus: "Not paid",
      acumulatedOverDue: 0,
      loans: [],
    },
  });

  const savedUser = await user.save();
  employee.status = "onboarded";
  employee.onboardedAt = new Date();
  employee.userId = savedUser.userId;
  employee.customerId = savedUser._id;
  await employee.save();

  if (access) {
    access.userId = savedUser.userId;
    access.customerId = savedUser._id;
    access.accountType = "company";
    access.companyId = String(company._id);
    access.companyCode = company.companyCode;
    await access.save();
  }

  return savedUser;
};

const hasOpenCompanyLoan = (user = {}, globalLoans = []) => {
  const loans = (Array.isArray(globalLoans) && globalLoans.length
    ? globalLoans
    : user?.loan?.loans || []).filter(Boolean);
  return loans.some((loan) => {
    const status = String(loan.loanStatus || "");
    if (status === "Company Review" || status === "Review") return true;
    if (status === "Granted") return !isSettledCompanyLoan(loan);
    return false;
  });
};

const buildCompanyOffer = async (user = {}, systemConfig = {}, globalLoans = []) => {
  const employee = user.companyEmployeeId
    ? await CompanyEmployee.findById(user.companyEmployeeId).lean()
    : await CompanyEmployee.findOne({ userId: user.userId }).lean();
  const company = user.companyId
    ? await Company.findById(user.companyId).lean()
    : employee
    ? await Company.findById(employee.companyId).lean()
    : null;

  const maxAmount = toMoney(employee?.eligibleAmount || company?.defaultMaxAmount || 0);
  const interestRate = toNumber(
    employee?.interestRate,
    toNumber(company?.defaultInterestRate, 10)
  );
  const payroll = daysUntilPayroll(company?.payrollDay);
  const calculations = {
    interestRate,
    interestAmount: toMoney((maxAmount * interestRate) / 100),
    totalRepayment: toMoney(maxAmount + (maxAmount * interestRate) / 100),
  };
  const canApply =
    Boolean(user.isActive) &&
    employee?.isActive !== false &&
    employee?.standing !== "flagged" &&
    company?.status === "active" &&
    !Boolean(user.loan?.isApplied) &&
    !hasOpenCompanyLoan(user, globalLoans) &&
    maxAmount > 0;

  return {
    channel: "company",
    companyName: company?.name || "",
    companyCode: company?.companyCode || user.companyCode || "",
    twoStepApproval: company?.twoStepApproval !== false,
    standing: employee?.standing || "good",
    level: 1,
    levelLabel: "Company payroll",
    minAmount: maxAmount > 0 ? Math.min(50, maxAmount) : 0,
    maxAmount,
    defaultAmount: maxAmount,
    availableCredit: canApply ? maxAmount : 0,
    canApply,
    paymentMethods: Array.isArray(user.paymentMethods) && user.paymentMethods.length
      ? user.paymentMethods
      : [
          {
            method: employee?.payoutNumber || user.phone,
            operator: employee?.payoutOperator || inferMobileOperator(employee?.phone || user.phone),
            email: user.email || "",
            isVerified: true,
          },
        ],
    termOptions: [
      {
        key: "payroll",
        label: payroll.label,
        days: payroll.days,
        interestRate,
        dueDate: payroll.dueDate,
        ...calculations,
      },
    ],
  };
};

const applyCompanyLoan = async ({ user, amount, useLoan = "Payroll advance", gpsLocation = "" }) => {
  const employee = user.companyEmployeeId
    ? await CompanyEmployee.findById(user.companyEmployeeId)
    : await CompanyEmployee.findOne({ userId: user.userId });
  const company = employee
    ? await Company.findById(employee.companyId)
    : user.companyId
    ? await Company.findById(user.companyId)
    : null;

  if (!employee || !company) {
    return { success: false, message: "Company employee profile was not found." };
  }

  if (company.status !== "active") {
    return { success: false, message: "This company is not active for loans." };
  }

  if (!employee.isActive || employee.standing === "flagged") {
    return {
      success: false,
      message: "You are not in good standing with your company. Contact HR.",
    };
  }

  if (!user.isActive) {
    return { success: false, message: "You are not eligible for loans, please contact support." };
  }

  const existingLoans = await Loans.find({ userId: user.userId }).lean();
  if (user.loan?.isApplied || hasOpenCompanyLoan(user, existingLoans)) {
    return {
      success: false,
      message: "You already have a loan under review. Please be patient.",
    };
  }

  const requestedAmount = toMoney(amount || employee.eligibleAmount);
  const maxAmount = toMoney(employee.eligibleAmount);
  if (requestedAmount <= 0 || requestedAmount > maxAmount) {
    return {
      success: false,
      message: `Loan amount must be between 1 and ${maxAmount}.`,
    };
  }

  const interestRate = toNumber(employee.interestRate, toNumber(company.defaultInterestRate, 10));
  const payroll = daysUntilPayroll(company.payrollDay);
  const interestAmount = toMoney((requestedAmount * interestRate) / 100);
  const repaymentAmount = toMoney(requestedAmount + interestAmount);
  const generatedID = (await _generateString(6)).trim();
  const payoutMethod = employee.payoutNumber || user.phone;
  const payoutOperator = employee.payoutOperator || inferMobileOperator(employee.phone);

  const loans = {
    userId: user.userId,
    ID: generatedID,
    terms: "Company payroll",
    amount: String(requestedAmount),
    duration: payroll.label,
    interest: String(interestRate),
    repaymentAmount: String(repaymentAmount),
    usage: useLoan,
    paymentMethod: payoutMethod,
    paymentOperator: payoutOperator,
    whereHeard: "Company",
    facialRecog: user.userImage || "",
    dop: null,
    doa: new Date(),
    dod: null,
    dp: null,
    caseStatus: "Company Review",
    isNewLoan: true,
    loanStatus: "Company Review",
    paymentStatus: "Not paid",
    rvOfName: "",
    rvOfCom: "",
    contacts: user.contacts || [],
    gpsLocation,
    loanChannel: "company",
    companyId: String(company._id),
    companyCode: company.companyCode,
    companyName: company.name,
    employeeId: String(employee._id),
    companyApprovalStatus: "pending",
    adminApprovalStatus: company.twoStepApproval === false ? "skipped" : "pending",
  };

  const newLoan = [...(user.loan?.loans || []), loans];
  user.loan = {
    isApplied: true,
    loanStatus: "Company Review",
    paymentStatus: "Not paid",
    acumulatedOverDue: user.loan?.acumulatedOverDue || 0,
    loans: newLoan,
  };
  await user.save({ validateModifiedOnly: true });

  const savedUser = await User.findById(user._id);
  const created = (savedUser.loan?.loans || []).find((item) => item.ID === generatedID);
  loans.loanId = created?._id;
  await _saveLoan(loans);

  return {
    success: true,
    message: "Loan request sent to your company for review.",
    data: loans,
  };
};

const disburseCompanyLoan = async ({ loan, reviewerName = "", comment = "" }) => {
  const user = await User.findOne({ userId: loan.userId });
  const systemConfig = await getSystemConfig();
  const durationDays = Number.parseInt(String(loan.duration || "30").split(" ")[0], 10) || 30;

  let payoutResult = {
    success: false,
    pending: false,
    provider: systemConfig.disbursementGateway || systemConfig.activeChannel,
    channel: "",
    reference: loan.ID,
    message: "Loan approved and queued for manual disbursement.",
    raw: null,
  };

  if (systemConfig.disbursementMode === "automatic") {
    const selectedOperator = String(loan.paymentOperator || "").trim();
    const availablePaymentMethods = Array.isArray(user?.paymentMethods) ? user.paymentMethods : [];
    const recoveredPaymentMethod =
      availablePaymentMethods.find((item) => {
        const method = String(item?.method || "").trim();
        const itemOperator = String(item?.operator || "").trim().toLowerCase();
        if (!method || method.includes("@")) return false;
        if (!selectedOperator) return true;
        return itemOperator === selectedOperator.toLowerCase();
      }) ||
      availablePaymentMethods.find((item) => {
        const method = String(item?.method || "").trim();
        return method && !method.includes("@");
      }) ||
      null;

    if (!String(loan.paymentMethod || "").trim()) {
      loan.paymentMethod = String(
        recoveredPaymentMethod?.method || user?.phone || ""
      ).trim();
    }

    payoutResult = await processLoanDisbursement({
      loan,
      user,
      systemConfig,
      paymentMethodOverride: {
        method: String(loan.paymentMethod || recoveredPaymentMethod?.method || user?.phone || "").trim(),
        operator: String(
          loan.paymentOperator || recoveredPaymentMethod?.operator || selectedOperator || ""
        ).trim(),
        email: recoveredPaymentMethod?.email || user?.email || "",
        isVerified: Boolean(recoveredPaymentMethod?.isVerified),
      },
    });
  }

  const isAutoSuccess =
    systemConfig.disbursementMode === "automatic" && payoutResult.success;
  const dateOfDisbursement = isAutoSuccess ? new Date() : null;
  const dateOfPayment = isAutoSuccess ? await _getDatefromDays(durationDays) : null;

  const loanUpdate = {
    dod: dateOfDisbursement,
    dop: dateOfPayment,
    loanStatus: "Granted",
    rvOfName: reviewerName,
    rvOfCom: comment,
    caseStatus: "Colection",
    isDisbursed:
      systemConfig.disbursementMode === "automatic" ? payoutResult.success : false,
    disbursementMode: systemConfig.disbursementMode,
    disbursementProvider:
      systemConfig.disbursementMode === "automatic"
        ? payoutResult.provider
        : systemConfig.disbursementGateway || systemConfig.activeChannel,
    disbursementChannel:
      systemConfig.disbursementMode === "automatic"
        ? payoutResult.channel
        : "manual-queue",
    payoutStatus:
      systemConfig.disbursementMode === "automatic"
        ? payoutResult.success
          ? "success"
          : payoutResult.pending
          ? "pending"
          : "failed"
        : "pending-manual",
    payoutReference: payoutResult.reference || loan.ID,
    payoutMessage: payoutResult.message,
    adminApprovalStatus: "approved",
  };

  await Loans.updateOne({ _id: loan._id }, { $set: loanUpdate });
  await _grantLoan({
    ID: loan.ID,
    userId: loan.userId,
    ...loanUpdate,
  });

  return {
    success: true,
    payoutResult,
    loanUpdate,
    message:
      systemConfig.disbursementMode === "automatic"
        ? payoutResult.success
          ? "Loan approved and disbursed successfully."
          : payoutResult.pending
          ? `Loan approved and disbursement is pending: ${payoutResult.message}`
          : `Loan approved, but automatic disbursement failed: ${payoutResult.message}`
        : "Loan approved and moved to manual disbursement.",
  };
};

const approveCompanyLoanByHr = async ({ loanId, staff, comment = "" }) => {
  const loan = await findCompanyLoanByRef(loanId);

  if (!loan) {
    return { success: false, message: "Company loan was not found." };
  }

  if (String(loan.companyId) !== String(staff.companyId)) {
    return { success: false, message: "This loan does not belong to your company." };
  }

  if (loan.companyApprovalStatus === "approved" && loan.loanStatus !== "Company Review") {
    return { success: false, message: "This loan has already been approved by the company." };
  }

  const company = await Company.findById(loan.companyId);
  if (!company) {
    return { success: false, message: "Company was not found." };
  }

  const reviewerName = `${staff.firstName || ""} ${staff.lastName || ""}`.trim() || staff.email;
  const twoStep = company.twoStepApproval !== false;

  loan.companyApprovalStatus = "approved";
  loan.companyApprovedBy = reviewerName;
  loan.companyApprovedAt = new Date();
  loan.companyApprovalComment = comment;
  loan.rvOfName = reviewerName;
  loan.rvOfCom = comment;

  if (twoStep) {
    loan.loanStatus = "Review";
    loan.caseStatus = "Review";
    loan.adminApprovalStatus = "pending";
    await loan.save();
    await User.updateOne(
      { userId: loan.userId, "loan.loans.ID": loan.ID },
      {
        $set: {
          "loan.loanStatus": "Review",
          "loan.loans.$.loanStatus": "Review",
          "loan.loans.$.caseStatus": "Review",
          "loan.loans.$.companyApprovalStatus": "approved",
          "loan.loans.$.companyApprovedBy": reviewerName,
          "loan.loans.$.companyApprovedAt": loan.companyApprovedAt,
          "loan.loans.$.companyApprovalComment": comment,
          "loan.loans.$.rvOfName": reviewerName,
          "loan.loans.$.rvOfCom": comment,
          "loan.loans.$.adminApprovalStatus": "pending",
        },
      }
    );

    return {
      success: true,
      message: "Company approval recorded. Waiting for SpeedCash admin approval.",
      data: loan,
    };
  }

  await loan.save();
  const disbursed = await disburseCompanyLoan({
    loan,
    reviewerName,
    comment: comment || "Company auto-disbursement after HR approval",
  });

  return {
    success: disbursed.success,
    message: disbursed.message,
    data: { ...loan.toObject(), ...disbursed.loanUpdate },
  };
};

const approveCompanyLoanByAdmin = async ({ loanId, reviewerName = "admin", comment = "" }) => {
  const loan = await findCompanyLoanByRef(loanId);

  if (!loan) {
    return { success: false, message: "Company loan was not found." };
  }

  if (loan.companyApprovalStatus !== "approved") {
    return {
      success: false,
      message: "The company must approve this loan before admin approval.",
    };
  }

  if (loan.loanStatus === "Granted") {
    return { success: false, message: "This loan is already granted." };
  }

  const disbursed = await disburseCompanyLoan({
    loan,
    reviewerName,
    comment: comment || "Admin approval after company go-ahead",
  });

  return {
    success: disbursed.success,
    message: disbursed.message,
    data: disbursed.loanUpdate,
  };
};

const rejectCompanyLoan = async ({ loanId, reviewerName = "", comment = "", actor = "company" }) => {
  const loan = await findCompanyLoanByRef(loanId);

  if (!loan) {
    return { success: false, message: "Company loan was not found." };
  }

  const now = new Date();
  const isAdmin = actor === "admin";
  const companyFields = isAdmin
    ? { adminApprovalStatus: "rejected" }
    : {
        companyApprovalStatus: "rejected",
        companyApprovedBy: reviewerName,
        companyApprovedAt: now,
        companyApprovalComment: comment,
      };
  const embeddedCompanyFields = isAdmin
    ? { "loan.loans.$.adminApprovalStatus": "rejected" }
    : {
        "loan.loans.$.companyApprovalStatus": "rejected",
        "loan.loans.$.companyApprovedBy": reviewerName,
        "loan.loans.$.companyApprovedAt": now,
        "loan.loans.$.companyApprovalComment": comment,
      };

  await Loans.updateOne(
    { _id: loan._id },
    {
      $set: {
        loanStatus: "Rejected",
        caseStatus: "Rejected",
        rvOfName: reviewerName,
        rvOfCom: comment,
        ...companyFields,
      },
    }
  );

  await User.updateOne(
    { userId: loan.userId, "loan.loans.ID": loan.ID },
    {
      $set: {
        "loan.isApplied": false,
        "loan.loanStatus": "Rejected",
        "loan.loans.$.loanStatus": "Rejected",
        "loan.loans.$.caseStatus": "Rejected",
        "loan.loans.$.rvOfName": reviewerName,
        "loan.loans.$.rvOfCom": comment,
        "loan.loans.$.isNewLoan": false,
        ...embeddedCompanyFields,
      },
    }
  );

  return {
    success: true,
    message: "Loan rejected.",
  };
};

const SETTLED_PAYMENT_STATUSES = ["Paid", "Payed"];
const isSettledCompanyLoan = (loan = {}) =>
  SETTLED_PAYMENT_STATUSES.includes(String(loan.paymentStatus || "").trim()) ||
  (toMoney(loan.repaymentAmount || 0) > 0 &&
    toMoney(loan.amountPaid || 0) + 0.009 >= toMoney(loan.repaymentAmount || 0));

const isOverdueCompanyLoan = (loan = {}) => {
  if (String(loan.loanStatus || "") !== "Granted" || isSettledCompanyLoan(loan)) return false;
  if (!loan.dop) return false;
  const due = new Date(loan.dop);
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
};

const lastMonthBuckets = (count = 6) => {
  const now = new Date();
  const buckets = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    buckets.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleString("en", { month: "short" }),
      year: date.getFullYear(),
    });
  }
  return buckets;
};

const monthKeyFromDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const emptyMoneyTotals = () => ({
  disbursed: 0,
  collected: 0,
  expected: 0,
  outstanding: 0,
  applications: 0,
  granted: 0,
  rejected: 0,
  pendingCompany: 0,
  pendingAdmin: 0,
  overdue: 0,
});

const addLoanToTotals = (totals, loan = {}) => {
  const amount = toMoney(loan.amount);
  const expected = toMoney(loan.repaymentAmount);
  const collected = toMoney(loan.amountPaid);
  totals.applications += 1;
  if (loan.companyApprovalStatus === "pending") totals.pendingCompany += 1;
  if (loan.companyApprovalStatus === "approved" && loan.adminApprovalStatus === "pending") {
    totals.pendingAdmin += 1;
  }
  if (loan.loanStatus === "Rejected") totals.rejected += 1;
  if (loan.loanStatus === "Granted") {
    totals.granted += 1;
    totals.disbursed += amount;
    totals.expected += expected;
    totals.collected += collected;
    totals.outstanding += Math.max(expected - collected, 0);
    if (isOverdueCompanyLoan(loan)) totals.overdue += 1;
  }
  return totals;
};

const rate = (part, whole) =>
  whole > 0 ? Number.parseFloat(((part / whole) * 100).toFixed(1)) : 0;

const buildCompanySnapshot = (company, employees = [], loans = []) => {
  const totals = emptyMoneyTotals();
  loans.forEach((loan) => addLoanToTotals(totals, loan));
  const creditLimit = employees.reduce((sum, item) => sum + toMoney(item.eligibleAmount), 0);
  const onboarded = employees.filter((item) => item.status === "onboarded").length;
  const flagged = employees.filter((item) => item.standing === "flagged" || item.isActive === false).length;

  return {
    ...publicCompany(company),
    employeeCount: employees.length,
    onboardedCount: onboarded,
    enrolledCount: Math.max(employees.length - onboarded, 0),
    flaggedCount: flagged,
    loanCount: loans.length,
    pendingCompanyApprovals: totals.pendingCompany,
    pendingAdminApprovals: totals.pendingAdmin,
    grantedCount: totals.granted,
    rejectedCount: totals.rejected,
    overdueCount: totals.overdue,
    creditLimit: toMoney(creditLimit),
    disbursed: toMoney(totals.disbursed),
    collected: toMoney(totals.collected),
    expected: toMoney(totals.expected),
    outstanding: toMoney(totals.outstanding),
    repaymentRate: rate(totals.collected, totals.expected),
    utilization: rate(totals.outstanding, creditLimit),
    activationRate: rate(onboarded, employees.length),
  };
};

const buildTrendSeries = (loans = [], months = 6) => {
  const buckets = lastMonthBuckets(months);
  const byKey = Object.fromEntries(
    buckets.map((item) => [
      item.key,
      { applications: 0, disbursed: 0, collected: 0, granted: 0 },
    ])
  );

  loans.forEach((loan) => {
    const applyKey = monthKeyFromDate(loan.doa);
    if (byKey[applyKey]) {
      byKey[applyKey].applications += 1;
    }
    if (loan.loanStatus === "Granted") {
      const disburseKey = monthKeyFromDate(loan.dod || loan.doa);
      if (byKey[disburseKey]) {
        byKey[disburseKey].disbursed += toMoney(loan.amount);
        byKey[disburseKey].granted += 1;
      }
      const collectKey = monthKeyFromDate(loan.dp || loan.dod || loan.doa);
      if (byKey[collectKey]) {
        byKey[collectKey].collected += toMoney(loan.amountPaid);
      }
    }
  });

  return buckets.map((item) => ({
    ...item,
    ...byKey[item.key],
    disbursed: toMoney(byKey[item.key].disbursed),
    collected: toMoney(byKey[item.key].collected),
  }));
};

const buildCompanyAnalytics = async ({ companyId = "" } = {}) => {
  const companyQuery = companyId ? { _id: companyId } : {};
  const companies = await Company.find(companyQuery).sort({ createdAt: -1 }).lean();
  const employeeQuery = companyId ? { companyId } : {};
  const loanQuery = {
    loanChannel: "company",
    ...(companyId ? { companyId: String(companyId) } : {}),
  };
  const [employees, loans] = await Promise.all([
    CompanyEmployee.find(employeeQuery).lean(),
    Loans.find(loanQuery).lean(),
  ]);

  const employeesByCompany = new Map();
  employees.forEach((item) => {
    const key = String(item.companyId);
    const list = employeesByCompany.get(key) || [];
    list.push(item);
    employeesByCompany.set(key, list);
  });

  const loansByCompany = new Map();
  loans.forEach((item) => {
    const key = String(item.companyId || "");
    const list = loansByCompany.get(key) || [];
    list.push(item);
    loansByCompany.set(key, list);
  });

  const comparison = companies.map((company) =>
    buildCompanySnapshot(
      company,
      employeesByCompany.get(String(company._id)) || [],
      loansByCompany.get(String(company._id)) || []
    )
  );

  const totals = comparison.reduce(
    (acc, item) => {
      acc.companies += 1;
      acc.activeCompanies += item.status === "active" ? 1 : 0;
      acc.employees += item.employeeCount;
      acc.onboarded += item.onboardedCount;
      acc.enrolled += item.enrolledCount;
      acc.loans += item.loanCount;
      acc.granted += item.grantedCount;
      acc.rejected += item.rejectedCount;
      acc.overdue += item.overdueCount;
      acc.pendingCompany += item.pendingCompanyApprovals;
      acc.pendingAdmin += item.pendingAdminApprovals;
      acc.disbursed += item.disbursed;
      acc.collected += item.collected;
      acc.expected += item.expected;
      acc.outstanding += item.outstanding;
      acc.creditLimit += item.creditLimit;
      return acc;
    },
    {
      companies: 0,
      activeCompanies: 0,
      employees: 0,
      onboarded: 0,
      enrolled: 0,
      loans: 0,
      granted: 0,
      rejected: 0,
      overdue: 0,
      pendingCompany: 0,
      pendingAdmin: 0,
      disbursed: 0,
      collected: 0,
      expected: 0,
      outstanding: 0,
      creditLimit: 0,
    }
  );

  const departmentMix = {};
  employees.forEach((item) => {
    const label = sanitize(item.department) || "Unassigned";
    departmentMix[label] = (departmentMix[label] || 0) + 1;
  });

  return {
    totals: {
      ...totals,
      disbursed: toMoney(totals.disbursed),
      collected: toMoney(totals.collected),
      expected: toMoney(totals.expected),
      outstanding: toMoney(totals.outstanding),
      creditLimit: toMoney(totals.creditLimit),
      repaymentRate: rate(totals.collected, totals.expected),
      utilization: rate(totals.outstanding, totals.creditLimit),
      activationRate: rate(totals.onboarded, totals.employees),
    },
    trend: buildTrendSeries(loans, 6),
    statusMix: [
      { label: "Waiting for company", value: totals.pendingCompany, color: "#f59e0b" },
      { label: "Waiting for SpeedCash", value: totals.pendingAdmin, color: "#38bdf8" },
      { label: "Granted", value: totals.granted, color: "#10b981" },
      { label: "Rejected", value: totals.rejected, color: "#f43f5e" },
      { label: "Overdue", value: totals.overdue, color: "#ea580c" },
    ].filter((item) => item.value > 0),
    onboardingMix: [
      { label: "Self onboarded", value: totals.onboarded, color: "#10b981" },
      { label: "Loaded, not active", value: totals.enrolled, color: "#38bdf8" },
    ].filter((item) => item.value > 0),
    departmentMix: Object.entries(departmentMix)
      .map(([label, value], index) => ({
        label,
        value,
        color: ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#ea580c", "#06b6d4"][index % 6],
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6),
    comparison,
    topCompanies: [...comparison]
      .sort((a, b) => b.disbursed - a.disbursed)
      .slice(0, 8),
  };
};

const summarizeCompany = async (company) => {
  const companyId = company._id;
  const [employeeCount, onboardedCount, loanCount, pendingCompany, pendingAdmin] =
    await Promise.all([
      CompanyEmployee.countDocuments({ companyId }),
      CompanyEmployee.countDocuments({ companyId, status: "onboarded" }),
      Loans.countDocuments({ companyId: String(companyId), loanChannel: "company" }),
      Loans.countDocuments({
        companyId: String(companyId),
        loanChannel: "company",
        companyApprovalStatus: "pending",
      }),
      Loans.countDocuments({
        companyId: String(companyId),
        loanChannel: "company",
        companyApprovalStatus: "approved",
        adminApprovalStatus: "pending",
      }),
    ]);

  return {
    ...publicCompany(company),
    employeeCount,
    onboardedCount,
    enrolledCount: Math.max(employeeCount - onboardedCount, 0),
    loanCount,
    pendingCompanyApprovals: pendingCompany,
    pendingAdminApprovals: pendingAdmin,
  };
};

module.exports = {
  sanitize,
  sanitizeUpper,
  normalizeIdNumber,
  normalizeDob,
  normalizePhoneKey,
  phoneCandidates,
  generateCompanyCode,
  daysUntilPayroll,
  publicCompany,
  publicEmployee,
  publicStaff,
  buildEmployeePayload,
  findMatchingEmployee,
  createCompanyUserFromEmployee,
  buildCompanyOffer,
  applyCompanyLoan,
  approveCompanyLoanByHr,
  approveCompanyLoanByAdmin,
  rejectCompanyLoan,
  disburseCompanyLoan,
  summarizeCompany,
  buildCompanyAnalytics,
  isSettledCompanyLoan,
  Company,
  CompanyEmployee,
  CompanyStaff,
  toMoney,
  toNumber,
  _encrypt,
  _decrypt,
};
