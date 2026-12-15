const otpStore = new Map();
const VERIFIED_WINDOW_MS = 10 * 60 * 1000;
const OTP_WINDOW_MS = 5 * 60 * 1000;

const normalizeOtpPhone = (phone = "") => {
  const digits = String(phone || "").replace(/\D+/g, "");
  return digits.replace(/^0+/, "") || digits || String(phone || "").trim();
};

const buildKey = (phone, purpose = "signup") =>
  `${normalizeOtpPhone(phone)}:${purpose}`;

const generateOtp = () => `${Math.floor(100000 + Math.random() * 900000)}`;

const requestOtp = ({ phone, purpose = "signup" }) => {
  const code = generateOtp();
  const key = buildKey(phone, purpose);

  otpStore.set(key, {
    phone,
    purpose,
    code,
    expiresAt: Date.now() + OTP_WINDOW_MS,
    verifiedAt: null,
  });

  return {
    phone,
    purpose,
    code,
    expiresAt: Date.now() + OTP_WINDOW_MS,
  };
};

const verifyOtp = ({ phone, otp, purpose = "signup" }) => {
  const key = buildKey(phone, purpose);
  const entry = otpStore.get(key);

  if (!entry) {
    return { success: false, message: "OTP request not found. Please request a new code." };
  }

  if (entry.expiresAt < Date.now()) {
    otpStore.delete(key);
    return { success: false, message: "OTP expired. Please request a new code." };
  }

  if (entry.code !== otp) {
    return { success: false, message: "OTP code is not correct." };
  }

  otpStore.set(key, {
    ...entry,
    verifiedAt: Date.now(),
  });

  return { success: true };
};

const readVerifiedOtp = ({ phone, purpose = "signup" }) => {
  const key = buildKey(phone, purpose);
  const entry = otpStore.get(key);

  if (!entry || !entry.verifiedAt) {
    return { success: false, message: "OTP verification is required before setting a PIN." };
  }

  if (entry.verifiedAt + VERIFIED_WINDOW_MS < Date.now()) {
    otpStore.delete(key);
    return { success: false, message: "OTP verification expired. Please verify again." };
  }

  return { success: true, key };
};

const consumeVerifiedOtp = ({ phone, purpose = "signup" }) => {
  const result = readVerifiedOtp({ phone, purpose });
  if (!result.success) return result;
  otpStore.delete(result.key);
  return { success: true };
};

const consumeVerifiedOtpKey = (key) => {
  if (key) otpStore.delete(key);
};

module.exports = {
  requestOtp,
  verifyOtp,
  consumeVerifiedOtp,
  readVerifiedOtp,
  consumeVerifiedOtpKey,
};
