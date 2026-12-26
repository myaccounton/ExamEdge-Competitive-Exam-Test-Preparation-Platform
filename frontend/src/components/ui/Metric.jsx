import React from "react";
import { Card, CardBody } from "./Card";

export function Metric({ icon: Icon, title, value, hint }) {
  return (
    <Card>
      <CardBody className="flex items-start justify-between gap-3 p-5">
        <div>
          <p className="text-sm font-medium text-secondary-600">{title}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-secondary-900">{value ?? "—"}</p>
          {hint && <p className="mt-2 text-xs leading-relaxed text-secondary-500">{hint}</p>}
        </div>
        <span className="rounded-xl bg-primary-50 p-3 text-primary-700"><Icon size={20} aria-hidden/></span>
      </CardBody>
    </Card>
  );
}
