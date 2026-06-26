import { adminListAuditLog } from "@/server/actions/verification";
import { Card, CardBody } from "@/components/ui/card";

export default async function AdminAuditPage() {
  const rows = await adminListAuditLog(100);
  return (
    <Card>
      <CardBody className="p-0">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-text-dim">
            <tr>
              <th className="text-left px-4 py-2 font-medium">When</th>
              <th className="text-left px-4 py-2 font-medium">Admin</th>
              <th className="text-left px-4 py-2 font-medium">Action</th>
              <th className="text-left px-4 py-2 font-medium">Target</th>
              <th className="text-left px-4 py-2 font-medium">Meta</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-text-muted">
                  No admin actions yet.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border align-top">
                <td className="px-4 py-2 text-xs text-text-muted whitespace-nowrap">
                  {new Date(r.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-2">
                  <div>{r.adminName}</div>
                  <div className="text-xs text-text-dim">{r.adminEmail}</div>
                </td>
                <td className="px-4 py-2 font-mono text-xs">{r.action}</td>
                <td className="px-4 py-2 font-mono text-xs">
                  {r.target.type}:{r.target.id}
                </td>
                <td className="px-4 py-2 text-xs text-text-muted">
                  {Object.keys(r.meta).length === 0 ? "—" : JSON.stringify(r.meta)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardBody>
    </Card>
  );
}
