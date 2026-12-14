import type { ComponentType } from "react";
import type { Spec } from "../data";
import type { HexMode } from "../types";
import { Matrix, matrixColumns } from "./Matrix";

export interface SummaryProps {
  spec: Spec;
  mode: HexMode;
  onOpen: (id: string, anchor?: string) => void;
}

/** A page that collects data scattered over the document; listed in the 速查 side tab. Add its label to SUMMARY_PAGES in server/stats.ts as well. */
export interface Summary {
  /** Route segment: `#/s/<spec>/<id>`. */
  id: string;
  title: string;
  category: string;
  available: (spec: Spec) => boolean;
  detail: (spec: Spec) => string;
  page: ComponentType<SummaryProps>;
  /** Whether the page follows the EN / 中文 / 对照 switch; the switch is disabled otherwise. */
  translated?: boolean;
}

export const SUMMARIES: Summary[] = [
  {
    id: "matrix",
    title: "服务 × NRC 矩阵",
    category: "UDS 服务",
    available: (spec) => spec.data.services.length > 0,
    detail: (spec) => `${spec.data.services.length} 个服务 × ${matrixColumns(spec).cols.length} 个 NRC`,
    page: Matrix,
  },
];

export const summariesOf = (spec: Spec) => SUMMARIES.filter((s) => s.available(spec));
