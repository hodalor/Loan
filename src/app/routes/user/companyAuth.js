const express = require("express");
const CustomerAccess = require("../../models/customerAccess");
const User = require("../../models/users");
const { _encrypt } = require("../../../libs/encrypt");
const { getSystemConfig } = require("../../services/systemConfig");
const {
  requestOtp,
  readVerifiedOtp,
  consumeVerifiedOtpKey,
} = require("../../services/customerAuth");
const { verifyFirebasePhoneToken } = require("../../services/customerAuth/firebase");
const {
  findMatchingEmployee,
  createCompanyUserFromEmployee,
  applyCompanyLoan,
  buildCompanyOffer,
  publicCompany,
  publicEmployee,
} = require("../../services/company");
const Loans = require("../../models/loans");

const router = express.Router();

const sanitizePhone = (value = "") => String(value || "").trim();

router.post("/company/match", async (req, res) => {
  try {
    const result = await findMatchingEmployee({
      companyCode: req.body?.companyCode,
      idNumber: req.body?.idNumber,
      dob: req.body?.dob,
      phone: req.body?.phone,
    });

    if (!result.success) {
      return res.status(400).json({
        success: 0,
        message: result.message,
      });
    }

    return res.status(200).json({
      success: 1,
      message: "Employee record matched. Set a PIN to finish onboarding.",
      data: {
        company: publicCompany(result.company),
        employee: publicEmployee(result.employee),
        alreadyOnboarded: result.employee.status === "onboarded",
        phone: result.employee.phone,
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

router.post("/company/request-otp", async (req, res) => {
  try {
    const result = await findMatchingEmployee({
      companyCode: req.body?.companyCode,
      idNumber: req.body?.idNumber,
      dob: req.body?.dob,
      phone: req.body?.phone,
    });

    if (!result.success) {
      return res.status(400).json({
        success: 0,
        message: result.message,
      });
    }

    const systemConfig = await getSystemConfig();
    const phone = result.employee.phone;

    if (systemConfig.authVerification?.otpMode === "real") {
      return res.status(200).json({
        success: 1,
        message: "Verify this phone number with the SMS code, then set a PIN.",
        data: {
          phone,
          otpMode: "real",
        },
      });
    }

    const otp = requestOtp({ phone, purpose: "company-join" });
    return res.status(200).json({
      success: 1,
      message: `OTP sent. Demo code: ${otp.code}`,
      data: {
        phone,
        otpMode: "demo",
        demoOtp: otp.code,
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

router.post("/company/set-pin", async (req, res) => {
  try {
    const pin = sanitizePhone(req.body?.pin);
    if (!/^\d{4}$/.test(pin)) {
      return res.status(400).json({
        success: 0,
        message: "A valid 4-digit PIN is required.",
      });
    }

    const matched = await findMatchingEmployee({
      companyCode: req.body?.companyCode,
      idNumber: req.body?.idNumber,
      dob: req.body?.dob,
      phone: req.body?.phone,
    });

    if (!matched.success) {
      return res.status(400).json({
        success: 0,
        message: matched.message,
      });
    }

    const phone = matched.employee.phone;
    const systemConfig = await getSystemConfig();
    let verification = null;

    if (systemConfig.authVerification?.otpMode === "real") {
      verification = await verifyFirebasePhoneToken({
        idToken: req.body?.firebaseIdToken,
        phone,
        firebaseWebConfig: systemConfig.authVerification?.firebaseWebConfig,
      });
    } else {
      const otpPhones = [...new Set([req.body?.phone, phone].filter(Boolean))];
      const purposes = ["company-join", "signup"];
      for (const otpPhone of otpPhones) {
        for (const purpose of purposes) {
          verification = readVerifiedOtp({ phone: otpPhone, purpose });
          if (verification?.success) break;
        }
        if (verification?.success) break;
      }
    }

    if (!verification?.success) {
      return res.status(400).json({
        success: 0,
        message: verification?.message || "Phone verification is required before setting a PIN.",
      });
    }

    const encryptedPin = await _encrypt(pin);
    const access = await CustomerAccess.findOneAndUpdate(
      { phone },
      {
        $set: {
          phone,
          pin: encryptedPin,
          isPinSet: true,
          accountType: "company",
          companyId: String(matched.company._id),
          companyCode: matched.company.companyCode,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    const user = await createCompanyUserFromEmployee({
      company: matched.company,
      employee: matched.employee,
      access,
    });

    consumeVerifiedOtpKey(verification.key);

    return res.status(200).json({
      success: 1,
      message: "Company account ready. You can now log in.",
      data: {
        phone: access.phone,
        userId: user.userId,
        hasProfile: true,
        accountType: "company",
        company: publicCompany(matched.company),
        employee: publicEmployee(matched.employee),
        customer: user,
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

router.post("/company/apply-loan", async (req, res) => {
  try {
    const phone = sanitizePhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({
        success: 0,
        message: "Phone number is required.",
      });
    }

    const user = await User.findOne({ phone });
    if (!user || user.accountType !== "company") {
      return res.status(404).json({
        success: 0,
        message: "Company employee profile was not found.",
      });
    }

    const result = await applyCompanyLoan({
      user,
      amount: req.body?.amount,
      useLoan: req.body?.useLoan || "Payroll advance",
      gpsLocation: req.body?.gpsLocation || "",
    });

    if (!result.success) {
      return res.status(400).json({
        success: 0,
        message: result.message || "Could not submit the loan application.",
      });
    }

    const refreshedUser = await User.findById(user._id).lean();
    const globalLoans = await Loans.find({ userId: user.userId }).lean();
    const systemConfig = await getSystemConfig();

    return res.status(200).json({
      success: 1,
      message: result.message,
      data: {
        loan: result.data,
        offer: await buildCompanyOffer(refreshedUser, systemConfig, globalLoans),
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

module.exports = router;
