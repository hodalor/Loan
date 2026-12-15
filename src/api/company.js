const trimTrailingSlash = (value = "") => String(value || "").replace(/\/+$/, "");
const isLocalHost = () => {
  if (typeof window === "undefined") return false;
  return ["localhost", "127.0.0.1"].includes(window.location.hostname);
};
const hostedApiBase = "https://loan-htqt.onrender.com";
const configuredApiBase =
  process.env.REACT_APP_CUSTOMER_AUTH_BASEURL ||
  process.env.REACT_APP_API_BASE_URL ||
  process.env.REACT_APP_BASE_URL;
const API_ROOT = trimTrailingSlash(
  (configuredApiBase || (isLocalHost() ? "http://localhost:9000" : hostedApiBase)).replace(
    /\/users$/i,
    ""
  )
);

const request = async (path, { method = "POST", body, headers } = {}) => {
  try {
    const response = await fetch(`${API_ROOT}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(headers || {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return await response.json();
  } catch (error) {
    return {
      success: 0,
      message: "Unable to reach company service.",
    };
  }
};

export const matchCompanyEmployee = (payload) => request("/users/company/match", { body: payload });
export const requestCompanyOtp = (payload) =>
  request("/users/company/request-otp", { body: payload });
export const setCompanyPin = (payload) => request("/users/company/set-pin", { body: payload });
export const applyCompanyLoan = (payload) =>
  request("/users/company/apply-loan", { body: payload });

export const loginCompanyStaff = (payload) => request("/company/auth/login", { body: payload });
export const fetchCompanyPortal = (staffId) =>
  request(`/company/portal/summary?staffId=${encodeURIComponent(staffId)}`, {
    method: "GET",
    headers: { "x-company-staff-id": staffId },
  });
export const enrollCompanyEmployees = (staffId, payload) =>
  request("/company/employees", {
    body: { ...payload, staffId },
    headers: { "x-company-staff-id": staffId },
  });
export const updateCompanyEmployee = (staffId, employeeId, payload) =>
  request(`/company/employees/${employeeId}`, {
    method: "PATCH",
    body: { ...payload, staffId },
    headers: { "x-company-staff-id": staffId },
  });
export const createCompanyUser = (staffId, payload) =>
  request("/company/staff", {
    body: { ...payload, staffId },
    headers: { "x-company-staff-id": staffId },
  });
export const updateCompanyUser = (staffId, userId, payload) =>
  request(`/company/staff/${userId}`, {
    method: "PATCH",
    body: { ...payload, staffId },
    headers: { "x-company-staff-id": staffId },
  });
export const approveHrLoan = (staffId, loanId, comment = "") =>
  request(`/company/loans/${loanId}/approve`, {
    method: "PATCH",
    body: { staffId, comment },
    headers: { "x-company-staff-id": staffId },
  });
export const rejectHrLoan = (staffId, loanId, comment = "") =>
  request(`/company/loans/${loanId}/reject`, {
    method: "PATCH",
    body: { staffId, comment },
    headers: { "x-company-staff-id": staffId },
  });
