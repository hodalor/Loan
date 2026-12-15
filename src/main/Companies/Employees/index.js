import React from "react";
import SimpleDataTable from "../../../components/tables/SimpleDataTable";
import { GlobalContext } from "../../../libs/context/globalContext";
import {
  _enrollCompanyEmployees,
  _getCompanies,
  _getCompanyEmployees,
  _updateCompanyEmployee,
} from "../../../handlers/companies";
import {
  Field,
  ModalShell,
  SummaryTile,
  inputClassName,
  statusBadge,
} from "../shared";

const emptyEmployee = {
  firstName: "",
  lastName: "",
  middleName: "",
  idNumber: "",
  dob: "",
  phone: "",
  email: "",
  jobTitle: "",
  department: "",
  eligibleAmount: "",
  interestRate: "",
  payoutNumber: "",
  payoutOperator: "",
  standing: "good",
};

export default function CompanyEmployees() {
  const { setAlerts, _hasAccess } = React.useContext(GlobalContext);
  const canManage = _hasAccess("action:company:employees") || _hasAccess("nav:/company-employees");
  const [companies, setCompanies] = React.useState([]);
  const [employees, setEmployees] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [companyId, setCompanyId] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [form, setForm] = React.useState(emptyEmployee);
  const [saving, setSaving] = React.useState(false);

  const notify = React.useCallback(
    (type, msg) => setAlerts((current) => ({ ...current, open: true, type, msg })),
    [setAlerts]
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    const [companyResp, employeeResp] = await Promise.all([
      _getCompanies(),
      _getCompanyEmployees({
        companyId,
        status: statusFilter,
      }),
    ]);
    setLoading(false);
    if (companyResp.success === 1) {
      setCompanies(Array.isArray(companyResp.data) ? companyResp.data : []);
    }
    if (employeeResp.success === 0) {
      notify("error", employeeResp.message || "Could not load employees.");
      return;
    }
    setEmployees(Array.isArray(employeeResp.data) ? employeeResp.data : []);
  }, [companyId, statusFilter, notify]);

  React.useEffect(() => {
    load();
  }, [load]);

  const rows = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return employees
      .filter((item) => {
        if (!needle) return true;
        return [item.fullName, item.idNumber, item.phone, item.companyCode]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .map((item) => ({ ...item, id: item.id }));
  }, [employees, query]);

  const handleEnroll = async () => {
    if (!companyId) {
      notify("error", "Select a company first.");
      return;
    }
    setSaving(true);
    const response = await _enrollCompanyEmployees(companyId, form);
    setSaving(false);
    if (response.success === 0) {
      notify("error", response.message || "Could not enroll employee.");
      return;
    }
    notify("success", response.message || "Employee enrolled.");
    setModalOpen(false);
    setForm(emptyEmployee);
    load();
  };

  const toggleStanding = async (row) => {
    const next = row.standing === "good" ? "flagged" : "good";
    const response = await _updateCompanyEmployee(row.id, { standing: next });
    if (response.success === 0) {
      notify("error", response.message || "Could not update standing.");
      return;
    }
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
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Company employees</h1>
            <p className="mt-1 text-sm text-slate-500">
              Loaded by HR, self-onboarded in the app, and those who already have payroll loans.
            </p>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Enroll employee
            </button>
          ) : null}
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryTile label="All employees" value={employees.length} />
          <SummaryTile
            label="Loaded by company"
            value={employees.filter((item) => item.status === "enrolled").length}
            tone="warning"
          />
          <SummaryTile
            label="Self onboarded"
            value={employees.filter((item) => item.status === "onboarded").length}
            tone="success"
          />
          <SummaryTile
            label="With loans"
            value={employees.filter((item) => item.loanCount > 0).length}
          />
        </div>

        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <select
            className={inputClassName}
            value={companyId}
            onChange={(event) => setCompanyId(event.target.value)}
          >
            <option value="">All companies</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name} ({company.companyCode})
              </option>
            ))}
          </select>
          <select
            className={inputClassName}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="enrolled">Loaded by company</option>
            <option value="onboarded">Self onboarded</option>
          </select>
          <input
            className={inputClassName}
            placeholder="Search name, ID, phone"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <SimpleDataTable
          loading={loading}
          rows={rows}
          emptyMessage="No company employees found."
          columns={[
            { key: "companyCode", label: "Company" },
            { key: "fullName", label: "Name" },
            { key: "idNumber", label: "ID number" },
            { key: "dob", label: "DOB" },
            { key: "phone", label: "Phone" },
            { key: "eligibleAmount", label: "Limit" },
            { key: "interestRate", label: "Interest %" },
            {
              key: "status",
              label: "Onboarding",
              render: (row) => (
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(row.status)}`}>
                  {row.status === "onboarded" ? "Self onboarded" : "Loaded"}
                </span>
              ),
            },
            {
              key: "standing",
              label: "Standing",
              render: (row) => (
                <button
                  type="button"
                  onClick={() => toggleStanding(row)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(row.standing)}`}
                >
                  {row.standing}
                </button>
              ),
            },
            { key: "loanCount", label: "Loans" },
          ]}
        />
      </div>

      {modalOpen ? (
        <ModalShell title="Enroll an employee" onClose={() => setModalOpen(false)}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Company">
              <select
                className={inputClassName}
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
              >
                <option value="">Select company</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </Field>
            {Object.entries({
              firstName: "First name",
              lastName: "Last name",
              idNumber: "ID number",
              dob: "Date of birth",
              phone: "Phone",
              email: "Email",
              jobTitle: "Job title",
              eligibleAmount: "Amount they can take",
              interestRate: "Interest %",
              payoutNumber: "Payout number",
            }).map(([key, label]) => (
              <Field key={key} label={label}>
                <input
                  className={inputClassName}
                  type={key === "dob" ? "date" : "text"}
                  value={form[key]}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, [key]: event.target.value }))
                  }
                />
              </Field>
            ))}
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
              onClick={handleEnroll}
              className="rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              {saving ? "Saving..." : "Enroll"}
            </button>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
