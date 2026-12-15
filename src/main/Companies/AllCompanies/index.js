import React from "react";
import SimpleDataTable from "../../../components/tables/SimpleDataTable";
import { GlobalContext } from "../../../libs/context/globalContext";
import {
  _createCompany,
  _getCompanies,
  _updateCompany,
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

export default function AllCompanies() {
  const { setAlerts, _hasAccess } = React.useContext(GlobalContext);
  const canManage = _hasAccess("action:company:manage") || _hasAccess("nav:/companies");
  const [companies, setCompanies] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState(emptyForm);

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
                  onClick={() => toggleStatus(row)}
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
    </div>
  );
}
