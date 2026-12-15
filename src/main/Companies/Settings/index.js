import React from "react";
import { GlobalContext } from "../../../libs/context/globalContext";
import {
  _createCompanyStaff,
  _getCompanies,
  _getCompany,
  _updateCompany,
} from "../../../handlers/companies";
import { Field, inputClassName, statusBadge } from "../shared";

export default function CompanySettings() {
  const { setAlerts, _hasAccess } = React.useContext(GlobalContext);
  const canManage = _hasAccess("action:company:manage") || _hasAccess("nav:/company-settings");
  const [companies, setCompanies] = React.useState([]);
  const [companyId, setCompanyId] = React.useState("");
  const [detail, setDetail] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [staffForm, setStaffForm] = React.useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
  });

  const notify = React.useCallback(
    (type, msg) => setAlerts((current) => ({ ...current, open: true, type, msg })),
    [setAlerts]
  );

  const loadCompanies = React.useCallback(async () => {
    const response = await _getCompanies();
    if (response.success === 1) {
      const list = Array.isArray(response.data) ? response.data : [];
      setCompanies(list);
      if (!companyId && list[0]?.id) setCompanyId(list[0].id);
    }
  }, [companyId]);

  const loadDetail = React.useCallback(async () => {
    if (!companyId) return;
    const response = await _getCompany(companyId);
    if (response.success === 0) {
      notify("error", response.message || "Could not load company.");
      return;
    }
    setDetail(response.data);
  }, [companyId, notify]);

  React.useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  React.useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const company = detail?.company || {};

  const updateField = (field, value) => {
    setDetail((current) => ({
      ...current,
      company: {
        ...current.company,
        [field]: value,
      },
    }));
  };

  const handleSave = async () => {
    if (!companyId) return;
    setSaving(true);
    const response = await _updateCompany(companyId, {
      name: company.name,
      email: company.email,
      phone: company.phone,
      address: company.address,
      industry: company.industry,
      contactPerson: company.contactPerson,
      twoStepApproval: company.twoStepApproval,
      defaultInterestRate: company.defaultInterestRate,
      defaultMaxAmount: company.defaultMaxAmount,
      payrollDay: company.payrollDay,
      notes: company.notes,
      status: company.status,
    });
    setSaving(false);
    notify(response.success === 1 ? "success" : "error", response.message || "Saved.");
    loadCompanies();
    loadDetail();
  };

  const handleAddStaff = async () => {
    if (!canManage) return;
    const response = await _createCompanyStaff(companyId, staffForm);
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) {
      setStaffForm({ firstName: "", lastName: "", email: "", phone: "", password: "" });
      loadDetail();
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-600">
          Company lending
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Company settings</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Turn two-step approval off when a trusted company should release funds as soon as HR
          confirms the employee is in good standing. Leave it on for company go-ahead plus
          SpeedCash approval. HR logs in at the customer website <strong>/companies</strong>, not
          this admin URL.
        </p>

        <select
          className={`${inputClassName} mt-5 max-w-lg`}
          value={companyId}
          onChange={(event) => setCompanyId(event.target.value)}
        >
          {companies.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.companyCode})
            </option>
          ))}
        </select>
      </div>

      {company.id ? (
        <>
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Approval mode</h2>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(company.status)}`}>
                {company.status}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => updateField("twoStepApproval", true)}
                className={`rounded-3xl border p-4 text-left ${
                  company.twoStepApproval
                    ? "border-orange-400 bg-orange-50"
                    : "border-slate-200"
                }`}
              >
                <p className="font-semibold">Two-step on</p>
                <p className="mt-1 text-sm text-slate-500">
                  HR approves, then SpeedCash approves, then money is sent.
                </p>
              </button>
              <button
                type="button"
                onClick={() => updateField("twoStepApproval", false)}
                className={`rounded-3xl border p-4 text-left ${
                  !company.twoStepApproval
                    ? "border-orange-400 bg-orange-50"
                    : "border-slate-200"
                }`}
              >
                <p className="font-semibold">Two-step off</p>
                <p className="mt-1 text-sm text-slate-500">
                  When HR approves, the loan is disbursed immediately.
                </p>
              </button>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <Field label="Company name">
                <input
                  className={inputClassName}
                  value={company.name || ""}
                  onChange={(event) => updateField("name", event.target.value)}
                />
              </Field>
              <Field label="Company code">
                <input className={inputClassName} value={company.companyCode || ""} disabled />
              </Field>
              <Field label="Default interest %">
                <input
                  className={inputClassName}
                  type="number"
                  value={company.defaultInterestRate || ""}
                  onChange={(event) => updateField("defaultInterestRate", event.target.value)}
                />
              </Field>
              <Field label="Default max amount">
                <input
                  className={inputClassName}
                  type="number"
                  value={company.defaultMaxAmount || ""}
                  onChange={(event) => updateField("defaultMaxAmount", event.target.value)}
                />
              </Field>
              <Field label="Payroll day (0 = month end)">
                <input
                  className={inputClassName}
                  type="number"
                  value={company.payrollDay || 0}
                  onChange={(event) => updateField("payrollDay", event.target.value)}
                />
              </Field>
              <Field label="Contact person">
                <input
                  className={inputClassName}
                  value={company.contactPerson || ""}
                  onChange={(event) => updateField("contactPerson", event.target.value)}
                />
              </Field>
            </div>
            {canManage ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="mt-5 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                {saving ? "Saving..." : "Save settings"}
              </button>
            ) : null}
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="text-lg font-semibold">HR access</h2>
            <p className="mt-1 text-sm text-slate-500">
              These accounts log into the company portal to enroll staff and approve loans.
            </p>
            <div className="mt-4 overflow-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="py-2">Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.staff || []).map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="py-2 font-semibold">{item.fullName}</td>
                      <td>{item.email}</td>
                      <td>{item.phone}</td>
                      <td>{item.role}</td>
                      <td>{item.isActive ? "Active" : "Inactive"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canManage ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                {["firstName", "lastName", "email", "phone", "password"].map((field) => (
                  <input
                    key={field}
                    className={inputClassName}
                    type={field === "password" ? "password" : "text"}
                    placeholder={field}
                    value={staffForm[field]}
                    onChange={(event) =>
                      setStaffForm((current) => ({ ...current, [field]: event.target.value }))
                    }
                  />
                ))}
                <button
                  type="button"
                  onClick={handleAddStaff}
                  className="h-11 rounded-2xl border border-slate-200 text-sm font-semibold"
                >
                  Add HR user
                </button>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
