import { adminBaseUrl } from "../libs/endpoints";
import getAuditActor from "./utils/auditActor";

const request = async (path, { method = "GET", body } = {}) => {
  try {
    const reqs = await fetch(`${adminBaseUrl}${path.replace(/^\//, "")}`, {
      method,
      headers: {
        Accept: "application/json",
        "Content-type": "application/json",
      },
      body: body ? JSON.stringify({ ...body, auditActor: getAuditActor() }) : undefined,
    });
    return await reqs.json();
  } catch (error) {
    console.log(error);
    return {
      success: 0,
      message: "Something went wrong, please check your internet connection!",
    };
  }
};

export const _getCompanyAnalytics = (query = {}) => {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== "")
  );
  return request(`company-analytics${params.toString() ? `?${params}` : ""}`);
};
export const _getCompanies = () => request("companies");
export const _getCompany = (id) => request(`companies/${id}`);
export const _createCompany = (body) => request("companies", { method: "POST", body });
export const _updateCompany = (id, body) =>
  request(`companies/${id}`, { method: "PATCH", body });
export const _createCompanyStaff = (companyId, body) =>
  request(`companies/${companyId}/staff`, { method: "POST", body });
export const _updateCompanyStaff = (staffId, body) =>
  request(`company-staff/${staffId}`, { method: "PATCH", body });
export const _getCompanyEmployees = (query = {}) => {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== "")
  );
  return request(`company-employees${params.toString() ? `?${params}` : ""}`);
};
export const _enrollCompanyEmployees = (companyId, body) =>
  request(`companies/${companyId}/employees`, { method: "POST", body });
export const _updateCompanyEmployee = (employeeId, body) =>
  request(`company-employees/${employeeId}`, { method: "PATCH", body });
export const _getCompanyLoans = (query = {}) => {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== "")
  );
  return request(`company-loans${params.toString() ? `?${params}` : ""}`);
};
export const _approveCompanyLoan = (id, body = {}) =>
  request(`company-loans/${id}/approve`, { method: "PATCH", body });
export const _rejectCompanyLoan = (id, body = {}) =>
  request(`company-loans/${id}/reject`, { method: "PATCH", body });
