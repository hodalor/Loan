import React from "react";
import SimpleDataTable from "../../../components/tables/SimpleDataTable";
import { GlobalContext } from "../../../libs/context/globalContext";
import {
  _createCompany,
  _createCompanyStaff,
  _getCompanies,
  _getCompany,
  _updateCompany,
  _updateCompanyStaff,
} from "../../../handlers/companies";
import {
  Field,
  ModalShell,
  SummaryTile,
  inputClassName,
  statusBadge,
} from "../shared";

const emptyForm = {
  name: "",
  email: "",
  phone: "",
  address: "",
  industry: "",
  contactPerson: "",
  defaultInterestRate: "10",
  defaultMaxAmount: "",
  payrollDay: "",
  twoStepApproval: true,
  notes: "",
  hrFirstName: "",
  hrLastName: "",
  hrEmail: "",
  hrPhone: "",
  hrPassword: "",
};

const emptyStaff = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  password: "",
  role: "hr",
};

export default function AllCompanies() {
  const { setAlerts, _hasAccess } = React.useContext(GlobalContext);
  const canManage = _hasAccess("action:company:manage") || _hasAccess("nav:/companies");
  const [companies, setCompanies] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState(emptyForm);
  const [detail, setDetail] = React.useState(null);
  const [companyEditing, setCompanyEditing] = React.useState(false);
  const [companyForm, setCompanyForm] = React.useState(emptyForm);
  const [staffForm, setStaffForm] = React.useState(emptyStaff);
  const [staffModal, setStaffModal] = React.useState(null);
  const [staffEditing, setStaffEditing] = React.useState(false);
  const [showStaffPassword, setShowStaffPassword] = React.useState(false);

  const notify = React.useCallback(
    (type, msg) => setAlerts((current) => ({ ...current, open: true, type, msg })),
    [setAlerts]
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    const response = await _getCompanies();
    setLoading(false);
    if (response.success === 0) {
      notify("error", response.message || "Could not load companies.");
      return;
    }
    setCompanies(Array.isArray(response.data) ? response.data : []);
  }, [notify]);

  React.useEffect(() => {
    load();
  }, [load]);

  const rows = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return companies
      .filter((item) => {
        if (!needle) return true;
        return [item.name, item.companyCode, item.email, item.phone]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .map((item, index) => ({ ...item, id: item.id || index }));
  }, [companies, query]);

  const handleSave = async () => {
    if (!form.name.trim()) {
      notify("error", "Company name is required.");
      return;
    }
    setSaving(true);
    const response = await _createCompany({
      ...form,
      defaultInterestRate: Number(form.defaultInterestRate || 10),
      defaultMaxAmount: Number(form.defaultMaxAmount || 0),
      payrollDay: Number(form.payrollDay || 0),
    });
    setSaving(false);
    if (response.success === 0) {
      notify("error", response.message || "Could not onboard company.");
      return;
    }
    notify("success", "Company onboarded. Share the company code with employees.");
    setModalOpen(false);
    setForm(emptyForm);
    load();
  };

  const toggleStatus = async (row) => {
    const nextStatus = row.status === "active" ? "suspended" : "active";
    const response = await _updateCompany(row.id, { status: nextStatus });
    if (response.success === 0) {
      notify("error", response.message || "Could not update company.");
      return;
    }
    notify("success", `Company ${nextStatus}.`);
    load();
  };

  const openCompany = async (row) => {
    const response = await _getCompany(row.id);
    if (response.success === 0) {
      notify("error", response.message || "Could not load company.");
      return;
    }
    const company = response.data?.company || {};
    setDetail(response.data);
    setCompanyForm({
      ...emptyForm,
      name: company.name || "",
      email: company.email || "",
      phone: company.phone || "",
      address: company.address || "",
      industry: company.industry || "",
      contactPerson: company.contactPerson || "",
      defaultInterestRate: String(company.defaultInterestRate ?? 10),
      defaultMaxAmount: String(company.defaultMaxAmount || ""),
      payrollDay: String(company.payrollDay || 0),
      twoStepApproval: company.twoStepApproval !== false,
      notes: company.notes || "",
    });
    setCompanyEditing(false);
    setStaffModal(null);
    setStaffEditing(false);
    setStaffForm(emptyStaff);
  };

  const closeCompany = () => {
    setDetail(null);
    setCompanyEditing(false);
    setStaffModal(null);
    setStaffEditing(false);
  };

  const reloadDetail = async (companyId) => {
    const response = await _getCompany(companyId);
    if (response.success === 1) setDetail(response.data);
    load();
  };

  const handleSaveCompany = async () => {
    const companyId = detail?.company?.id;
    if (!companyId) return;
    setSaving(true);
    const response = await _updateCompany(companyId, {
      name: companyForm.name,
      email: companyForm.email,
      phone: companyForm.phone,
      address: companyForm.address,
      industry: companyForm.industry,
      contactPerson: companyForm.contactPerson,
      defaultInterestRate: Number(companyForm.defaultInterestRate || 10),
      defaultMaxAmount: Number(companyForm.defaultMaxAmount || 0),
      payrollDay: Number(companyForm.payrollDay || 0),
      twoStepApproval: companyForm.twoStepApproval,
      notes: companyForm.notes,
    });
    setSaving(false);
    notify(response.success === 1 ? "success" : "error", response.message || "Company updated.");
    if (response.success === 1) {
      setCompanyEditing(false);
      reloadDetail(companyId);
    }
  };

  const handleSaveStaff = async () => {
    const companyId = detail?.company?.id;
    if (!companyId) return;
    setSaving(true);
    let response;
    if (staffModal === "add") {
      response = await _createCompanyStaff(companyId, staffForm);
    } else {
      const payload = { ...staffForm };
      if (!payload.password) delete payload.password;
      response = await _updateCompanyStaff(staffModal.id, payload);
    }
    setSaving(false);
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) {
      setStaffModal(null);
      setStaffEditing(false);
      setStaffForm(emptyStaff);
      reloadDetail(companyId);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-600">
              Company lending
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">All Companies</h1>
            <p className="mt-1 text-sm text-slate-500">
              Onboard employers, issue a company code, and keep payroll loans separate from
              individual applications. HR teams log in at the customer site{" "}
              <strong>/companies</strong> — they never use this admin workspace.
            </p>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-500/20"
            >
              Onboard company
            </button>
          ) : null}
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryTile label="Companies" value={companies.length} />
          <SummaryTile
            label="Active"
            value={companies.filter((item) => item.status === "active").length}
            tone="success"
          />
          <SummaryTile
            label="Employees enrolled"
            value={companies.reduce((sum, item) => sum + (item.employeeCount || 0), 0)}
          />
          <SummaryTile
            label="Pending admin approvals"
            value={companies.reduce((sum, item) => sum + (item.pendingAdminApprovals || 0), 0)}
            tone="warning"
          />
        </div>

        <input
          className={`${inputClassName} mb-4 max-w-md`}
          placeholder="Search name, code, email or phone"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        <SimpleDataTable
          loading={loading}
          rows={rows}
          emptyMessage="No companies onboarded yet."
          onRowClick={openCompany}
          columns={[
            { key: "companyCode", label: "Code", cellClassName: "font-semibold text-slate-900" },
            { key: "name", label: "Company" },
            { key: "contactPerson", label: "Contact" },
            { key: "phone", label: "Phone" },
            { key: "employeeCount", label: "Employees" },
            { key: "onboardedCount", label: "Self onboarded" },
            { key: "loanCount", label: "Loans" },
            {
              key: "twoStepApproval",
              label: "Two-step",
              render: (row) => (row.twoStepApproval ? "On" : "Off"),
            },
            {
              key: "status",
              label: "Status",
              render: (row) => (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleStatus(row);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(
                    row.status
                  )}`}
                >
                  {row.status}
                </button>
              ),
            },
          ]}
        />
      </div>

      {modalOpen ? (
        <ModalShell title="Onboard a company" onClose={() => setModalOpen(false)}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Company name">
              <input
                className={inputClassName}
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              />
            </Field>
            <Field label="Industry">
              <input
                className={inputClassName}
                value={form.industry}
                onChange={(event) =>
                  setForm((current) => ({ ...current, industry: event.target.value }))
                }
              />
            </Field>
            <Field label="Contact person">
              <input
                className={inputClassName}
                value={form.contactPerson}
                onChange={(event) =>
                  setForm((current) => ({ ...current, contactPerson: event.target.value }))
                }
              />
            </Field>
            <Field label="Phone">
              <input
                className={inputClassName}
                value={form.phone}
                onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
              />
            </Field>
            <Field label="Email">
              <input
                className={inputClassName}
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              />
            </Field>
            <Field label="Address">
              <input
                className={inputClassName}
                value={form.address}
                onChange={(event) =>
                  setForm((current) => ({ ...current, address: event.target.value }))
                }
              />
            </Field>
            <Field label="Default interest %">
              <input
                className={inputClassName}
                type="number"
                value={form.defaultInterestRate}
                onChange={(event) =>
                  setForm((current) => ({ ...current, defaultInterestRate: event.target.value }))
                }
              />
            </Field>
            <Field label="Default max amount">
              <input
                className={inputClassName}
                type="number"
                value={form.defaultMaxAmount}
                onChange={(event) =>
                  setForm((current) => ({ ...current, defaultMaxAmount: event.target.value }))
                }
              />
            </Field>
            <Field label="Payroll day (0 = month end)">
              <input
                className={inputClassName}
                type="number"
                value={form.payrollDay}
                onChange={(event) =>
                  setForm((current) => ({ ...current, payrollDay: event.target.value }))
                }
              />
            </Field>
            <Field label="Two-step approval">
              <select
                className={inputClassName}
                value={form.twoStepApproval ? "yes" : "no"}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    twoStepApproval: event.target.value === "yes",
                  }))
                }
              >
                <option value="yes">On — company then SpeedCash</option>
                <option value="no">Off — company approval disburses</option>
              </select>
            </Field>
          </div>

          <div className="mt-5 rounded-2xl border border-orange-100 bg-orange-50/70 p-4">
            <p className="text-sm font-semibold text-orange-900">Optional HR login</p>
            <p className="mt-1 text-xs text-orange-800">
              Create the person who will enroll employees and approve company loans.
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <input
                className={inputClassName}
                placeholder="HR first name"
                value={form.hrFirstName}
                onChange={(event) =>
                  setForm((current) => ({ ...current, hrFirstName: event.target.value }))
                }
              />
              <input
                className={inputClassName}
                placeholder="HR last name"
                value={form.hrLastName}
                onChange={(event) =>
                  setForm((current) => ({ ...current, hrLastName: event.target.value }))
                }
              />
              <input
                className={inputClassName}
                placeholder="HR email"
                value={form.hrEmail}
                onChange={(event) =>
                  setForm((current) => ({ ...current, hrEmail: event.target.value }))
                }
              />
              <input
                className={inputClassName}
                placeholder="HR phone"
                value={form.hrPhone}
                onChange={(event) =>
                  setForm((current) => ({ ...current, hrPhone: event.target.value }))
                }
              />
              <input
                className={inputClassName}
                type="password"
                placeholder="HR password"
                value={form.hrPassword}
                onChange={(event) =>
                  setForm((current) => ({ ...current, hrPassword: event.target.value }))
                }
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              {saving ? "Saving..." : "Save company"}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {detail?.company ? (
        <ModalShell
          title={`${detail.company.name} (${detail.company.companyCode})`}
          onClose={closeCompany}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {[
              ["name", "Company name"],
              ["industry", "Industry"],
              ["contactPerson", "Contact person"],
              ["phone", "Phone"],
              ["email", "Email"],
              ["address", "Address"],
              ["defaultInterestRate", "Default interest %"],
              ["defaultMaxAmount", "Default max amount"],
              ["payrollDay", "Payroll day"],
            ].map(([key, label]) => (
              <Field key={key} label={label}>
                <input
                  className={inputClassName}
                  type={
                    ["defaultInterestRate", "defaultMaxAmount", "payrollDay"].includes(key)
                      ? "number"
                      : "text"
                  }
                  disabled={!companyEditing}
                  value={companyForm[key]}
                  onChange={(event) =>
                    setCompanyForm((current) => ({ ...current, [key]: event.target.value }))
                  }
                />
              </Field>
            ))}
            <Field label="Two-step approval">
              <select
                className={inputClassName}
                disabled={!companyEditing}
                value={companyForm.twoStepApproval ? "yes" : "no"}
                onChange={(event) =>
                  setCompanyForm((current) => ({
                    ...current,
                    twoStepApproval: event.target.value === "yes",
                  }))
                }
              >
                <option value="yes">On</option>
                <option value="no">Off</option>
              </select>
            </Field>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                if (companyEditing) handleSaveCompany();
                else setCompanyEditing(true);
              }}
              className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              {saving && companyEditing ? "Saving..." : companyEditing ? "Save" : "Edit"}
            </button>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Company users</h3>
              {canManage ? (
                <button
                  type="button"
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  onClick={() => {
                    setStaffForm(emptyStaff);
                    setStaffModal("add");
                    setStaffEditing(true);
                    setShowStaffPassword(false);
                  }}
                >
                  Add user
                </button>
              ) : null}
            </div>
            <div className="overflow-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="py-2">Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.staff || []).map((item) => (
                    <tr
                      key={item.id}
                      className="cursor-pointer border-t border-slate-100 hover:bg-orange-50/60"
                      onClick={() => {
                        setStaffForm({
                          firstName: item.firstName || "",
                          lastName: item.lastName || "",
                          email: item.email || "",
                          phone: item.phone || "",
                          password: "",
                          role: item.role || "hr",
                        });
                        setStaffModal(item);
                        setStaffEditing(false);
                        setShowStaffPassword(false);
                      }}
                    >
                      <td className="py-2 font-semibold">{item.fullName}</td>
                      <td>{item.email}</td>
                      <td>{item.role}</td>
                      <td>{item.isActive ? "Active" : "Inactive"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {staffModal ? (
            <div className="mt-5 rounded-2xl border border-orange-100 bg-orange-50/50 p-4">
              <p className="mb-3 text-sm font-semibold text-orange-900">
                {staffModal === "add" ? "New company user" : staffForm.email || "Edit user"}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {["firstName", "lastName", "email", "phone", "role", "password"].map((field) => (
                  <Field
                    key={field}
                    label={
                      field === "password" && staffModal !== "add" ? "Reset password" : field
                    }
                  >
                    {field === "role" ? (
                      <select
                        className={inputClassName}
                        disabled={staffModal !== "add" && !staffEditing}
                        value={staffForm.role}
                        onChange={(event) =>
                          setStaffForm((current) => ({ ...current, role: event.target.value }))
                        }
                      >
                        <option value="hr">HR</option>
                        <option value="admin">Admin</option>
                      </select>
                    ) : field === "password" ? (
                      <div className="relative">
                        <input
                          className={`${inputClassName} pr-16`}
                          type={showStaffPassword ? "text" : "password"}
                          disabled={staffModal !== "add" && !staffEditing}
                          placeholder={staffModal === "add" ? "Password" : "Leave blank to keep"}
                          value={staffForm.password}
                          onChange={(event) =>
                            setStaffForm((current) => ({
                              ...current,
                              password: event.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-orange-600"
                          onClick={() => setShowStaffPassword((current) => !current)}
                        >
                          {showStaffPassword ? "Hide" : "Show"}
                        </button>
                      </div>
                    ) : (
                      <input
                        className={inputClassName}
                        disabled={staffModal !== "add" && !staffEditing}
                        value={staffForm[field]}
                        onChange={(event) =>
                          setStaffForm((current) => ({ ...current, [field]: event.target.value }))
                        }
                      />
                    )}
                  </Field>
                ))}
              </div>
              <div className="mt-4 flex justify-end gap-3">
                <button
                  type="button"
                  className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold"
                  onClick={() => {
                    setStaffModal(null);
                    setStaffEditing(false);
                    setStaffForm(emptyStaff);
                  }}
                >
                  Cancel
                </button>
                {staffModal === "add" || staffEditing ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveStaff}
                    className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStaffEditing(true)}
                    className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
                  >
                    Edit
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </ModalShell>
      ) : null}
    </div>
  );
}
